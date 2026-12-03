const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApp', {
  isDesktop: true,
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke('desktop:toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('desktop:is-fullscreen'),
  quitApp: () => ipcRenderer.invoke('desktop:quit-app'),
  getAppVersion: () => ipcRenderer.invoke('desktop:get-version'),
  getBuildVersionInfo: () => ipcRenderer.invoke('desktop:get-build-version-info'),
  lan: {
    startHost: (opts) => ipcRenderer.invoke('lan:start-host', opts),
    stopHost: () => ipcRenderer.invoke('lan:stop-host'),
    getStatus: () => ipcRenderer.invoke('lan:get-status'),
    getLocalIp: () => ipcRenderer.invoke('lan:get-local-ip'),
    discover: (timeoutMs) => ipcRenderer.invoke('lan:discover', timeoutMs),
  },
  worldStorage: {
    listWorlds: () => ipcRenderer.invoke('worldStorage:listWorlds'),
    readBundle: (worldId) => ipcRenderer.invoke('worldStorage:readBundle', worldId),
    writeBundle: (worldId, bundle) => ipcRenderer.invoke('worldStorage:writeBundle', worldId, bundle),
    deleteWorld: (worldId) => ipcRenderer.invoke('worldStorage:deleteWorld', worldId),
  },
  settingsStorage: {
    readAll: () => ipcRenderer.invoke('settingsStorage:readAll'),
    writeSetting: (settingKey, payload) =>
      ipcRenderer.invoke('settingsStorage:writeSetting', settingKey, payload),
    readProfile: () => ipcRenderer.invoke('settingsStorage:readProfile'),
    writeProfile: (payload) => ipcRenderer.invoke('settingsStorage:writeProfile', payload),
  },
  openExternalUrl: (url) => ipcRenderer.invoke('desktop:open-external-url', url),
  aiCredentials: {
    getStatus: () => ipcRenderer.invoke('aiCredentials:status'),
    saveKey: (providerId, apiKey) => ipcRenderer.invoke('aiCredentials:save', providerId, apiKey),
    deleteKey: (providerId) => ipcRenderer.invoke('aiCredentials:delete', providerId),
    clearAll: () => ipcRenderer.invoke('aiCredentials:clearAll'),
  },
  aiProvider: {
    httpRequest: (spec) => ipcRenderer.invoke('aiProvider:httpRequest', spec),
  },
});
