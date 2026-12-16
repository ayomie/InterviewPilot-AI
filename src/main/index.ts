import { app, BrowserWindow, dialog, safeStorage, screen, session, shell, systemPreferences } from 'electron'
import { DEFAULT_SETTINGS, type Settings } from '@shared/ipc'
import { fitToDisplays } from '@shared/layout'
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
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { KnowledgeRepo } from './kb/repo'
import { STARTER_ITEMS } from './kb/seed'
import { extractText, MIME, sha256 } from './kb/extract'
import { proposeItemsFromCv } from './kb/cv-parse'
import { AnswerEngine } from './ai/engine'
import { analyseQuestion } from '@shared/questions'
import { KB_KINDS, type DocKind, type KbKind } from '@shared/kb'
import { statSync } from 'node:fs'

const devServerUrl = process.env['ELECTRON_RENDERER_URL']
const indexFile = join(__dirname, '../renderer/index.html')
const indexFileUrl = pathToFileURL(indexFile).toString()
const isTrustedUrl = (url: string) => isTrustedSenderUrl(url, devServerUrl, indexFileUrl)
const isTrustedOrigin = (origin: string) =>
  devServerUrl ? isTrustedUrl(origin) : origin === 'file://' || isTrustedUrl(origin)

let mainWindow: BrowserWindow | null = null
let compactWindow: BrowserWindow | null = null
let kb: KnowledgeRepo
let engine: AnswerEngine
let db: AppDatabase
let secrets: SecretStore
let interviews: InterviewRepo
let interview: InterviewManager
const audio = new AudioSession()

function broadcast(event: AppEvent): void {
  for (const w of [mainWindow, compactWindow]) {
    const wc = w?.webContents
    if (wc && !wc.isDestroyed()) wc.send(APP_EVENT_CHANNEL, event)
  }
}

const IS_MAC = process.platform === 'darwin'

/**
 * Window chrome per platform. macOS: inset traffic lights over a natively transparent
 * window. Windows: a transparent window needs frame:false, so the main window keeps the
 * standard Windows frame (Transparent mode then uses whole-window opacity), and the small
 * Focus window is frameless and transparent with its own close/minimise buttons.
 */
function mainChrome(): Electron.BrowserWindowConstructorOptions {
  return IS_MAC ? { titleBarStyle: 'hiddenInset', transparent: true, backgroundColor: '#00000000' } : { backgroundColor: '#0B111C', autoHideMenuBar: true }
}
function focusChrome(): Electron.BrowserWindowConstructorOptions {
  return IS_MAC ? { titleBarStyle: 'hiddenInset', transparent: true, backgroundColor: '#00000000' } : { frame: false, transparent: true, backgroundColor: '#00000000', thickFrame: true }
}

