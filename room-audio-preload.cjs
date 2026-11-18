const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('roomAudio', {
  sendBands: bands => ipcRenderer.invoke('room-audio:bands', bands),
  ended: () => ipcRenderer.send('room-audio:ended'),
})
