import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('wavecloudLogin', {
  select: (provider: string) => ipcRenderer.send('authWindow:command', { action: 'select', provider }),
  reload: () => ipcRenderer.send('authWindow:command', { action: 'reload' }),
  close: () => ipcRenderer.send('authWindow:command', { action: 'close' }),
  onStatus: (callback: (status: { text: string; host: string; active: boolean; provider: string | null }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: { text: string; host: string; active: boolean; provider: string | null }) => callback(status);
    ipcRenderer.on('authWindow:status', listener);
    return () => ipcRenderer.removeListener('authWindow:status', listener);
  },
});
