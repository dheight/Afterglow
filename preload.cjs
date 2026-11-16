const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('overlayAPI', {
  getPointerPosition: () => ipcRenderer.invoke('overlay:pointer-position'),
  getHotkey: () => ipcRenderer.invoke('overlay:get-hotkey'),
  setHotkey: (accelerator) => ipcRenderer.invoke('overlay:set-hotkey', accelerator),
  hideOverlay: () => ipcRenderer.invoke('overlay:hide'),
  quit: () => ipcRenderer.invoke('overlay:quit'),
  pickMedia: () => ipcRenderer.invoke('overlay:pick-media'),
  pickPlaybackMedia: () => ipcRenderer.invoke('overlay:pick-playback-media'),
  fetchWidget: (type, args) => ipcRenderer.invoke('overlay:widget-data', type, args),
  openStory: (id) => ipcRenderer.invoke('overlay:open-story', id),
  openLink: (url) => ipcRenderer.invoke('overlay:open-link', url),
  getCalendarStatus: () => ipcRenderer.invoke('overlay:calendar-status'),
  connectCalendar: (credentials) => ipcRenderer.invoke('overlay:calendar-connect', credentials),
  disconnectCalendar: () => ipcRenderer.invoke('overlay:calendar-disconnect'),
})