const WEB_PREFERENCES = {
  preload: join(__dirname, '../preload/index.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false,
  webviewTag: false,
  spellcheck: false
} as const

function hardenContents(wc: Electron.WebContents): void {
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  wc.on('will-navigate', (e, url) => {
    if (!isTrustedUrl(url)) e.preventDefault()
  })
  wc.on('will-attach-webview', (e) => e.preventDefault())
}

/**
 * Compact Focus window: a small floating companion showing the current question and
 * coaching. It mirrors the session; audio capture stays in the main window, so opening
 * it never starts a second capture or duplicate API requests.
 */
function openCompactWindow(): void {
  if (compactWindow && !compactWindow.isDestroyed()) {
    compactWindow.show()
    compactWindow.focus()
    return
  }
  const st = db.getSettings()
  const saved = st['ui.compactBounds']
  const b = saved ? fitToDisplays(saved, screen.getAllDisplays().map((d) => ({ x: d.workArea.x, y: d.workArea.y, w: d.workArea.width, h: d.workArea.height }))) : null
  compactWindow = new BrowserWindow({
    width: b?.w ?? 420,
    height: b?.h ?? 620,
    ...(b ? { x: b.x, y: b.y } : {}),
    minWidth: 320,
    minHeight: 300,
    title: 'InterviewPilot AI · Focus',
    alwaysOnTop: st['ui.compactOnTop'],
    show: false,
    // Native transparency: the page paints its own (semi-transparent) backgrounds.
    ...focusChrome(),
    webPreferences: { ...WEB_PREFERENCES }
  })
  if (st['ui.compactOnTop']) compactWindow.setAlwaysOnTop(true, 'floating')
  compactWindow.setOpacity(st['ui.windowOpacity'])
  compactWindow.once('ready-to-show', () => compactWindow?.show())
  const saveBounds = () => {
    if (!compactWindow || compactWindow.isDestroyed()) return
    const r = compactWindow.getBounds()
    db.setSetting('ui.compactBounds', { x: r.x, y: r.y, w: r.width, h: r.height })
  }
  compactWindow.on('moved', saveBounds)
  compactWindow.on('resized', saveBounds)
  compactWindow.on('close', saveBounds)
  compactWindow.on('closed', () => {
    compactWindow = null
    // Closing the focus window returns to the full application.
    if (db.getSettings()['ui.viewMode'] === 'compact') setSetting('ui.viewMode', 'standard')
    else showMain()
  })
  hardenContents(compactWindow.webContents)
  if (devServerUrl) void compactWindow.loadURL(`${devServerUrl}#compact`)
  else void compactWindow.loadFile(indexFile, { hash: 'compact' })
}

function showMain(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
  }
}

/** Apply the viewing mode and window appearance to both windows. */
function applyAppearance(st: Settings): void {
  const main = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
  if (!main) return
  const mode = st['ui.viewMode']
  if (mode === 'compact') {
    openCompactWindow()
    compactWindow?.setOpacity(st['ui.windowOpacity'])
    compactWindow?.setAlwaysOnTop(st['ui.compactOnTop'], 'floating')
    // Hidden, not closed: the page keeps capturing audio and streaming answers.
    main.hide()
    return
  }
  main.setOpacity(mode === 'transparent' ? st['ui.windowOpacity'] : 1)
  main.setAlwaysOnTop(mode === 'transparent' && st['ui.alwaysOnTop'], 'floating')
  if (!main.isVisible()) showMain()
  if (compactWindow && !compactWindow.isDestroyed()) compactWindow.close()
}

const APPEARANCE_KEYS = new Set(['ui.viewMode', 'ui.windowOpacity', 'ui.alwaysOnTop', 'ui.compactOnTop'])

function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): Settings {
  const st = db.setSetting(key, value)
  if (APPEARANCE_KEYS.has(key)) applyAppearance(st)
  if (key.startsWith('ui.') || key.startsWith('ai.')) broadcast({ type: 'settings', payload: st })
  return st
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'InterviewPilot AI',
    show: false,
    // macOS: native transparency so Transparent mode can show the meeting behind the app.
    // In Standard mode the page paints a solid background, so it looks unchanged.
    ...mainChrome(),
    // Keep capture and streaming running at full rate while hidden (Compact Focus).
    webPreferences: { ...WEB_PREFERENCES, backgroundThrottling: false }
  })
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
    const st = db.getSettings()
    // Never start hidden: Compact Focus is chosen per session.
    if (st['ui.viewMode'] === 'compact') setSetting('ui.viewMode', 'standard')
    else applyAppearance(st)
  })
  mainWindow.on('closed', () => {
    engine?.cancelAll()
    void interview?.stop()
    audio.stop()
    compactWindow?.close()
    mainWindow = null
  })
  hardenContents(mainWindow.webContents)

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
  // Windows has a microphone privacy switch; system audio (loopback) needs no permission.
  if (process.platform === 'win32' && kind === 'microphone') return systemPreferences.getMediaAccessStatus('microphone') as MediaAccessStatus
  if (process.platform !== 'darwin') return 'granted'
  return systemPreferences.getMediaAccessStatus(kind) as MediaAccessStatus
}

