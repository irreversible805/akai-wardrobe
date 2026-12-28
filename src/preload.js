'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, handler) {
  const listener = (_event, payload) => handler(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('buddy', {
  getState: () => ipcRenderer.invoke('buddy:get-state'),
  onState: (handler) => subscribe('buddy:state', handler),
  onPanel: (handler) => subscribe('buddy:open-panel', handler),
  onSelfOrder: (handler) => subscribe('buddy:self-order', handler),
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (config) => ipcRenderer.invoke('config:save', config),
  startFocus: (payload) => ipcRenderer.invoke('focus:start', payload),
  pauseFocus: () => ipcRenderer.invoke('focus:pause'),
  resumeFocus: () => ipcRenderer.invoke('focus:resume'),
  abandonFocus: () => ipcRenderer.invoke('focus:abandon'),
  startBreak: () => ipcRenderer.invoke('break:start'),
  skipBreak: () => ipcRenderer.invoke('break:skip'),
  dismissDone: () => ipcRenderer.invoke('done:dismiss'),
  orderFood: (itemId) => ipcRenderer.invoke('feed:order', String(itemId || '')),
  petClick: () => ipcRenderer.invoke('pet:click'),
  petHandTap: () => ipcRenderer.invoke('pet:hand-tap'),
  resetPosition: () => ipcRenderer.invoke('window:reset-position'),
  beginDrag: () => ipcRenderer.invoke('window:drag-start'),
  endDrag: () => ipcRenderer.invoke('window:drag-end'),
  setOverlay: (open) => ipcRenderer.send('ui:set-overlay', Boolean(open)),
  setClickThrough: (ignore) => ipcRenderer.send('ui:set-click-through', Boolean(ignore)),
  openWardrobe: () => ipcRenderer.send('wardrobe:open'),
  contextMenu: () => ipcRenderer.send('pet:context-menu'),
});

contextBridge.exposeInMainWorld('wardrobeApi', {
  getView: () => ipcRenderer.invoke('wardrobe:get'),
  wear: (id) => ipcRenderer.invoke('wardrobe:wear', String(id || '')),
  setAuto: (auto) => ipcRenderer.invoke('wardrobe:set-auto', Boolean(auto)),
  onChanged: (handler) => subscribe('wardrobe:changed', handler),
  closePanel: () => ipcRenderer.send('wardrobe:close'),
});

contextBridge.exposeInMainWorld('shieldApi', {
  getState: () => ipcRenderer.invoke('shield:get-state'),
  onState: (handler) => subscribe('shield:state', handler),
  returnToStudy: () => ipcRenderer.invoke('shield:return'),
  abandon: () => ipcRenderer.invoke('shield:abandon'),
});

contextBridge.exposeInMainWorld('guideApi', {
  pick: (x, y) => ipcRenderer.send('guide:pick', { x: Number(x) || 0, y: Number(y) || 0 }),
  cancel: () => ipcRenderer.send('guide:cancel'),
});
