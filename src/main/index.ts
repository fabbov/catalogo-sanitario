import { mkdirSync, chmodSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, session } from 'electron'
import { CHANNELS } from '@shared/api'
import { openDatabase } from './db/connection'
import { Store } from './db/store'
import { createElectronPorts, electronDialogs } from './documents/electron'
import { DocumentService } from './documents/service'
import { createHandlers, invokeAsync } from './handlers'
import { cleanupOrphanFiles } from './documents/cleanup'
import { LockService } from './lock'
import { resolveDataDir } from './paths'

const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL

// Le cartelle vanno fissate prima di `ready`. Sessione, cache e log stanno sotto la cartella dati:
// su Windows nulla deve finire in %APPDATA%.
const dataDir = resolveDataDir(platform(), process.env, homedir())
mkdirSync(join(dataDir, 'session'), { recursive: true })
if (platform() !== 'win32') chmodSync(dataDir, 0o700)
app.setPath('userData', dataDir)
app.setPath('sessionData', join(dataDir, 'session'))
app.setPath('logs', join(dataDir, 'logs'))
app.setPath('crashDumps', join(dataDir, 'crashes'))

// Nessun dizionario ortografico scaricato da rete.
app.commandLine.appendSwitch('disable-features', 'SpellcheckService')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()

let store: Store | null = null

function appOrigin(): string {
  return isDev ? new URL(process.env.ELECTRON_RENDERER_URL as string).origin : 'file://'
}

function registerIpc(s: Store): void {
  const service = new DocumentService(s, createElectronPorts(dataDir))
  const handlers = createHandlers(s, { service, dialogs: electronDialogs, exchange: { documentsDir: dataDir, appVersion: app.getVersion() } }, new LockService(join(dataDir, 'lock.json')))
  for (const channel of Object.values(CHANNELS)) {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      // Solo il frame principale della nostra pagina può invocare il processo principale.
      const url = event.senderFrame?.url ?? ''
      if (!url.startsWith(appOrigin())) {
        return { ok: false, error: { name: 'Error', message: 'Mittente non consentito' } }
      }
      return invokeAsync(handlers, channel, args)
    })
  }
}

function hardenSession(): void {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
  ses.setSpellCheckerEnabled(false)
  // Nessuna chiamata di rete: solo file locali (e il dev server in sviluppo).
  ses.webRequest.onBeforeRequest((details, callback) => {
    const { protocol, host } = new URL(details.url)
    const allowed =
      protocol === 'file:' || protocol === 'devtools:' || protocol === 'data:' ||
      (isDev && (protocol === 'http:' || protocol === 'ws:') && host === new URL(process.env.ELECTRON_RENDERER_URL as string).host)
    callback({ cancel: !allowed })
  })
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Giornate della Prevenzione',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false
    }
  })
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())

  if (isDev) void win.loadURL(process.env.ELECTRON_RENDERER_URL as string)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.on('web-contents-created', (_e, contents) => {
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
})

if (gotLock) {
  app.whenReady().then(() => {
    mkdirSync(join(dataDir, 'db'), { recursive: true })
    store = new Store(openDatabase(join(dataDir, 'db', 'giornate.sqlite')))
    cleanupOrphanFiles(store, dataDir)
    hardenSession()
    registerIpc(store)
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.on('window-all-closed', () => {
    store?.db.close()
    if (process.platform !== 'darwin') app.quit()
  })
}
