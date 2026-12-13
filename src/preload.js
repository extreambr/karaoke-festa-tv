const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  pickFolder: () => ipcRenderer.invoke('pickFolder'),
  toggleFullscreen: () => ipcRenderer.invoke('screen:fullscreen'),
  openScreen: () => ipcRenderer.invoke('screen:open'),
  nextDisplay: () => ipcRenderer.invoke('screen:nextDisplay'),
  openPhotosFolder: () => ipcRenderer.invoke('openPhotosFolder'),
  displays: () => ipcRenderer.invoke('displays'),
  allowFirewall: () => ipcRenderer.invoke('firewall:allow'),
});
