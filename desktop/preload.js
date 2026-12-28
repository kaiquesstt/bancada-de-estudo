// Ponte segura entre as páginas e o programa.
const { contextBridge, ipcRenderer } = require('electron');

const part = new URLSearchParams(location.search).get('p') || '';

contextBridge.exposeInMainWorld('bancadaDesk', {
  part,
  // janelas das partes
  collapse: () => ipcRenderer.send('collapse', part),
  saveFile: (name, text) => ipcRenderer.invoke('save-file', name, text),
  // bolinhas
  open: (k) => ipcRenderer.send('open-part', k),
  dragStart: () => ipcRenderer.send('bubble-drag-start'),
  dragMove: (dx, dy) => ipcRenderer.send('bubble-drag-move', dx, dy),
  dragEnd: () => ipcRenderer.send('bubble-drag-end'),
  menu: () => ipcRenderer.send('bubble-menu'),
});
