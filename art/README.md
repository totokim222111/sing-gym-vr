# Blender art

Run `npm run art` at the repository root with Blender and Python 3.11. The build reads `BLENDER` first and then `blenderPath` from `.local/config.json`, then `blender` on PATH. Use `ART_PYTHON` to pick a Python executable. Missing Python packages are installed from `art/requirements.txt` into `.local/art-python`.

`sport_hand.py` builds the 90 × 85 × 105 mm fitted left glove, including four curled fingers, thumb, knuckle pads and strap. The renderer mirrors it for the right hand. RGBA vertex data stores coating roles and local occlusion. The forward knuckle plane is 50 mm from the grip origin. `reflection_probes.py` filters each arena into four roughness levels and stores a linear RGBM atlas in `public/environments/probes`.

`mechanical_hand.py` builds the default open-finger hand in fitted grip space. Positive Y is the dorsum and negative Z is the strike direction. The fist uses the existing displayed width (100 mm), height (85 mm) and strike plane (−50 mm). The wrist joint is at +55 mm and the sleeve ends at +155 mm. At 25 simultaneous orbs the renderer selects a lighter silhouette, then restores the detailed hand below 22. Both meshes retain the fitted envelope and six vertex coating roles in one primitive apiece, with hand colour and strike emission supplied by the renderer. Rebuild just this asset with `node art/run.mjs --mechanical-hand`. With Vite on port 5311, `node tools/check-glove-2.mjs` captures the lake review sheet, night guard and autoplay impact in `.local/review/glove2`.

`boxing_glove.py` and `steel_gauntlet.py` build the other two left fists in the same grip space, with the striking face at −50 mm. `fist_kit.py` holds what they share: panels wound toward an outside point, occlusion baked into vertex alpha, and the one-primitive export. Each model stays within 5,000 triangles and 90 KB and has no textures. The material roles are listed at the top of each script and shaded in `src/render/gloveAppearance.ts`. Rebuild only these two with `node art/run.mjs --fists`, or one with `--fists=boxing-glove` or `--fists=steel-gauntlet`.

`project.py` and `project_blender.py` regenerate the pad and lake projection atlases from BLENDER-2b, and `build.py` bakes the deck in Cycles. The lake reed and lily cutouts are paired alpha cards. `run.mjs` stages every Meshopt GLB and checks the four protected files against `blender2b-model-sha256.json` before publishing. Raw output goes to `.local/art2c`, while the current asset report and render comparisons go to `tools/shots/pbr1`.

The lake's in-game sun is at azimuth −25° and elevation +9.5°. In the 4096×1024 lake panorama, this projects to UV (0.43056, 0.478), or about (1764, 535) measured from the top left. That raw source pixel is sRGB (255, 226, 179), in the warm sky above the snow ridge. The deck keeps that baked key. Shore prop previews face the concept's bright upper-left side toward this light, and the environment applies its original height fog to the unlit paint.

The game uses the same grip transforms for both glove models and attaches the common strike aperture to the pad. `?art=legacy` selects the procedural art. The graphic-model row in VR Settings saves this preference. Low FX uses the procedural lake foreground to keep its geometry budget.

For the fitted glove and PBR comparison, start Vite on port 5189 and run `node tools/check-pbr1.mjs` with the pre-change captures in `.local/pbr1/before`. Use `--before` on the previous build to record them and `--play` for the audio-clock autoplay run.

Historical BLENDER-2c verification commands (port 5187):

```sh
node tools/check-blender1.mjs --blender2c
node tools/check-blender1.mjs --blender2c --budget
node tools/check-blender1.mjs --blender2c --autoplay
```

The guard comparison uses baseline frames in `.local/blender2/baseline`. Capture them with `--record-blender1` and `--record-blender2` against the corresponding builds. IoU compares alpha from the Blender render to the segmented concept. The turnaround frames have independent viewport registration. The 3/4 comparison uses one orthographic camera scale and mirrored glove orientations, with screen translations fitted to the reference.

See [asset licenses](LICENSES.md).
