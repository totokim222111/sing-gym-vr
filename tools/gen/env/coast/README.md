# 노을 해안 / coast

`src/environments/coast/index.ts` automatically registers `coast` with the existing environment registry. No shared source, package, game/UI, kit, or registry files are modified.

## Layers

- Painted 360° sunset sphere: radius 570m, 4096×1024. A new panorama has large sculpted gold-rimmed coral/magenta cumulus banks, a continuous indigo → violet → coral → orange gradient, and faint fan rays. Altitude-dependent slow cloud drift is in the shader. There is no finite cylinder cap; wrapped gradient derivatives avoid a rear mip seam, and a matching sea-haze color removes the horizon footer band.
- Left coast / lighthouse: curved opaque alpha-tested painting, radius 130m, azimuth −113° to −13°, sea baseline −31m. Separate lighthouse geometry provides two rotating low-opacity beams and a small player-facing flash about every 6.8 seconds.
- Right grassy cape: curved painting, radius 66m, azimuth 14° to 110°. Rear hills: curved painting, radius 195m, covering the rear 210°. A second rear painting at 155m adds low violet mountains, irregular tree groves and one tiny ivory windmill. Card ends sink behind nearby terrain, and their lower boundary meets or extends below the sea.
- Near 3D meadow: a gently descending promontory ending about 10.3m ahead. A 1024² hand-painted repeating grass albedo provides visible lime/emerald/golden brushwork; 12,000 small curved blades form 4,000 wind-blown clusters, kept very low inside 3.3m. There are 430 stemmed wildflowers in eight patches, three volumetric mossy toon rocks with sunset rims, eight low fence posts and six short fence rails.
- Opaque sea at −30m: pink/orange reflected horizon fading into saturated blue water, more distinct approaching wave crests, a wider brighter broken orange sparkle path and irregular advancing/retreating white curl foam, all in one surface pass. One very slow distant sailboat. Three near gliding gulls, seventeen distant flock birds, and 56 windborne flower petals / grass seeds.
- Larger higher amber/vermilion sun disk: approximately three quarters of the portal diameter, wide soft warm halo with extremely faint rays. One warm key + brighter cream ambient preserves the temporary deck's ivory and coral colors; no extra light, postprocessing, or reflection render target.

## Reproduce

```powershell
python tools/gen/env/coast/prepare.py
npx vite --host 127.0.0.1 --port 5183 --strictPort
node tools/gen/env/coast/check.mjs
python tools/gen/env/coast/compare.py
npx vitest run src/environments/coast
npx tsc --noEmit
npx vite build --outDir .local/dist-coast --emptyOutDir
```

The QA browser stubs only Vite's HMR transport to avoid reloads caused by other isolated tasks; no shared viewer or Vite configuration is changed. `--quick` captures four primary directions, and `--captures-only` refreshes every visual capture without repeating the completed lifecycle audit. Close only the server started on 5183.

## Verification

Chrome headless / ANGLE SwiftShader, desktop single view, 1664×936, eye height 1.6m, FOV 64°. All required captures use the shared `env-viewer.html`; the test-only color spheres are removed immediately after their capture and are never constructed by the environment factory.

- Maximum measured with temporary stage: **32 calls, 50,351 triangles**. Front without stage: **24 calls, 48,055 triangles**. No Quest headset FPS claim.
- Six texture maps total: **39,584,281 bytes estimated RGBA8 including mipmaps** (37.75 MiB). Card long edges ≤2048; panorama 4096×1024; ground tile 1024². See `assets.json`.
- One conservatively counted broad translucent/additive halo. Two tiny lighthouse cones and one tiny flare. The panorama, sea, terrain, cards, grass, flowers, seeds, birds and sailboat are opaque / alpha tested; no stacked full-screen transparency.
- Three unit tests pass: registration and ready, one-time disposal of every resource including instance matrices, and cancellation during loading. Global TypeScript check passes. The coast output build succeeds; the shared Three chunk emits the existing >500kB size advisory.
- Sixty real seconds: geometry 22→22, texture 6→6, raw GL buffers 84→84, GL textures 10→10, programs 18→18. No console / page / HTTP errors.
- Four isolated coast lifecycle cycles and loading cancellation restore the same baseline: geometry 2, texture 0, raw buffers 9, raw GL textures 4, programs 2. Full evidence: `tools/shots/env-coast/report.json`. The latest visual-pass numbers are in `capture-report.json`.

## Visual review

The original concept and actual viewer are side by side in `concept-compare.png`. The full ten-view / motion contact sheet is `review-sheet.png`. Front / ±45° / ±90° / rear / up30 / down20 and two fixed-time motion images are all 1664 pixels wide. Additional `color-readability.png` tests mint, coral and yellow at 5m / 11m / 17m; `deck-overlook.png` shows the near deck at pitch −8°.

Human-review revision: the dark overhead oval is removed; large cumulus banks and a smooth violet zenith replace the thin-cloud/capped sky. Sea gradients, white surf curls, painted meadow brushwork, smaller clustered grass, mossy rock volume, warm ivory deck, larger sun/halo, and the rear grove/windmill painting are checked directly in the refreshed captures. Near, middle and far mint/coral/yellow QA spheres remain distinct against the sunset. Real headset stereo comfort and 72Hz performance remain unmeasured.

## Shared kit finding

`assemble.dispose()` releases geometry/material/texture resources but does not call `InstancedMesh.dispose()`. Three's object-owned instance-matrix buffers therefore survive a normal kit teardown. Coast wraps its own disposal and releases all seven instanced meshes exactly once. Please consider adding this handling to the common kit separately; this task does not edit it. The viewer's `set()` promise for a superseded load also never settles, so cancellation QA awaits the environment's own `ready` contract rather than the superseded viewer promise.

## Asset provenance

Six built-in ImageGen calls total, three in this human-review revision. Originals and prompt records are in this directory; runtime WebP textures are in `public/environments/coast/`. No external asset downloads, dependency installation, billable API fallback, commits, pushes or deployment.
