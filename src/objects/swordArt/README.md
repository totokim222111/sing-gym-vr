# Dual-sword art

Import from `src/objects/swordArt/index.ts`. The module uses Three.js, the existing painted-light PBR shader, and plain poses. The interactive Korean lab runs at `/lab/sword-lab.html` on Vite.

## Coordinates and poses

All distances are metres. Pass seconds from one monotonic clock. Attach all four roots to the same stage and supply positions, eye, directions and orientations in that stage's coordinate system. Keep the stage at unit scale. At neutral rotation the camera looks along −Z, +X is screen right, and +Y is up.

A note's origin is the sphere centre. Its local **+Y points toward the cone apex**, along the required swing. Enter at the exposed −Y hemisphere and continue toward +Y. The guide opening is the local YZ plane. `angle` turns the note around +Z. For a desired direction `{x:dx,y:dy}`, use `Math.atan2(-dx,dy)`. Zero points up, +π/2 left, and −π/4 upper right. At the default target size of 1.25 the visual sphere radius is 0.19 m. The steel, rune, lacquer and bamboo cones share the apex and the inner hollow, and their outer skin stays at least 1.5 % outside the sphere (tested).

Each saber grip is at the centre of the grasp. Orient its local **+Y down the blade**. The emitter sits 0.117 m along +Y. The rounded blade extends another 1.00 m by default. Length is clamped to 0.80–1.20 m. Keep the existing mechanical fist parented to the hand and supply the calibrated grasp pose to the saber. The lab mounts the unmodified fist independently.

## Frame submission

```ts
import {artFinish, SwordNotes, SwordSabers, SwordEffects, SwordStrokes} from './index';
import {copyLighting, getSceneLook} from '../../render/sceneLook';

const finish = artFinish({bead: 'gel', shell: 'steel'});
void finish.precompile(renderer, camera); // all twelve bead × cone programs, before any is shown
const notes = new SwordNotes(finish, 96);
notes.glow = glows(stage); // bead halos go into the stage's shared glow batch (render/glow.ts)
const sabers = new SwordSabers(finish);
const effects = new SwordEffects(finish, 12);
const strokes = new SwordStrokes(768);
stage.add(notes.root, sabers.root, effects.root, strokes.mesh);

// Once per frame, reusing the caller's pose vectors and note records.
copyLighting(finish.uniforms, getSceneLook(scene).lighting);
notes.begin(time, eye); // the eye places each halo just behind its bead
strokes.begin(eye);
notes.add(note);
sabers.pose('L', leftGrip, leftRotation, time, strokes, 1.00);
sabers.pose('R', rightGrip, rightRotation, time, strokes, 1.00);
sabers.crossing(time, strokes);
effects.update(time, eye, notes, strokes);
notes.end();
strokes.end();
```

