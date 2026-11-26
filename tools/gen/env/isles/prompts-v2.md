# 하늘섬 검수 보완 · built-in imagegen · 2026-11-18

추가 생성 3회, 누적 9회. 세 원본과 Pillow 후처리는 이 폴더에 보관한다.
첫 두 생성은 `docs/concepts/env-c.png`와 `panorama-original.png`를 화풍·색 기준으로,
세 번째는 시안만 기준으로 사용했다. 외부 그림과 API fallback은 사용하지 않았다.

## 7 · cloud-bank-v2-original.png · actual transparent alpha

Create one premium hand painted cel shaded animation background CLOUD BANK sprite on an actual transparent background, matching the two references' beautiful cloud painting. Landscape 2:1 aspect ratio. A continuous lush billowing mass of huge rounded cumulus cloud tops, viewed obliquely from ABOVE, with many overlapping natural scalloped lobes in varied sizes and sophisticated grouped soft-edged color shapes. Luminous clean white upper surfaces, very pale sky blue and delicate lavender undersides and gullies. Clear midday light from HIGH UPPER LEFT. The connected cloud bank should feel like a thick cushion in an endless cloud ocean, NOT a row of isolated balls, not low polygon 3D, no hard geometric facets or gray rock colors. Upper silhouette has tall rounded towers, central highest lobe; underside irregular scallops taper naturally, whole silhouette contained with 6% transparent padding. Match reference animation painting exactly in medium and color, no photographic cotton texture, no brush noise. No sky, horizon, floor, islands, text, labels, objects or cast-shadow plane. Real alpha transparency around the single coherent cloud mass, clean edges without glow halo. Intended as a large 2.5D cloud-ocean card seen beneath a floating sky island.

## 8 · meadow-v2-original.png · opaque

Create a square premium cel shaded animation background painted MEADOW GROUND MATERIAL for a small floating island promontory, seen flat orthographic from directly ABOVE. References are art direction only. Fill the whole square with rich fresh greens in large organic irregular painterly color patches: sunlit light yellow-green areas, deeper emerald green pools, mossy green and subtle warm yellow accents. Broad calm shapes, sophisticated clean animation background painting, few small groupings of short grass brush marks only. NO thin repetitive brush strokes, no striped or diagonal streak pattern, no tiled repeated motif, no individually rendered blades, no photographic texture, no rocks, flowers, trees, shadows of objects, sky or horizon. Think a single softly mottled grassy surface painted in broad color areas, lighting from high upper LEFT. Mid-value saturated greens matching the grassy islands in the references. No vignette, no central object, no text. The texture will cover the whole small meadow once rather than repeat as tiles.

## 9 · tufts-v2-original.png · actual transparent alpha

Create ONE game sprite ATLAS, square transparent image divided into a precisely aligned 2x2 grid of equal invisible cells. Exactly FOUR separate small low-growing GRASS AND WILDFLOWER TUFT sprites, one wholly inside each cell with at least 14% empty transparent padding. No drawn grid or labels. All four are the same refined hand-painted cel shaded animation background style, rich spring lime/emerald grass lit from high upper LEFT. Top left cell: a compact lush rounded short grass tuft with three tiny cream flowers. Top right: a compact dense short grass tuft only, graceful broad grouped painted blades. Bottom left: a compact short grass and clover tuft with a few small pale pink flowers. Bottom right: a compact small mound of tiny white and soft yellow meadow flowers with green leaves. Grass should look full, delicate and softly painted, not sparse spiky triangles; modest height, grounded silhouette, 3/4 side view as seen from a standing player's eye. Clean alpha silhouette around each tuft, no grass or ground plane connecting the cells, no brown soil, no strong cast shadow, no sky, trees, rocks, pots, UI, text or logos. Entire sheet has actual transparent background and no glow fringe. All sprites have their base near the bottom quarter of their own cell, no clipping.

## 런타임 준비

`python tools/gen/env/isles/prepare-v2.py`

- meadow: 768², 한 번 펼쳐 쓰며 반복하지 않는다.
- tufts: 1024² atlas, 각 셀의 그림을 alpha bbox로 맞추고 밑변을 통일한다.
- cloud bank: 1536×768, 생성 프레임에 닿은 끝을 둥글게 다듬고 실제 여백을 추가한다.
  밝은 반투명 RGB가 mip에 번지지 않도록 가장자리 알파·색을 함께 처리한다.
- 기존 섬·폭포·파노라마 그림은 재생성하거나 수정하지 않았다.
