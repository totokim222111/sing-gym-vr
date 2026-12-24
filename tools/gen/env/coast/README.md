# 노을 해안 / coast

1. Pictures: `request-front.json`, `request-rear.json` and their `-night` edits (the day picture at 1536 px as reference) gave the four `source-*.webp` files.
2. `python tools/gen/env/coast/prepare.py [plates] [surfaces]` joins them into `panorama.webp` and `night.webp` and makes `surface.webp` and `water.webp`.
3. `python tools/gen/env/budget-textures.py coast` writes the headset grids (`*-hires.webp`).
4. `node art/env/coast/build.mjs` models the mole, traces the light and writes `scenery.glb`, `ground*.webp` and `sea*.webp` (about 2 minutes, `--draft` for a quick look). Measurements shared with the venue live in `src/environments/coast/plan.ts`.
5. Capture the faces and the card of each mood, then `node tools/gen/env/bake-venue.mjs coast <day folder> <night folder> --lobby <day faces with the platform>` writes the probes, the lobby ambient and the thumbnails.

If the painted sun or moon moves, measure its bearing again and update `SUN` and `MOON` in `plan.ts`: shadows, glitter and glare all follow it.
