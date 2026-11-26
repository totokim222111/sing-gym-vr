# VR fitness environment concepts

- Generator: built-in `image_gen`; no separate API/CLI calls.
- Total generation calls: **4** (A: 2 including a portal edit; B: 1; C: 1).
- Selected originals: A `originals/env-a-02.png`, B `originals/env-b-01.png`, C `originals/env-c-01.png`.
- Final images: `docs/concepts/env-a.png`, `env-b.png`, `env-c.png` (1664×936, exact 16:9).
- Contact sheet: `docs/concepts/env-contact.png` (2992×692, white background).
- Every tool output is preserved under `originals/`; every exact submitted prompt is in `prompt-*-*.txt`.
- `attempts.json` records all four calls, selection decisions and limitations.
- `verification.json` records dimensions, final file hashes and format checks.
- `build_contact.py` reproduces output formatting and the labeled contact sheet with Pillow and Windows Malgun Gothic.

## Visual and 3D evaluation

| Concept | Mood | Straightforward construction | Main challenge |
| --- | --- | --- | --- |
| A 새벽 호수 | 평온하고 신선한 금빛 새벽 | 산 실루엣 카드, 수면 한 장, 안개 띠, 폭포 리본, 새 떼 | 산·폭포의 수면 반사와 안개 깊이를 낮은 비용으로 맞추기 |
| B 노을 해안 | 따뜻하고 탁 트인 저녁 | 절벽 덩어리, 바다 평면, 구름 층, 작은 등대 | 움직이는 해안 포말과 노을 반사를 단순하게 구현하기 |
| C 하늘섬 | 밝고 경쾌한 한낮의 부유감 | 반복 가능한 섬 덩어리, 구름 층, 폭포 리본, 새 떼 | VR 시점 변화에서도 구름 겹침·섬 깊이감을 유지하기 |

The 1.6m eye height and 20m portal distance are design intentions in the prompts, not measurable guarantees from a single concept painting. Native outputs are 1672×941. Only 4px from each side, 2px from the top and 3px from the bottom are trimmed for exact final 16:9; the artwork is not stretched. The contact sheet uses reduced copies and adds only the three requested labels.