function registerIpc(): void {
  setSenderPolicy({
    windows: () => [mainWindow, compactWindow].filter((w): w is BrowserWindow => !!w && !w.isDestroyed()).map((w) => w.webContents),
    devServerUrl,
    indexFileUrl
  })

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
  handle('settings:set', ({ key, value }) => setSetting(key, value as never))
  handle('ui:resetLayout', () => {
    for (const k of ['ui.coachRect', 'ui.mockCoachRect', 'ui.coachFont', 'ui.compactFont', 'ui.sidebarCollapsed', 'ui.audioCollapsed', 'ui.transcriptCollapsed', 'ui.panelOpacity', 'ui.coachOpacity', 'ui.windowOpacity'] as const) {
      db.setSetting(k, DEFAULT_SETTINGS[k] as never)
    }
    const st = db.getSettings()
    applyAppearance(st)
    broadcast({ type: 'settings', payload: st })
    return st
  })

  handle('audio:getPermissions', () => ({
    microphone: mediaStatus('microphone'),
    screen: mediaStatus('screen')
  }))
  handle('audio:requestMicAccess', async () =>
    process.platform === 'darwin' ? systemPreferences.askForMediaAccess('microphone') : true
  )
  handle('audio:openPrivacySettings', async ({ pane }) => {
    if (process.platform === 'win32') {
      await shell.openExternal(pane === 'microphone' ? 'ms-settings:privacy-microphone' : 'ms-settings:sound')
      return
    }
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
      keyterms: kb.keyterms()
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

  /* ---- knowledge base ---- */
  handle('kb:listItems', (f) => kb.listItems(f))
  handle('kb:saveItem', ({ id, data, verify }) => {
    const item = id === null ? kb.createItem(data) : kb.updateItem(id, data)
    return verify ? kb.setStatus(item.id, 'verified') : item
  })
  handle('kb:setStatus', ({ id, status }) => kb.setStatus(id, status))
  handle('kb:deleteItem', ({ id }) => kb.deleteItem(id))
  handle('kb:counts', () => kb.counts())
  handle('kb:listDocuments', () => kb.listDocuments())
  handle('kb:documentText', ({ id }) => kb.documentText(id))
  handle('kb:deleteDocument', ({ id, alsoPendingItems }) => kb.deleteDocument(id, alsoPendingItems))
  handle('kb:setPrimaryDocument', ({ id }) => kb.setPrimaryDocument(id))
  handle('kb:previewRetrieval', ({ question }) => {
    const st = db.getSettings()
    const q = analyseQuestion(question)
    return kb.retrieve(question, { profile: st['ai.activeProfile'], category: q.category, jobProfileId: kb.activeJobProfile()?.id ?? null })
  })
  handle('kb:importDocument', async ({ kind, useAi }) => {
    const file = await pickDocument('Choose a document')
    if (!file) return { cancelled: true as const }
    return importFile(file, kind, useAi)
  })
  handle('kb:importBytes', ({ fileName, bytes, kind, useAi }) => importFile({ name: basename(fileName), bytes }, kind, useAi))
  handle('jobs:match', ({ id }) => kb.jobMatch(id))
  handle('jobs:researchEmployer', ({ company, title, sector }) => engine.researchEmployer(company, title, sector))

  /* ---- job profiles ---- */
  handle('jobs:list', () => kb.listJobProfiles())
  handle('jobs:save', ({ id, data }) => kb.saveJobProfile(id, data))
  handle('jobs:setActive', ({ id }) => kb.setActiveJobProfile(id))
  handle('jobs:delete', ({ id }) => kb.deleteJobProfile(id))
  handle('jobs:readDocument', async () => {
    const file = await pickDocument('Choose a job description or person specification')
    if (!file) return { cancelled: true as const }
    const { text } = await extractText(file.name, file.bytes)
    return { fileName: file.name, text }
  })

  /* ---- AI ---- */
  handle('ai:validateKey', () => engine.validateKey())
  handle('ai:ask', async ({ question, mode, category, isFollowUp, segmentId }) => {
    const q = analyseQuestion(question)
    const answerId = await engine.generate({
      question,
      parts: q.parts,
      category: category ?? q.category,
      isFollowUp,
      mode,
      sessionId: interview.activeSessionId,
      segmentId,
      manual: true
    })
    return { answerId }
  })
  handle('ai:cancel', ({ answerId }) => engine.cancel(answerId))
  handle('ai:mockQuestions', ({ count, focus }) => engine.mockQuestions(count, focus))
  handle('ai:evaluate', ({ sessionId }) => engine.evaluateSession(sessionId))

  /* ---- history & data ---- */
  handle('history:list', () => interviews.list() as unknown as Record<string, unknown>[])
  handle('history:get', ({ id }) => {
    const session = interviews.get(id)
    if (!session) throw new Error('Session not found')
    return {
      session: session as unknown as Record<string, unknown>,
      segments: interviews.segments(id) as unknown as Record<string, unknown>[],
      answers: interviews.answers(id),
      latency: interviews.latencyStats(id)
    }
  })
  handle('history:export', async ({ id }) => {
    const session = interviews.get(id)
    if (!session) throw new Error('Session not found')
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'Export interview',
      defaultPath: `interview-${id}-${session.started_at.slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (res.canceled || !res.filePath) return { cancelled: true as const }
    const data = { session, segments: interviews.segments(id), answers: interviews.answers(id), latency: interviews.latencyStats(id) }
    writeFileSync(res.filePath, JSON.stringify(data, null, 2), { mode: 0o600 })
    return { savedTo: res.filePath }
  })
  handle('interview:addPrompt', ({ text, index }) => ({ segmentId: interview.addPrompt(text, index) }))
  handle('interview:setSpeaker', ({ segmentId, speaker }) => interview.setSpeaker(segmentId, speaker))
  handle('window:focusControl', ({ action }) => {
    if (!compactWindow || compactWindow.isDestroyed()) return
    if (action === 'minimize') compactWindow.minimize()
    else compactWindow.close()
  })
  handle('window:setAlwaysOnTop', ({ on }) => void setSetting('ui.compactOnTop', on))
  handle('history:delete', ({ id }) => {
    if (interview.activeSessionId === id) throw new Error('Stop this interview before deleting it.')
    interviews.delete(id)
  })
  handle('data:export', async () => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'Export my InterviewPilot data',
      defaultPath: `interviewpilot-export-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (res.canceled || !res.filePath) return { cancelled: true as const }
    const sessions = interviews.list().map((s) => ({ ...s, segments: interviews.segments(s.id), answers: interviews.answers(s.id) }))
    const data = { exportedAt: new Date().toISOString(), app: app.getVersion(), settings: db.getSettings(), knowledge: kb.exportAll(), sessions, usage: interviews.usageTotals(3650) }
    writeFileSync(res.filePath, JSON.stringify(data, null, 2), { mode: 0o600 })
    return { savedTo: res.filePath }
  })
  handle('data:deleteAll', ({ scope }) => {
    if (interview.activeSessionId !== null) throw new Error('Stop the running interview first.')
    if (scope === 'history' || scope === 'everything') interviews.deleteAll()
    if (scope === 'knowledge' || scope === 'everything') kb.deleteAll()
    if (scope === 'everything') db.db.exec('DELETE FROM usage_log; DELETE FROM consent_log;')
  })
  handle('stats:dashboard', async () => {
    const list = interviews.list()
    const st = await secrets.status()
    return {
      sessions: list.length,
      liveSessions: list.filter((s) => s.kind === 'live').length,
      mockSessions: list.filter((s) => s.kind === 'mock').length,
      questionsDetected: list.reduce((a, s) => a + s.question_count, 0),
      answersGenerated: list.reduce((a, s) => a + s.answer_count, 0),
      kb: kb.counts(),
      latency: interviews.latencyStats(),
      recent: list.slice(0, 5) as unknown as Record<string, unknown>[],
      activeJob: kb.activeJobProfile(),
      keys: { deepgram: st.configured.deepgram, anthropic: st.configured.anthropic },
      dbSizeBytes: dbSize(),
      documents: kb.listDocuments().length
    }
  })
  handle('window:compact', ({ open }) => {
    setSetting('ui.viewMode', open ? 'compact' : 'standard')
  })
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

function dbSize(): number {
  const base = join(app.getPath('userData'), 'interviewpilot.db')
  let n = 0
  for (const f of [base, `${base}-wal`, `${base}-shm`]) {
    try {
      n += statSync(f).size
    } catch {
      /* missing file */
    }
  }
  return n
}

async function importFile(file: { name: string; bytes: Uint8Array }, kind: DocKind, useAi: boolean) {
  const { type, text } = await extractText(file.name, file.bytes)
  const doc = kb.addDocument({ fileName: file.name, mimeType: MIME[type], kind, sizeBytes: file.bytes.byteLength, sha256: sha256(file.bytes), text })
  if (kind !== 'cv') return { document: doc, proposed: 0, method: 'none' as const }
  let warning: string | undefined
  let method: 'ai' | 'heuristic' = 'heuristic'
  let proposals: { kind: string; title: string; organisation?: string; role?: string; startDate?: string; endDate?: string; body?: string }[] = []
  if (useAi && (await secrets.get('anthropic'))) {
    try {
      proposals = await engine.extractCvItems(text)
      method = 'ai'
    } catch (e) {
      warning = `AI extraction failed (${(e as Error).message}); used the offline parser instead.`
    }
  }
  if (method === 'heuristic') proposals = proposeItemsFromCv(text)
  const profile = db.getSettings()['ai.activeProfile']
  let n = 0
  for (const p of proposals) {
    if (!(KB_KINDS as readonly string[]).includes(p.kind) || !p.title?.trim()) continue
    try {
      kb.createItem(
        { kind: p.kind as KbKind, title: p.title, organisation: p.organisation ?? '', role: p.role ?? '', startDate: p.startDate ?? '', endDate: p.endDate ?? '', body: p.body ?? '', profiles: profile === 'general' ? ['general'] : [profile, 'general'] },
        { status: 'pending', sourceDocumentId: doc.id }
      )
      n++
    } catch {
      /* skip an invalid proposal */
    }
  }
  if (n === 0 && !warning) warning = 'No sections were recognised automatically. Add items manually from the extracted text.'
  return { document: doc, proposed: n, method, warning }
}

async function pickDocument(title: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  const res = await dialog.showOpenDialog(mainWindow!, {
    title,
    properties: ['openFile'],
    filters: [{ name: 'Documents', extensions: ['pdf', 'docx', 'txt', 'md'] }]
  })
  const path = res.filePaths[0]
  if (res.canceled || !path) return null
  const bytes = new Uint8Array(readFileSync(path))
  return { name: basename(path), bytes }
}

if (process.platform === 'win32') app.setAppUserModelId('ai.interviewpilot.desktop')

app.whenReady().then(() => {
  const userData = app.getPath('userData')
  db = new AppDatabase(join(userData, 'interviewpilot.db'))
  secrets = new SecretStore(join(userData, 'secrets.json'), safeStorage)
  interviews = new InterviewRepo(db.db)
  interviews.closeDangling()
  const retention = db.getSettings()['privacy.retentionDays']
  if (retention > 0) interviews.purgeOlderThan(retention)
  kb = new KnowledgeRepo(db.db)
  if (!db.getSettings()['kb.seeded']) {
    kb.seedStarterItems(STARTER_ITEMS)
    db.setSetting('kb.seeded', true)
  }
  engine = new AnswerEngine({
    getApiKey: () => secrets.get('anthropic'),
    settings: () => db.getSettings(),
    kb,
    interviews,
    broadcast
  })
  interview = new InterviewManager(audio, interviews, {
    broadcast,
    onInterviewerTurn: (ev, sessionId) => engine.onInterviewerTurn(ev, sessionId),
    isCandidateSpeech: (text, sessionId) => engine.isCandidateSpeech(text, sessionId),
    onEnded: () => engine.cancelAll()
  })
  configureSessionSecurity()
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
    else if (compactWindow && !compactWindow.isDestroyed() && compactWindow.isVisible()) compactWindow.focus()
    else showMain()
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
