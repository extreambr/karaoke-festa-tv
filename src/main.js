// Processo principal do Electron: sobe o servidor local e abre as janelas de operação e do público
const { app, BrowserWindow, screen, ipcMain, dialog, session, shell, Menu } = require('electron');
const path = require('path');
const { startServer } = require('./server');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let opWin = null, scrWin = null, srv = null;

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => { if (opWin) { if (opWin.isMinimized()) opWin.restore(); opWin.focus(); } });

function base() { return `http://localhost:${srv.port}`; }

function externalDisplay() {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().find(d => d.id !== primary.id) || null;
}

function openScreen() {
  if (scrWin && !scrWin.isDestroyed()) { scrWin.show(); scrWin.focus(); return; }
  const ext = externalDisplay();
  const b = ext ? ext.bounds : null;
  scrWin = new BrowserWindow({
    title: 'Karaokê — Tela do público',
    x: b ? b.x : undefined, y: b ? b.y : undefined,
    width: b ? b.width : 1280, height: b ? b.height : 720,
    fullscreen: !!ext, backgroundColor: '#000000', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  scrWin.setMenuBarVisibility(false);
  scrWin.loadURL(`${base()}/screen?token=${srv.token}&desktop=1`);
  scrWin.on('closed', () => { scrWin = null; });
}

function moveScreenToNextDisplay() {
  if (!scrWin) return openScreen();
  const displays = screen.getAllDisplays();
  const cur = screen.getDisplayMatching(scrWin.getBounds());
  const idx = displays.findIndex(d => d.id === cur.id);
  const next = displays[(idx + 1) % displays.length];
  const wasFs = scrWin.isFullScreen();
  scrWin.setFullScreen(false);
  scrWin.setBounds(next.bounds);
  if (wasFs || displays.length > 1) scrWin.setFullScreen(true);
}

function applySettings(s) {
  try { app.setLoginItemSettings({ openAtLogin: !!s.startWithOS }); } catch (e) { /* ignorado fora do Windows */ }
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'fullscreen', 'clipboard-sanitized-write'].includes(perm)));
  ses.setPermissionCheckHandler(() => true);

  srv = await startServer({
    dataDir: app.getPath('userData'),
    port: 3456,
    onSettings: applySettings,
    onScreenCommand: (cmd) => {
      if (cmd.type === 'open') openScreen();
      else if (cmd.type === 'fullscreen' && scrWin) scrWin.setFullScreen(!scrWin.isFullScreen());
      else if (cmd.type === 'nextDisplay') moveScreenToNextDisplay();
      else if (cmd.type === 'reload' && scrWin) scrWin.reload();
      else if (cmd.type === 'openPath' && cmd.path) shell.openPath(cmd.path);
    },
  });
  applySettings(srv.settings);

  opWin = new BrowserWindow({
    title: 'Karaokê — Operação', width: 1360, height: 860, minWidth: 1024, minHeight: 640,
    backgroundColor: '#0f0b1e', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  opWin.loadURL(`${base()}/operator?token=${srv.token}&desktop=1`);
  opWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  opWin.on('closed', () => { opWin = null; app.quit(); });

  openScreen();

  // F11 / Esc na tela do público
  ipcMain.handle('screen:fullscreen', () => { if (scrWin) scrWin.setFullScreen(!scrWin.isFullScreen()); });
  ipcMain.handle('screen:open', () => openScreen());
  ipcMain.handle('screen:nextDisplay', () => moveScreenToNextDisplay());
  ipcMain.handle('pickFolder', async () => {
    const r = await dialog.showOpenDialog(opWin, { properties: ['openDirectory', 'multiSelections'], title: 'Escolha a pasta das músicas' });
    return r.canceled ? [] : r.filePaths;
  });
  ipcMain.handle('openPhotosFolder', () => shell.openPath(path.join(app.getPath('userData'), 'photos')));
  ipcMain.handle('displays', () => screen.getAllDisplays().length);
  // Cria regras de entrada no firewall do Windows (pede permissão de administrador)
  ipcMain.handle('firewall:allow', () => new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve({ ok: false });
    const { execFile } = require('child_process');
    const exe = process.execPath.replace(/'/g, "''");
    const cmd = `netsh advfirewall firewall delete rule name="Karaoke Festa" & `
      + `netsh advfirewall firewall add rule name="Karaoke Festa" dir=in action=allow program="${process.execPath}" enable=yes profile=any & `
      + `netsh advfirewall firewall add rule name="Karaoke Festa" dir=in action=allow protocol=TCP localport=${srv.port} enable=yes profile=any`;
    const ps = `$p = Start-Process -FilePath cmd.exe -ArgumentList '/c ${cmd.replace(/'/g, "''")}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode`;
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true }, (err) => resolve({ ok: !err }));
  }));
});

app.on('before-quit', () => { if (srv) srv.close(); });
app.on('window-all-closed', () => app.quit());
