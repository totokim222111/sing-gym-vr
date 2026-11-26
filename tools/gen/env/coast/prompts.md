# Built-in ImageGen provenance

Six built-in image generation calls total, including three for the human-review revision; no API key, downloaded assets, artist names, or external asset services. Reference images were inspected before generation. Originals are preserved here; `prepare.py` performs texture sizing, alpha cleanup, seam cross-fade, and the right-cape baseline resampling.

## 1 — panorama-original.png

Reference: `docs/concepts/env-b.png`. Generate a production 4:1 cylindrical sunset coast panorama, center facing west over the ocean, edges facing rear land and joining seamlessly. No sun disk, stage, portal, rails, foreground coast, grass, birds, people, boats, or text. Match the reference's clean cel-shaded animation background with elegant large color planes. Sky occupies the top 88%; a level blue-violet distant ocean horizon occupies the bottom 12%. Center horizon restrained coral-orange/apricot, clear central 12% for game objects, deep indigo-blue/periwinkle upper sky. Huge sculpted coral, salmon, peach cloud strata on the side quarters, purple undersides, warm center-facing rim light. Only low soft mauve rear mountains at the outer eighths. Matching cloud colors and altitudes at both wrap edges. No gritty or photographic texture, no dazzling white light.

## 2 — cards-original.png

References: concept and panorama original. One transparent 3:2 atlas with three distinct horizontal cutouts separated by empty transparent space. Consistent premium cel-shaded animation background; olive/lime grass, purple-slate rock shadows and orange/salmon sunset facets, no grain or black outlines. Top row: long left coastline of overlapping grassy cliffs receding to a small ivory/red lighthouse at the right tip. Middle row: nearer right grassy headland rising toward the right, stepped violet cliffs and coral rock facets, subtle wildflowers. Bottom row: wide quiet rear rolling green hills with distant low mauve mountains. No sky, ocean, white surf, glow, labels, logos, game elements or people. Continuous grounded landmasses, clean alpha contours, no white fringe.

## 3 — left-coast-original.png (replaces atlas top row)

References: concept and panorama original. One transparent 3:1 front-elevation coastline cutout. All cliff feet must meet the same horizontal sea-level line at 95% image height, with a continuous solid painted rock face down to that line, including below the lighthouse. Grass-covered red-orange and slate-purple coastal cliffs, overlapping shelves and lavender mountain backdrop entering from the left. Terrain descends toward a right cape with a small ivory lighthouse and red roof at x=87%. Left green hilltop near y=20%, lighthouse hilltop y=45%, lighthouse top y=30%, all cliff feet y=95%. Craggy nearly vertical right cape edge at x=96%. Broad clean rock facets and occasional diagonal strata; no repeated thin vertical stripes, floating land, ocean, white foam, sky, glow, furniture, figures, text, or game elements. Sunset light from offscreen right, vivid olive/lime green grass and cool purple shadows. Only the sky/outside of the cape transparent; solid rock below.

## 4 — panorama-v2-original.png (current sky)

References: concept and first panorama. New 360° sunset sky, center facing sunset, wrap edges behind. Two enormous rounded cumulus hero banks requested at x38% and x62% so their gold upper/inner rims and coral-vermilion-magenta undersides fill the front-side sky. Multiple sculpted overlapping cloud layers, calm narrow central gameplay corridor, further gentle rear cloud banks. Deep violet-indigo upper sky through lavender, coral and orange at the level horizon; soft cloud-free top, matching wrap colors, very faint broad fan rays. No terrain, sun disk, buildings, text, foreground, photographic effects or grain. Runtime projects this onto a continuous sphere with an altitude-based violet zenith gradient and a matching sea-haze transition.

## 5 — meadow-v2-original.png

Reference: concept. Square seamless top-down diffuse meadow painting. Entire surface thick grassy earth with broad irregular lime/golden olive patches and emerald/moss-green shaded patches. Deliberate short tapered brush strokes suggest small grass tufts, varying loose clusters rather than grain or a grass photo. Golden sunset on lit patches, green shadows, a very few tiny pale wildflower flecks. No horizon, sky, rocks, large individual blades, buildings, figures, text, perspective, cast shadows or central focal point. Repeat both axes; 1024×1024 runtime tile.

## 6 — rear-v2-original.png

References: concept and current sky. Extremely wide low transparent rear countryside cutout: rolling green hill strip, layered low mauve/purple mountains, irregular groves of small rounded deep-green/indigo trees, one tiny ivory windmill with coral roof and four wooden sails toward x65%. Continuous grassy band along the full bottom, no floating island or ground cutaway. Warm sunset from the viewer lights the fronts cream/gold, with lavender and blue-green shadow patches. Transparent above all silhouettes, no sky, clouds, glow, labels, people or photographic grain. Confident clean animation-background color planes and a shallow landscape strip.
