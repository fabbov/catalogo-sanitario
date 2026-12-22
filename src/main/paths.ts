import { posix, win32 } from 'node:path'

export const APP_DIR_NAME = 'GiornatePrevenzione'

/**
 * Cartella dati dell'app. Su Windows usa esplicitamente %LOCALAPPDATA%, perché il default di
 * Electron (%APPDATA%) può essere sincronizzato in rete sui PC aziendali.
 */
export function resolveDataDir(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
  home: string
): string {
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA || win32.join(home, 'AppData', 'Local')
    return win32.join(base, APP_DIR_NAME)
  }
  if (platform === 'darwin') {
    return posix.join(home, 'Library', 'Application Support', APP_DIR_NAME)
  }
  return posix.join(env.XDG_DATA_HOME || posix.join(home, '.local', 'share'), APP_DIR_NAME)
}
