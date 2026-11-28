# minirackable

A browser-based STL generator for 3D-printable mini rack gear (10" by default, 19" supported).
Pick a part, adjust the parameters, preview it in 3D and download a watertight STL.

Everything runs in the browser. Geometry is built with [manifold-3d](https://github.com/elalish/manifold) compiled to WebAssembly, so there is no server and nothing is uploaded.

## Getting started

Requires Node.js 20.9 or newer.

```bash
npm install     # also copies manifold.wasm into public/
npm run dev     # http://localhost:3000
npm run verify  # generate every part under Node and check the meshes
npm run lint
npm run build
```

## Parts
- **Shelf**: cantilever shelf with corner gussets, a rear lip (flat or 45° ramp), optional side walls, a slotted or hex-vented floor and an optional open front window.
- **Device mount**: a faceplate cutout sized to your device plus a tray that holds it.
  - Pass-through (slides in from the front) or bezel (inserts from the back, a lip holds the front).
  - Up to 8 devices side by side on one panel, each with its own size. With the gap between devices set to 0, neighbouring trays share one double-thick wall as tall as the taller device's.
  - Left, centre or right alignment, and bottom, centre or top in the panel. Raised trays get a ribbed riser that prints without supports.
  - Optional side pass-through for a cable: round hole, open-bottom notch or keystone jack.
  - Tray extras: vented walls and floor, zip-tie slots, a top lip over the device, and a rear stop (corner ears, flat, or 45° ramp).
  - Auto height picks the smallest U that fits the tallest device.
- **Keystone patch panel**: rows of snap-in keystone jacks (RJ45, HDMI, USB and so on) with presets for standard, slim and bulky jacks or custom spacing, plus adjustable opening and clip-lip sizes.
- **Blank / vent panel**: solid, slotted or hex-vented filler panel, 1–8U, with optional stiffening ribs.

**Print orientation.** Faceplate down is the default, since it gives the cleanest front face and most accurate panel. "Auto" falls back to base down when a part is too tall for your printer. Parts adapt to the orientation: hex vents rotate so a vertex points along the build direction, which keeps every hole self-supporting. Rear lips and stops become 45° ramps when the faceplate is down.

Global settings cover rack standard, rail holes, faceplate thickness and fit tolerance. Printer settings cover bed size and **split**, which cuts the part into two halves joined with M3 bolts and a nut trap. The design is encoded in the URL hash, so any link reproduces it, and it is also saved in the browser's local storage.

## Layout
- `src/lib/rack.ts`: rack standards (EIA-310 hole pattern, widths).
- `src/lib/parts/*`: one file per part generator, all built from `common.ts` helpers.
- `src/lib/geo.ts`: manifold-3d wrapper that frees WASM memory after each pass.
- `src/lib/generate.ts`: build → split → print orientation → bed check → meshes.
- `src/components/*`: shadcn UI, parameter forms and the react-three-fiber viewer.
- `scripts/verify.mts`: builds every part and a set of variants under Node and fails on any non-manifold mesh.

## Contributing

Adding a part type means writing a `PartDef` (params + `build()`) and registering it in `src/lib/parts/index.ts`. The UI picks it up automatically. Add a case for it in `scripts/verify.mts` and run `npm run verify` and `npm run lint` before opening a pull request.

## License

© 2026 Yogesh. Licensed under [Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International](LICENSE) (CC BY-NC-SA 4.0).

This covers the source code, the part designs and the models you generate with them:

- You can use, print, share and modify all of it for free.
- You can't sell it. That includes the generated STL files and prints made from them.
- If you share a modified version, it has to carry the same license and credit this project.

Third-party dependencies keep their own licenses.
