# 사건의 지평선 하늘 그림

`sky.webp` — OpenAI 이미지 API, `gpt-image-2.6-sunburst`, 3840x1280, high (2026-12-24)

> Ultra-wide 3:1 panoramic deep space photograph, the view from inside a galaxy, full wrap-around environment plate for a VR space scene. A broad luminous band of the Milky Way crosses the whole image diagonally in one long gentle sweep, from the lower left edge up to the right, made of countless tiny unresolved stars that read as fine silvery-blue mist, cut by intricate dark brown dust lanes with feathery filaments and small cold knots. Around it large faint sheets of interstellar gas: deep sapphire blue and muted teal-grey on the left third, dusky violet and smoky rust on the right third, a few small glowing nebula pillars with bright rims far away. The central third is calmer and darker so a foreground object can be placed there. Long exposure astrophotography, extremely fine crisp detail, natural film-like noise floor, deep true black between structures, rich but restrained colour, high dynamic range, sharp from edge to edge. The left and right edges have similar brightness and colour so they can be joined. NO large round stars, NO lens flares, NO diffraction spikes, NO planets, NO moons, NO black hole, NO galaxies seen from outside, NO spacecraft, NO horizon, NO text, NO border, no painterly brush strokes.

`python tools/gen/env/horizon/prepare.py`가 이 그림을 하늘 한 바퀴로 잇고, `python tools/gen/env/budget-textures.py horizon`이 기기용으로 다시 담는다.
블랙홀의 원반은 그림이 아니라 계산이다(`art/env/horizon/lens.py`, `gas.py`).
