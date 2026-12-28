// Bancada de estudo — programa com três bolinhas flutuantes (Quadro, Caderno, Calculadora).
const { app, BrowserWindow, ipcMain, Tray, Menu, screen, nativeImage, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const PARTS = {
  board: { nome: 'Quadro', w: 980, h: 720 },
  book: { nome: 'Caderno', w: 580, h: 820 },
  calc: { nome: 'Calculadora', w: 380, h: 620 },
};
const ORDER = ['board', 'book', 'calc'];
const BUBBLE = 64;

let tray = null;
let fullWin = null;
let quitting = false;
const bubbles = {};
const wins = {};
const drag = new Map();

// ---------- preferências salvas (posições, tamanhos) ----------
const prefFile = () => path.join(app.getPath('userData'), 'janelas.json');
let pref = { bubbles: {}, wins: {}, onTop: true, bubblesOn: true };
function loadPref() {
  try { pref = Object.assign(pref, JSON.parse(fs.readFileSync(prefFile(), 'utf8'))); } catch (e) { /* primeira vez */ }
}
let saveT = null;
function savePref() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { fs.writeFileSync(prefFile(), JSON.stringify(pref)); } catch (e) { /* ignora */ } }, 300);
}

// garante que uma posição salva ainda cabe em alguma tela (ex.: monitor desconectado)
function onScreen(b) {
  return screen.getAllDisplays().some(d => {
    const a = d.workArea;
    return b.x + 20 < a.x + a.width && b.x + (b.width || BUBBLE) - 20 > a.x && b.y + 10 < a.y + a.height && b.y + 10 > a.y;
  });
}

const appFile = path.join(__dirname, 'app', 'index.html');
const webPrefs = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  spellcheck: false,
};

// ---------- bolinhas ----------
function bubbleStart(k, i) {
  const saved = pref.bubbles[k];
  if (saved && onScreen({ ...saved, width: BUBBLE, height: BUBBLE })) return saved;
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + 24, y: Math.round(a.y + a.height * 0.28 + i * 90) };
}

function createBubble(k, i) {
  const p = bubbleStart(k, i);
  const w = new BrowserWindow({
    x: p.x, y: p.y, width: BUBBLE, height: BUBBLE,
    frame: false, transparent: true, resizable: false, movable: true, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, show: false,
    title: PARTS[k].nome, backgroundColor: '#00000000', webPreferences: webPrefs,
  });
  w.setAlwaysOnTop(true, 'floating');
  w.setVisibleOnAllWorkspaces(true);
  w.loadFile(path.join(__dirname, 'bubble.html'), { query: { b: k } });
  w.once('ready-to-show', () => { if (pref.bubblesOn && !(wins[k] && wins[k].isVisible())) w.showInactive(); });
  w.on('close', e => { if (!quitting) e.preventDefault(); });
  bubbles[k] = w;
}

function bubbleOf(sender) {
  return ORDER.find(k => bubbles[k] && !bubbles[k].isDestroyed() && bubbles[k].webContents === sender);
}

// ---------- janelas das partes ----------
function createPart(k) {
  const P = PARTS[k];
  const saved = pref.wins[k];
  let b = saved && onScreen(saved) ? saved : null;
  if (!b) {
    const bb = bubbles[k] ? bubbles[k].getBounds() : { x: 100, y: 100 };
    const a = screen.getDisplayNearestPoint({ x: bb.x, y: bb.y }).workArea;
    const w = Math.min(P.w, a.width - 40), h = Math.min(P.h, a.height - 40);
    b = { x: Math.min(Math.max(a.x + 10, bb.x + BUBBLE + 8), a.x + a.width - w - 10), y: Math.min(Math.max(a.y + 10, bb.y - 40), a.y + a.height - h - 10), width: w, height: h };
  }
  const w = new BrowserWindow({
    ...b, minWidth: 300, minHeight: 200, show: false, title: P.nome + ' · Bancada',
    icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true, webPreferences: webPrefs,
  });
  w.setMenuBarVisibility(false);
  if (pref.onTop) w.setAlwaysOnTop(true, 'floating');
  w.loadFile(appFile, { query: { p: k } });
  const remember = () => { if (!w.isMinimized() && !w.isMaximized()) { pref.wins[k] = w.getBounds(); savePref(); } };
  w.on('resize', remember);
  w.on('move', remember);
  // fechar no X vira bolinha de novo (o programa continua aberto)
  w.on('close', e => { if (!quitting) { e.preventDefault(); collapse(k); } });
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  wins[k] = w;
  return w;
}

function openPart(k) {
  if (!PARTS[k]) return;
  const w = wins[k] && !wins[k].isDestroyed() ? wins[k] : createPart(k);
  const show = () => { w.show(); w.focus(); if (bubbles[k]) bubbles[k].hide(); };
  if (w.webContents.isLoading()) w.once('ready-to-show', show); else show();
}

