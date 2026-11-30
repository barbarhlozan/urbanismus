// Draws a few buildings and trees as the Build menu draws them, and writes
// them as standalone SVG files next to this script (the browser tab's
// favicon.svg, and icons for whatever wants them), and the desktop app's
// icon (desktop/build/icon.png).
//
//   node icons/make.js            Blue pen (npm run icons)
//   node icons/make.js 3          another colour scheme, numbered as in
//                                 src/theme.js (SCHEMES) and the Colours menu
//
// The drawing is the game's own, in headless Chrome: icons/make.html puts
// each icon where the menu puts it, so styles.css applies as in the game,
// and writes what it shows onto each line (the files need no stylesheet).
// To add an icon, add it to ICONS in make.html. Chrome is found as the
// perf tools find it (tools/perf/chrome.mjs: Playwright's Chrome for
// Testing, or $CHROME); the game is served by serve.py, started here if it
// isn't running.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, server } from '../tools/perf/chrome.mjs';

const dir = dirname(fileURLToPath(import.meta.url));
const scheme = process.argv[2] ?? 0;

const origin = await server();
const browser = await launch({ dpr: 1 });
try {
  await browser.send('Page.navigate', { url: `${origin}/icons/make.html?scheme=${encodeURIComponent(scheme)}` });
  let icons = null;
  for (let i = 0; i < 100 && !icons; i++) {
    icons = await browser.evaluate('window.icons ?? null').catch(() => null);
    if (!icons) await new Promise((r) => setTimeout(r, 100));
  }
  if (!icons) throw new Error('icons/make.html drew nothing (see it in the browser for why)');
  for (const [name, svg] of Object.entries(icons)) {
    writeFileSync(join(dir, `${name}.svg`), svg);
    console.log(`${name}.svg`);
  }
  // The desktop app's icon: the house on a rounded sheet of the game's paper,
  // with the margin macOS leaves round its icons (824 of 1024 px), so it sits
  // in the Dock as big as the other apps' do. electron-builder makes the
  // Mac's, Windows' and Linux's icons from it.
  const [app, paper] = await browser.evaluate('[window.appIcon, window.paper]');
  const S = 1024, sheet = 824, house = 600;
  await browser.send('Emulation.setDeviceMetricsOverride', { width: S, height: S, deviceScaleFactor: 1, mobile: false });
  await browser.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await browser.evaluate(`document.documentElement.style.background = document.body.style.background = 'transparent';
    document.body.innerHTML = ${JSON.stringify(`
      <div style="position:fixed;left:0;top:0;width:${S}px;height:${S}px;display:grid;place-items:center;z-index:9">
        <div style="width:${sheet}px;height:${sheet}px;border-radius:${sheet * 0.225}px;background:${paper};
          box-shadow:0 10px 24px rgba(0,0,0,0.25);display:grid;place-items:center">
          ${app.replace(/width="\d+" height="\d+"/, `width="${house}" height="${house}"`)}
        </div>
      </div>`)}; true`);
  await new Promise((r) => setTimeout(r, 200));
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: S, height: S, scale: 1 } });
  const png = join(dir, '../desktop/build/icon.png');
  mkdirSync(dirname(png), { recursive: true });
  writeFileSync(png, Buffer.from(data, 'base64'));
  console.log('desktop/build/icon.png');
} finally {
  browser.close();
}
process.exit(0); // (serve.py, if started here, goes with it)
