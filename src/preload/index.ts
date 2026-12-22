import { contextBridge, ipcRenderer } from 'electron'
import { CHANNELS, type Api } from '@shared/api'

// Una funzione per ogni operazione ammessa: la UI non può invocare canali arbitrari.
const call = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args)

const api = Object.fromEntries(
  Object.entries(CHANNELS).map(([name, channel]) => [name, call(channel)])
) as unknown as Api

contextBridge.exposeInMainWorld('api', api)
