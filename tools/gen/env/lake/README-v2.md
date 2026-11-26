# ENV-lake v2

Runtime: `src/environments/lake/{index,painted,atmosphere,nearshore}.ts`.
Only lake-owned source, assets, generation tools and captures were edited.

Four built-in ImageGen requests, each referencing `docs/concepts/env-a.png` and
the existing `public/environments/lake/panorama.webp`. No external asset downloads.
Prompts: `cliff-prompt.txt`, `snow-prompt.txt`, `islet-prompt.txt`, `cloud-prompt.txt`.
The matching `*-original.png` files preserve generated RGBA. `prepare-cards.py`
removes faint exterior matte bloom, crops, adds transparent gutters and writes
the four runtime WebP files. `*-matte-check.jpg` verifies against sky blue.
`assets.json` records image sizes and RGBA8 plus mip estimates.

The 300m panoramic painting and its mirrored reflection remain. Curved alpha
cards are at 108m (cliff, -43 degrees), 185m (snow, +42 degrees), 49m and 56m
(pine islets, -56/+54 degrees). Cards use alpha coverage and write depth;
their mirrored copies preserve silhouette alpha and include wave displacement.
No procedural middle-distance ridges, tree clumps or sphere clouds remain.

The shared sun is -25 degrees azimuth / 9.5 degrees elevation. The slightly
higher elevation lets it emerge above the existing painted ridge (rather than
overpaint its blue face). The panorama sampler masks the sun behind mountains.
The sky halo, local panoramic warmth, glints and two kit lights share this sun.

Movement: masked painted waterfall flow, billowing spray, 3 drifting low mist
banks, independently twinkling golden wavelets, near-water waves, 2 V flocks,
painted drifting cumulus, pollen, 2 intermittent fish ripples, lily pad bobbing,
slender reed sway. All geometry and matrices are allocated during construction.

Run Vite on 5182, then `node tools/gen/env/lake/capture.mjs` and `verify.mjs`.
`python tools/gen/env/lake/compare.py` produces comparison/contact sheets.
Automation stubs Vite's HMR client while measuring to prevent unrelated parallel
edits from reloading the page. This does not change shared source or renderer.
`build-viewer.mjs` is a viewer-only fallback; the final full requested Vite build
also passed to `.local/dist-lake`.

Known shared-kit limitations handled locally: reflection does not preserve source
alpha; the sky disk does not use the painted skyline as an occluder. No shared
kit fixes are required for this environment. Viewer resource-memory reporting
would simplify future QA; verification currently probes the same factory using
a second renderer on the viewer page.
