/// <reference path="../../preload/index.d.ts" />
// Ambiente node + JSDOM manuale: il test importa anche il processo main (node:sqlite), che l'ambiente jsdom di vitest non risolve.
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const k of Object.getOwnPropertyNames(dom.window)) {
  if (!(k in globalThis)) Object.defineProperty(globalThis, k, { configurable: true, get: () => (dom.window as never)[k] })
}
for (const [k, v] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: v })
}
