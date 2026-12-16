import { app, BrowserWindow, dialog, safeStorage, session, shell, systemPreferences } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import os from 'node:os'
import { encodeWav } from '@shared/audio'
import { PCM_SAMPLE_RATE, type AppInfo, type MediaAccessStatus } from '@shared/ipc'
import { AppDatabase } from './db'
import { SecretStore } from './secrets'
import { AudioSession } from './audio/session'
import { installDisplayMediaHandler } from './audio/display-media'
import { handle, on, setSenderPolicy } from './ipc'
import { isTrustedSenderUrl } from './ipc-validation'
import { InterviewRepo } from './db/interviews'
import { InterviewManager } from './interview'
import { validateDeepgramKey } from './transcription/deepgram-protocol'
import { APP_EVENT_CHANNEL, type AppEvent } from '@shared/events'

const devServerUrl = process.env['ELECTRON_RENDERER_URL']
const indexFile = join(__dirname, '../renderer/index.html')
const indexFileUrl = pathToFileURL(indexFile).toString()
const isTrustedUrl = (url: string) => isTrustedSenderUrl(url, devServerUrl, indexFileUrl)
const isTrustedOrigin = (origin: string) =>
  devServerUrl ? isTrustedUrl(origin) : origin === 'file://' || isTrustedUrl(origin)

let mainWindow: BrowserWindow | null = null
let db: AppDatabase
let secrets: SecretStore
let interviews: InterviewRepo
let interview: InterviewManager
const audio = new AudioSession()

function broadcast(event: AppEvent): void {
  const wc = mainWindow?.webContents
  if (wc && !wc.isDestroyed()) wc.send(APP_EVENT_CHANNEL, event)
}

/** Vocabulary hints for Deepgram, from the knowledge base (filled in by Phase 5). */
let keytermProvider: () => string[] = () => []
export function setKeytermProvider(fn: () => string[]): void {
  keytermProvider = fn
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'InterviewPilot AI',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false
    }
  })
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    void interview?.stop()
    audio.stop()
    mainWindow = null
  })

  const wc = mainWindow.webContents
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  wc.on('will-navigate', (e, url) => {
    if (!isTrustedUrl(url)) e.preventDefault()
  })
  wc.on('will-attach-webview', (e) => e.preventDefault())

  if (devServerUrl) void mainWindow.loadURL(devServerUrl)
  else void mainWindow.loadFile(indexFile)
}

function configureSessionSecurity(): void {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = details.requestingUrl ?? wc.getURL()
    if (!isTrustedUrl(url)) return callback(false)
    if (permission === 'media') {
      const types = 'mediaTypes' in details ? (details.mediaTypes ?? []) : []
      return callback(types.every((t) => t === 'audio'))
    }
    callback(permission === 'display-capture')
  })
  ses.setPermissionCheckHandler((_wc, permission, origin) => {
    return (permission === 'media' || permission === 'display-capture') && isTrustedOrigin(origin)
  })
  installDisplayMediaHandler(ses, isTrustedUrl)
}

function mediaStatus(kind: 'microphone' | 'screen'): MediaAccessStatus {
  if (process.platform !== 'darwin') return 'granted'
  return systemPreferences.getMediaAccessStatus(kind) as MediaAccessStatus
}

function registerIpc(): void {
  setSenderPolicy({ window: () => mainWindow?.webContents ?? null, devServerUrl, indexFileUrl })

  handle('app:getInfo', (): AppInfo => ({
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    osVersion: process.platform === 'darwin' ? `macOS ${process.getSystemVersion()}` : os.release(),
    userDataPath: app.getPath('userData'),
    dbPath: join(app.getPath('userData'), 'interviewpilot.db')
  }))

  handle('secrets:status', () => secrets.status())
  handle('secrets:set', ({ provider, value }) => secrets.set(provider, value))
  handle('secrets:clear', ({ provider }) => secrets.clear(provider))

  handle('settings:getAll', () => db.getSettings())
  handle('settings:set', ({ key, value }) => db.setSetting(key, value as never))

  handle('audio:getPermissions', () => ({
    microphone: mediaStatus('microphone'),
    screen: mediaStatus('screen')
  }))
  handle('audio:requestMicAccess', async () =>
    process.platform === 'darwin' ? systemPreferences.askForMediaAccess('microphone') : true
  )
  handle('audio:openPrivacySettings', async ({ pane }) => {
    const anchor = pane === 'microphone' ? 'Privacy_Microphone' : 'Privacy_ScreenCapture'
    await shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${anchor}`)
  })

  handle('audio:startSession', ({ sources }) => {
    if (interview.activeSessionId !== null) throw new Error('Stop the running interview before testing audio.')
    return audio.start(sources)
  })
  handle('audio:stopSession', () => {
    if (interview.activeSessionId !== null) return audio.getStats()
    return audio.stop()
  })

  handle('interview:start', async (input) => {
    const apiKey = await secrets.get('deepgram')
    if (!apiKey) throw new Error('Add your Deepgram API key in Settings first.')
    const st = db.getSettings()
    return interview.start({
      ...input,
      model: st['transcription.model'],
      eotThreshold: st['transcription.eotThreshold'],
      apiKey,
      keyterms: keytermProvider()
    })
  })
  handle('interview:pause', () => interview.pause())
  handle('interview:resume', () => interview.resume())
  handle('interview:stop', () => interview.stop())
  handle('interview:state', () => interview.state())
  handle('transcription:validateKey', async () => {
    const key = await secrets.get('deepgram')
    if (!key) return { ok: false as const, reason: 'No Deepgram API key saved.' }
    return validateDeepgramKey(key)
  })
  handle('usage:totals', ({ days }) => interviews.usageTotals(days))
  handle('audio:getStats', () => audio.getStats())
  handle('audio:recordDiagnostic', async ({ seconds }) => {
    const clips = await audio.recordDiagnostic(seconds)
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Choose a folder for the test recordings',
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || !res.filePaths[0]) return { cancelled: true as const }
    const savedTo: string[] = []
    for (const src of ['system', 'mic'] as const) {
      if (clips[src].length === 0) continue
      const file = join(res.filePaths[0], `interviewpilot-${src}-${stamp}.wav`)
      writeFileSync(file, encodeWav(clips[src], PCM_SAMPLE_RATE))
      savedTo.push(file)
    }
    return { savedTo }
  })

  on(
    'audio:frame',
    (frame) => audio.ingest(frame),
    (payload) => {
      const src = (payload as { source?: unknown })?.source
      audio.noteInvalid(src === 'system' || src === 'mic' ? src : undefined)
    }
  )
}

app.whenReady().then(() => {
  const userData = app.getPath('userData')
  db = new AppDatabase(join(userData, 'interviewpilot.db'))
  secrets = new SecretStore(join(userData, 'secrets.json'), safeStorage)
  interviews = new InterviewRepo(db.db)
  interviews.closeDangling()
  const retention = db.getSettings()['privacy.retentionDays']
  if (retention > 0) interviews.purgeOlderThan(retention)
  interview = new InterviewManager(audio, interviews, { broadcast })
  configureSessionSecurity()
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

let quitting = false
app.on('before-quit', (e) => {
  if (quitting) return
  if (interview?.activeSessionId != null) {
    // Close Deepgram connections cleanly and save usage before quitting.
    e.preventDefault()
    quitting = true
    void interview.stop().finally(() => {
      audio.stop()
      db?.close()
      app.quit()
    })
    return
  }
  audio.stop()
  db?.close()
})
