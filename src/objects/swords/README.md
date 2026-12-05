# 듀얼 소드 기물

게임은 기계 주먹과 몸 동작 기물을 공유하고, 칼날·노트·절단 효과는 SwordArt의 인스턴스 배치를 사용한다. 모든 길이는 미터, 시간은 초다.

- `blades.fit(hand, forward, pitch, length)`가 보정된 주먹에 손잡이 중심과 장착 각도를 지정한다. `blades.segment`의 월드 좌표 양 끝점을 판정과 렌더링에 같이 쓴다. 무대 기준으로 바꾼 뒤 `SwordSabers.poseSegment`에 넘긴다.
- `targets.begin`, `targets.slash(note,x,y,z,scale,index,previous)`, `targets.end` 순서로 프레임을 제출한다. 연결선은 이어지는 두 노트가 모두 살아 있고 같은 손의 실제 앞 노트가 제출됐을 때 나타난다.
- `hit`과 `deflect`의 `cut`에는 노트, 스케일, 칼날의 접점, 절단면 법선, 접점에서 칼날이 움직인 방향이 담긴다. 동기 리스너는 이 값을 즉시 소비한다. 효과는 필요한 값을 풀에 복사한다.
- 원뿔 `강철`·`룬석`·`나전 칠기`와 구슬 `젤리`·`플라스마`·`크리스털`은 복싱 기물과 별도로 저장한다(`swordShell`, `swordBead`). 저장된 `stone`(옛 현무암)은 `룬석`으로 읽는다. 원뿔 `무작위`는 이전 곡의 재질을 제외하고 고르며, 다시 시작하면 같은 재질을 쓴다. 목록·한국어 이름·읽기 함수는 `shells.ts`에서 내보낸다.
- 절삭음은 코드에서 만들고 공용 타격음 음량과 리미터를 거친다. `npx tsx tools/render-sword-sfx.ts`로 WAV와 음량 표를 만든다.
