# Dědina as a desktop app

The game in a window of its own (Electron), from the same files as in the browser: work on the
game as ever (`python3 serve.py`), and build the app when it's ready. Nothing here changes the
game, and the game needs nothing from here.

    cd desktop
    npm install        # once: Electron and electron-builder (only here, not for the game)
    npm start          # the game from the repo's files, in the app's window
    npm run dev        # the same with ?dev (the dev console, the Catalogue)
    npm run dist       # the installer for this computer, in desktop/dist/
    npm run itch       # the game for the browser, zipped for itch.io (HTML), in desktop/dist/

`npm run dist` builds for the system it runs on: a `.dmg` on a Mac, an installer (`.exe`) on
Windows, an AppImage on Linux. `npx electron-builder --dir` makes just the app folder, to try.

- The app's files are named `Dedina`, without the ě: Electron finds its helper apps by that
  name, and with the ě the Mac app crashed on start. Players still see Dědina (the window, the
  Dock, the Windows shortcut), and the saves keep their `Dědina` folder.
- The files are served under `app://dedina/` (`main.js`): Chromium won't load the game's
  modules from `file://`.
- What goes into the app is the `extraResources` list in `package.json`: the game's own files,
  not labs/, press/, tests/, tools/, docs/ or drawings/. A new top-level folder the game loads
  from has to be added there.
- Neither carries `sounds/radio-song.mp3` (under copyright, sounds/README.md): the radio is
  quiet in what's published. On itch the zip is uploaded as an HTML game, `index.html` at its top.
- The saves live in the app's own data folder, apart from the browser's: a town played in the
  browser isn't in the app (Otevřít ze souboru brings one over).
- Links out (the credits) open in the browser.
- The main menu has **Ukončit hru** here (not in the browser); closing the window ends the
  game too, on a Mac as well.
- Not signed, as a basic Unity build isn't: the Mac app has only an ad-hoc signature
  (`mac.identity: "-"`, enough for it to run on Apple silicon), the Windows one none. Players
  see a warning on the first start: on a Mac, the app won't open until it's allowed in System
  Settings › Privacy & Security › Open Anyway; on Windows, SmartScreen's "Windows protected
  your PC" › More info › Run anyway. Signing for real takes an Apple Developer account
  (notarizing) and a Windows signing certificate; electron-builder does the rest.
- The app's icon is `build/icon.png`, the chalupa as the map draws it, Blue pen on paper;
  `npm run icons` (in the repo) draws it again with the favicon, when the house changes.