- `SwordNote` contains `position: {x,y,z}`, `angle`, `hand: 'L'|'R'`, `kind: 'directional'|'any'`, and optional `scale` and `seed`. The seed (the game passes the chart index) sets the jelly wobble phase, the plasma bolts' turn and the crystal's sparkle timing; without it the art hashes the note's x, y and angle, so a flying note keeps its phase. A frame can mix hands and kinds. The bead (`gel` 젤리, `plasma` 플라스마, `crystal` 크리스털) and the cone (`steel` 강철, `rune` 룬석, `lacquer` 나전 칠기, `bamboo` 죽순) belong to the finish: `finish.setStyle({bead, shell})` switches every target, cut piece and hilt at once. Ids, labels and profile readers are exported from `src/objects/swords/shells.ts`.
- The studio keeps one fixed-capacity batch per kind. Play uses `new SwordNotes(finish, 160, true)` to group beads by apparent radius from the centre eye. Both eyes see the same level. Beyond the 1.3° and 0.64° thresholds, uncut beads use progressively simpler surfaces with the original colour, direction and size. Cut fragments and flashes always use full geometry. `notes.add` returns false if its batch is full. Stroke capacity is measured in quads and excess quads are omitted.
- `sabers.hide(hand)` clears tracking and ribbon history for that hand. The blade, halo and hilt each batch both hands in one draw.
- Swing ribbon: every pose also feeds a ring of pose samples per hand. While the tip moves faster than about 2 m/s (full strength from 5.5 m/s) the sabers draw a ribbon of light from 15 % of the blade to just past the tip along the last 0.30 s of path (`RIBBON_LIFE`): a Hermite spline through the samples (emitter and blade direction, time as the knot) cut into sub-segments of at most about 3° of blade turn, brightest behind the blade and fading with age only, so a point of it never brightens again. A sample more than 0.14 s after the last, a clock that runs backwards, an emitter jump over 0.5 m or a tip speed over 45 m/s starts a new, unconnected run. Both hands share one premultiplied draw (`sabers.ribbonMesh`, also in `warmMeshes`); `beam` gives a clean ribbon, `flame` the same ribbon with a ragged, burning tail from one lookup of the blades' noise tile, `steel` a thinner body under a fine white-hot line, `crystal` small glints scattered through it (uniforms, no second program). Peak opacity is 0.10 per layer, so even four stacked layers (a figure-eight folding over itself in view) cover a target by at most 0.35. Strokes no longer carry a trail: they hold the flame's wisps, the crystal's splinters and the crossing sparks.
- `sabers.poseSegment(hand, base, tip, gripRotation, time, strokes)` places the emitter and blade tip at measured collision endpoints. The calibrated grip orientation supplies the twist around that segment.
- `effects.cut(note, planeNormal, bladePath, time, strength, level)` snapshots the note. `planeNormal` is perpendicular to the blade plane. `bladePath` is the swing tangent. Both are stage-space vectors. Remove the original live note on the cut. The pool submits the two capped bead halves and two rigid jaw fragments through the note's original batch for 0.32 s. Jelly parts softly and drips, plasma flashes white while its filaments snap outward, crystal cleaves rigidly and throws tumbling shards.
- Pass the measured blade contact as the optional final argument to `effects.cut` to start the cut streak and droplets at that point.
- `effects.clang(note, contact, time, strength, level, followPosition?)` snapshots the shell and spark origin and returns 0.19 s. During that interval skip ordinary submission of the struck note. Pass its stable, mutable position vector as `followPosition` to keep it moving under recoil, then resume ordinary submission. Contact is in stage space.
- Both effects accept normalized impact strength and FX level in [0,1]. Level zero preserves the cut or recoil and suppresses secondary streaks and particles. The pool reuses the oldest slot at capacity. `effects.reset()` clears transients on a song change or seek.
- `artFinish()` defaults to multisampled coverage for the fragment fade. Use `artFinish({multisampled:false})` for a single-sample target. Copying the place's lighting also binds its prefiltered RGBM probe and mood. The standalone default uses painted daylight. The caller owns the probe.
- On teardown, call `dispose()` on notes, sabers, effects and strokes, then `finish.material.dispose()`.

## Geometry and finishes