function collapse(k) {
  const w = wins[k];
  if (w && !w.isDestroyed()) w.hide();
  if (bubbles[k] && !bubbles[k].isDestroyed()) bubbles[k].showInactive();
}

function setBubbles(on) {
  pref.bubblesOn = on; savePref();
  ORDER.forEach(k => {
    const b = bubbles[k]; if (!b || b.isDestroyed()) return;
    if (on && !(wins[k] && wins[k].isVisible())) b.showInactive(); else b.hide();
  });
  buildTray();
}

function setOnTop(on) {
  pref.onTop = on; savePref();
  ORDER.forEach(k => { const w = wins[k]; if (w && !w.isDestroyed()) w.setAlwaysOnTop(on, 'floating'); });
  buildTray();
}

// ---------- janela completa (tudo junto, como no navegador) ----------
function openFull() {
  if (fullWin && !fullWin.isDestroyed()) { fullWin.show(); fullWin.focus(); return; }
  const a = screen.getPrimaryDisplay().workArea;
  fullWin = new BrowserWindow({
    width: Math.min(1400, a.width), height: Math.min(900, a.height), title: 'Bancada de estudo',
    icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true, show: false, webPreferences: webPrefs,
  });
  fullWin.setMenuBarVisibility(false);
  fullWin.loadFile(appFile);
  fullWin.once('ready-to-show', () => fullWin.show());
  fullWin.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}

// ---------- bandeja (perto do relógio) ----------
function menuItems() {
  return [
    ...ORDER.map(k => ({ label: 'Abrir ' + PARTS[k].nome, click: () => openPart(k) })),
    { label: 'Bancada completa (tudo junto)', click: openFull },
    { type: 'separator' },
    { label: 'Mostrar as bolinhas', type: 'checkbox', checked: pref.bubblesOn, click: i => setBubbles(i.checked) },
    { label: 'Janelas sempre por cima', type: 'checkbox', checked: pref.onTop, click: i => setOnTop(i.checked) },
    { label: 'Recolher tudo em bolinhas', click: () => { ORDER.forEach(collapse); if (!pref.bubblesOn) setBubbles(true); } },
    { label: 'Bolinhas de volta ao canto', click: () => {
      const a = screen.getPrimaryDisplay().workArea;
      ORDER.forEach((k, i) => { const p = { x: a.x + 24, y: Math.round(a.y + a.height * 0.28 + i * 90) }; pref.bubbles[k] = p; if (bubbles[k]) bubbles[k].setPosition(p.x, p.y); });
      savePref();
    } },
    { type: 'separator' },
    { label: 'Sair da Bancada', click: () => { quitting = true; app.quit(); } },
  ];
}
function buildTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate(menuItems()));
}

// ---------- comunicação com as páginas ----------
ipcMain.on('open-part', (_e, k) => openPart(k));
ipcMain.on('collapse', (_e, k) => collapse(k));
ipcMain.on('bubble-drag-start', e => {
  const k = bubbleOf(e.sender); if (!k) return;
  const [x, y] = bubbles[k].getPosition(); drag.set(k, { x, y });
});
ipcMain.on('bubble-drag-move', (e, dx, dy) => {
  const k = bubbleOf(e.sender); const s = drag.get(k); if (!k || !s) return;
  bubbles[k].setBounds({ x: Math.round(s.x + dx), y: Math.round(s.y + dy), width: BUBBLE, height: BUBBLE });
});
ipcMain.on('bubble-drag-end', e => {
  const k = bubbleOf(e.sender); if (!k) return;
  drag.delete(k);
  const [x, y] = bubbles[k].getPosition(); pref.bubbles[k] = { x, y }; savePref();
});
ipcMain.on('bubble-menu', e => {
  const k = bubbleOf(e.sender);
  const items = [{ label: 'Abrir ' + (PARTS[k] ? PARTS[k].nome : ''), click: () => openPart(k) }, { type: 'separator' }, ...menuItems().slice(3)];
  Menu.buildFromTemplate(items).popup({ window: bubbles[k] });
});
ipcMain.handle('save-file', async (e, name, text) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(w, { defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: 'Backup da Bancada', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, text, 'utf8');
  return true;
});

// ---------- início ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => setBubbles(true));
  app.whenReady().then(() => {
    app.setAppUserModelId('io.github.kaiquesstt.bancada');
    loadPref();
    ORDER.forEach((k, i) => createBubble(k, i));
    const img = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip('Bancada de estudo');
    tray.on('click', () => setBubbles(!pref.bubblesOn));
    tray.on('double-click', openFull);
    buildTray();
  });
  app.on('before-quit', () => { quitting = true; });
  // o programa segue rodando na bandeja mesmo sem janelas abertas
  app.on('window-all-closed', () => {});
}
