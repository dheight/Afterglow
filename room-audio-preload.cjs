const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('roomAudio', {
  sendBands: bands => ipcRenderer.invoke('room-audio:bands', bands),
  sendInstruments: signals => ipcRenderer.invoke('room-audio:instruments', signals),
  ended: () => ipcRenderer.send('room-audio:ended'),
})
