# SCAD editor and engine

[Maker Workbox SCAD](https://github.com/MakerWorkbox/makerworkbox-scad) is a public Git submodule at `apps/cad/source`. The editor and engine use AGPL-3.0-or-later. The About page links to the matching source revision.

## Build on Windows

Install PowerShell 7, Node.js 24.2 or later, Rust, and the [Visual Studio and WebAssembly prerequisites](https://github.com/MakerWorkbox/makerworkbox-scad/blob/main/docs/building.md). Run these commands from the Maker Workbox root.

```powershell
rustup target add wasm32-unknown-unknown
npm run setup
npm run build
```

Setup initializes the pinned submodule and installs dependencies. The build compiles the engine and editor into ignored output under `apps/cad/dist`. The site links to the matching GitHub revision. The local packaging archive stays in the ignored build directory. Keep the submodule clean. The dashboard applies the site theme and example controls during assembly.

## Update the pin

1. Fetch the new revision with `git -C apps/cad/source fetch origin`.
2. Run `git -C apps/cad/source checkout --detach <commit>`.
3. Stage the new revision with `git add apps/cad/source`.
4. Run `npm -C apps/cad/source/app ci`, then `npm test`, `npm run check`, and `npm run test:browser`.
