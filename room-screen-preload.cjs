'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('roomScreenCapture', {
  sendFrame: (bitmap, producer) => ipcRenderer.invoke('room-screen:frame', bitmap, producer),
})
