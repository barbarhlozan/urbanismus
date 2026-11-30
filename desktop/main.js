// Dědina as an app of its own: Electron's window with the game in it, the
// same files as in the browser – the repo's folder while trying it out
// (`npm start`), a copy of them inside the app once built (`npm run dist`).
//
// Chromium won't load the game's modules from file://, so the files are
// served under app://dedina/ instead; the saves (localStorage) are kept for
// that address in the app's own data folder, apart from the browser's.
// `npm run dev` opens it with ?dev: the dev console and the Catalogue.

const { app, BrowserWindow, protocol, net, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = app.isPackaged ? path.join(process.resourcesPath, 'game') : path.join(__dirname, '..');
const DEV = process.argv.includes('--dev');

// The app's files are named Dedina, without the ě: Electron finds its helper
// apps by that name, and with the ě the Mac app crashed on start. Players
// still see Dědina (the window, CFBundleDisplayName); the saves keep it too.
app.setPath('userData', path.join(app.getPath('appData'), 'Dědina'));

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

function serve() {
  protocol.handle('app', (req) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url).pathname));
    // (nothing outside the game's folder)
    if (path.relative(ROOT, file).startsWith('..')) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function open() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 560,
    backgroundColor: '#ebe7dd', // the paper, before the game has drawn it
    title: 'Dědina',
    autoHideMenuBar: true,
    show: false,
  });
  win.once('ready-to-show', () => win.show());
  // the credits' links (the sounds' sources, licences) open in the browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) { e.preventDefault(); shell.openExternal(url); }
  });
  win.loadURL(`app://dedina/index.html${DEV ? '?dev' : ''}`);
}

app.whenReady().then(() => {
  serve();
  open();
  app.on('activate', () => BrowserWindow.getAllWindows().length || open());
});
// a game: closing its window (or Ukončit hru in the main menu) ends it, on a Mac too
app.on('window-all-closed', () => app.quit());
