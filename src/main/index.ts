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

const devServerUrl = process.env['ELECTRON_RENDERER_URL']
const indexFile = join(__dirname, '../renderer/index.html')
const indexFileUrl = pathToFileURL(indexFile).toString()
const isTrustedUrl = (url: string) => isTrustedSenderUrl(url, devServerUrl, indexFileUrl)
const isTrustedOrigin = (origin: string) =>
  devServerUrl ? isTrustedUrl(origin) : origin === 'file://' || isTrustedUrl(origin)

let mainWindow: BrowserWindow | null = null
let db: AppDatabase
let secrets: SecretStore
const audio = new AudioSession()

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

  handle('audio:startSession', ({ sources }) => audio.start(sources))
  handle('audio:stopSession', () => audio.stop())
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

app.on('before-quit', () => {
  audio.stop()
  db?.close()
})
