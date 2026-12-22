import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import { app, BrowserWindow, dialog, shell } from 'electron'
import type { DocumentDialogs } from '../handlers'
import { MAX_PRIVACY_PDF_BYTES, type DocumentPorts } from './service'

const resourcesDir = (): string => (app.isPackaged ? join(process.resourcesPath, 'resources') : join(app.getAppPath(), 'resources'))

/** Font incorporati nel documento: gli accenti restano corretti su Windows e macOS senza dipendere dai font di sistema. */
function loadFontCss(): string {
  const face = (file: string, weight: number) =>
    `@font-face { font-family: 'Inter'; font-weight: ${weight}; src: url(data:font/woff2;base64,${readFileSync(join(resourcesDir(), 'fonts', file)).toString('base64')}) format('woff2'); }`
  return `${face('inter-latin-400-normal.woff2', 400)}\n${face('inter-latin-700-normal.woff2', 700)}`
}

async function renderPdf(html: string): Promise<Buffer> {
  const dir = mkdtempSync(join(tmpdir(), 'gp-pdf-'))
  const file = join(dir, 'doc.html')
  writeFileSync(file, html, { mode: 0o600 })
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, spellcheck: false }
  })
  try {
    await win.loadFile(file)
    return await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="width:100%;font-size:8px;text-align:center;color:#5d6b73;font-family:sans-serif">Pagina <span class="pageNumber"></span> di <span class="totalPages"></span></div>'
    })
  } finally {
    win.destroy()
    rmSync(dir, { recursive: true, force: true })
  }
}

const MAX_EXPORT_FILE_BYTES = 2 * 1024 * 1024 * 1024

export function createElectronPorts(dir: string): DocumentPorts {
  return {
    dir,
    renderPdf,
    flyerPng: readFileSync(join(resourcesDir(), 'denti-e-bocca-puliti.png')),
    fontCss: loadFontCss()
  }
}

export const electronDialogs: DocumentDialogs = {
  async pickPdf() {
    const parent = BrowserWindow.getFocusedWindow() ?? undefined
    const opts = {
      title: 'Seleziona il PDF dell’informativa firmata',
      properties: ['openFile' as const],
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    }
    const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
    const path = r.filePaths[0]
    if (r.canceled || !path) return null
    if (statSync(path).size > MAX_PRIVACY_PDF_BYTES) throw new Error('Il PDF supera i 20 MB.')
    return { filename: basename(path), bytes: readFileSync(path) }
  },
  async pickExport() {
    const parent = BrowserWindow.getFocusedWindow() ?? undefined
    const opts = {
      title: 'Seleziona il file di export',
      properties: ['openFile' as const],
      filters: [{ name: 'Export Giornate Prevenzione', extensions: ['gpexport'] }]
    }
    const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
    const path = r.filePaths[0]
    if (r.canceled || !path) return null
    if (statSync(path).size > MAX_EXPORT_FILE_BYTES) throw new Error('Il file supera la dimensione massima ammessa.')
    return { filename: basename(path), bytes: readFileSync(path) }
  },
  async open(absolutePath) {
    const err = await shell.openPath(absolutePath)
    if (err) throw new Error(`Impossibile aprire il documento: ${err}`)
  },
  async saveAs(defaultName, bytes) {
    const parent = BrowserWindow.getFocusedWindow() ?? undefined
    const opts = { defaultPath: defaultName }
    const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return false
    writeFileSync(r.filePath, bytes)
    return true
  }
}