`geometry.ts` defines the two capped bead halves and closed, separately pivoting jaws. Every vertex carries two alternate shapes (`posB/nrmB`, `posC/nrmC`): on bead parts the plasma glass and the cut crystal (projected onto the facet rings shared with the shader), on cone parts the rune and lacquer turnings. The bamboo shoot is not a turning, so it has attributes of its own that only its three programs declare: `posD` (position and role), `nrmD`, and `leafD` (distance to the husk's edge, share of its length, angle from its midrib, tone). `dressBamboo` lays ten overlapping husks over the same cone vertices: each husk is cut on a 20° lattice, triangles hidden under outer husks are dropped, inner husks sink until no flat facet shows through, and spare vertices collapse to a point, so the triangle count does not change. The role attribute packs the three surface roles (`base + 16·B + 256·C`), plus 4096 on a bead half that sits under a cone. `finish.ts` compiles one program per bead × cone with the `BEAD` and `SHELL` defines, so each program carries only its two finishes; hands and kinds still share each draw. Preserve the aperture, slot plane and apex. The shader integrates narrow trim and inlay over its pixel footprint.

A directional note uses 1,376 triangles at every distance. Free notes use 752. A hilt uses 772. Each blade adds 616 triangles in the `beam` style (core and halo) or 480 in the `flame` style, 486 in `steel` and 322 in `crystal`; every style exists from construction (`warmMeshes`) and only the chosen one is drawn, always in two draws for both hands. A droplet uses 42. Sparks, wisps and slash streaks use two triangles apiece. The swing ribbon uses two triangles per path segment, at most 180 segments (360 triangles) per hand, and only while it has something to draw. The bead halos add one shared draw and two triangles per bead. Fists and venue geometry have separate budgets.

## Blade styles

- Every style is one body and one light, both hands instanced, no depth write, thinned near the line of sight. Shared vertex code, `visibility()` and `BLADE_ROLL` (which turns the flat of a solid blade to the player in guard) live in `bladeShader.ts`; `beam` and `flame` in `sabers.ts`; the solid blades in `solidBlades.ts`.
- `steel` — a closed forged section (8.25 cm wide at the root, 7.7 cm before the point, 3.4 cm thick, 17 cm point) with hollow-ground bevels, a honed edge and a fuller that holds a rod of hand light. It mirrors the place's probe and the studio cards. A short guard seats it on the emitter prongs; guard and neck are in the mesh twice and the vertex shader keeps the copy that sorts right for this eye.
- `crystal` — one convex, irregular hull (8.2 cm wide, 5.2 cm thick) with real facets. Each facet refracts the eye ray once to a lit heart, veins and six far facets; glints wake with swing speed.
- The hand's own light on the solid blades is mixed in after the tone curve, so mint and coral hold in bright and dark places. Both bodies end exactly at the judged tip (tested).
- Picker thumbnails: `public/assets/swords/<style>.webp` for the blades and `cone-<style>.webp` for the cones, 256 px, `#132532`, left hand.

## Finishes

- Beads are lights: each has a hot heart that reads from 15 m and a halo in the hand colour from the shared glow batch (one quad per bead, just behind it, offset to the open side; it flares on a cut and is skipped on the low quality tier like the boxing halos). `gel` — a soft, wide glow deep in the open half seen through the jelly, a dark saturated skin, a transmitted-light crescent, two suspended bubbles and a crisp wet highlight with a sun pin-point riding a slow wobble. `plasma` — thin glass with a white-hot nucleus and four 3D bolts (a kink and a fork each, built once per frame on the CPU by `finish.tick`) drawn by their distance from the view ray, so they cross in depth; on a cut, six jagged bolts crackle outward. `crystal` — 34 irregular facets (`gemFacets`, shared by the vertex projection and the shader); each facet refracts the core light as a whole, with its own brightness tier, mirrors the studio cards as a unit and a four-point star sparkles now and then on the side facing the eye.
- Cones: `steel` — three shingled plates with proud bevelled edges, staggered seams, rivets, forging mottle and a hand-coloured light channel in the rim. `rune` — dark hewn basalt (vertex chips, faceted shading, honed patches against rough split faces, chipped pale edges, mineral flecks) with a tall carved band of glowing runes between two lit channels and chevrons climbing each jaw toward the tip. `lacquer` — black lacquer under a glassy coat with nine large mother-of-pearl rosettes, leaves, cut strips and lozenges whose hue shifts with the view, a tall gold rim, a gold tip and a faint cool edge light. `bamboo` — ten pointed husks in a rising spiral, olive to warm brown, with fine ribs, a dry silky sheen, a frayed pale edge and purple-brown flecks near the tips; the hand colour glows from the gaps round every husk and from the slit. Cut open it shows a pale section with the stacked chambers of a shoot (its halves turn that section to the player), and it throws torn fibres and tumbling husk flakes instead of sparks; a clang keeps the hard amber sparks and stays closed. Every cone has a thin hand-tinted silhouette rim at night and at distance, and its tip turns to the hand colour far away (an arrowhead for the cut direction).
- Detail fades by pixel footprint: lines are box-filtered over two pixels, glyph and inlay bands fall back to their averages, facets relax toward the round bead and bolts soften into the nucleus glow.
- Reflections: the place's probe plus three analytic studio cards (key softbox, cool strip, warm back). No textures, no extra pass.
