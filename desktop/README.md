# Dědina as a desktop app

The game in a window of its own (Electron), from the same files as in the browser: work on the
game as ever (`python3 serve.py`), and build the app when it's ready. Nothing here changes the
game, and the game needs nothing from here.

    cd desktop
    npm install        # once: Electron and electron-builder (only here, not for the game)
    npm start          # the game from the repo's files, in the app's window
    npm run dev        # the same with ?dev (the dev console, the Catalogue)
    npm run dist       # the installer for this computer, in desktop/dist/

`npm run dist` builds for the system it runs on: a `.dmg` on a Mac, an installer (`.exe`) on
Windows, an AppImage on Linux. `npx electron-builder --dir` makes just the app folder, to try.

- The files are served under `app://dedina/` (`main.js`): Chromium won't load the game's
  modules from `file://`.
- What goes into the app is the `extraResources` list in `package.json`: the game's own files,
  not labs/, press/, tests/, tools/, docs/ or drawings/. A new top-level folder the game loads
  from has to be added there.
- The saves live in the app's own data folder, apart from the browser's: a town played in the
  browser isn't in the app (Otevřít ze souboru brings one over).
- Links out (the credits) open in the browser.
- Not done yet: the app's icon, and signing (without it macOS and Windows warn on the first
  start).
