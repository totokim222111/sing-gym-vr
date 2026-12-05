# 그록짱 (grok) 녹음 대본

> 이 파일은 `node tools/voice/build-sheets.mjs`가 만든 것입니다. 대사를 고칠 때는 `src/coach/voice/script/grok.json`을 고치고 다시 실행하세요.

## 목소리 설계

- 한국어: 20대 초중반 여성. 조금 낮고 허스키한 음색, 힘 있는 발성. 빠르고 툭툭 던지는 말투. 기본 감정은 장난스러운 도발(teasing)과 자신감(proud). 인정할 때는 짧고 쿨하게, 목소리를 낮춘다. 피할 것: 진짜로 화난 고함, 위협적인 톤, 비웃는 웃음.
- English: Woman in her early-to-mid twenties. Slightly low, husky voice with strong projection. Fast, offhand delivery that tosses lines out. Default emotions are playful provocation and swagger. When she gives credit, it's short, cool, and lower in pitch. Avoid: genuinely angry yelling, menacing tone, mocking laughter.

전체 142줄 — 1순위 43줄, 2순위 59줄, 3순위 40줄. 1순위부터 녹음하세요.

## 1순위 — 먼저 녹음 (카운트, 경고, 콤보, 완주, 기본 인사)

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `grok-greet_first-1` | 처음 만남 | 어이, 신참. 버틸 자신 있냐? | Hey, rookie. Think you can hang? | teasing · 2 · normal · 4초 이내 | 씩 웃으며 도발<br>Smirking challenge |
| `grok-greet_first-2` | 처음 만남 | 처음이라고 봐주는 거 없다. 대신 끝까지 같이 뛴다. | Newbie or not, no going easy. But I've got your back. | teasing · 1 · normal · 4초 이내 | 거칠게 시작해 뒷말은 든든하게<br>Rough start, solid and loyal at the end |
| `grok-greet_first-3` | 처음 만남 (소드만) | 신참이 검을 들었네? 버텨 봐라. | A rookie with blades? Let's see you hang. | teasing · 2 · normal · 4초 이내 | 도발하듯, 끝은 낮게<br>Taunting, ending low |
| `grok-greet_return-1` | 다시 옴 | 또 왔냐? 좋아, 그 근성. | Back again? Good. I like the grit. | proud · 1 · normal · 4초 이내 | 툭 던지듯 인정<br>Offhand approval |
| `grok-greet_return-2` | 다시 옴 | 왔으면 됐다. 바로 가자. | You showed up. That's enough. Let's go. | serious · 1 · fast · 4초 이내 | 군더더기 없이 짧게<br>No frills, short |
| `grok-greet_return-3` | 다시 옴 | 야, 늦었다. 농담이고, 반갑다. | Hey, you're late. Kidding. Good to see you. | teasing · 1 · normal · 4초 이내 | 시비 걸다 피식 웃기<br>Pick a fight, then crack a smile |
| `grok-count_ready-1` | 카운트 준비 | 덤벼! | Bring it! | excited · 2 · fast · 0.8초 이내 | 짧고 거칠게<br>Short and rough |
| `grok-count_3-1` | 카운트 셋 | 셋! | Three! | excited · 2 · fast · 0.8초 이내 | 힘 있게 끊어<br>Forceful, clipped |
| `grok-count_2-1` | 카운트 둘 | 둘! | Two! | excited · 2 · fast · 0.8초 이내 | 앞보다 더 세게<br>Harder than before |
| `grok-count_1-1` | 카운트 하나 | 하나! | One! | excited · 3 · fast · 0.8초 이내 | 가장 세게<br>The hardest yet |
| `grok-count_go-1` | 카운트 시작 | 간다! | Go! | excited · 3 · fast · 0.8초 이내 | 터뜨리듯 외치기<br>Explosive shout |
| `grok-combo_10-1` | 10콤보 | 십 콤보. 뭐, 시작은 했네. | Ten combo. Well, it's a start. | teasing · 1 · fast · 1.8초 이내 | 대수롭지 않은 척<br>Acting unimpressed |
| `grok-combo_10-2` | 10콤보 | 흥, 이제 좀 깨어났냐? | Huh. Finally awake? | teasing · 1 · normal · 1.8초 이내 | 코웃음 섞어<br>With a scoff |
| `grok-combo_25-1` | 25콤보 | 이십오. 슬슬 볼만하다. | Twenty-five. Now we're talking. | proud · 1 · fast · 1.8초 이내 | 낮게 인정<br>Low approval |
| `grok-combo_25-2` | 25콤보 | 괜찮네. 계속 그렇게 쳐. | Not bad. Keep swinging like that. | proud · 1 · fast · 1.8초 이내 | 무심하게 부추기기<br>Casual push |
| `grok-combo_50-1` | 50콤보 | 오십. …인정. | Fifty. ...Respect. | proud · 2 · normal · 1.8초 이내 | 뜸 들이고 낮게, 쿨하게<br>Pause, then low and cool |
| `grok-combo_50-2` | 50콤보 | 야, 이거 진짜냐? 대단한데. | Hey, for real? Impressive. | excited · 2 · fast · 1.8초 이내 | 놀라서 목소리가 올라감<br>Voice rising in surprise |
| `grok-combo_100-1` | 100콤보 | 백 콤보. 너 최고다. | A hundred. You're the best. | proud · 3 · normal · 1.8초 이내 | 진지하게 낮추어 존중<br>Lowered, real respect |
| `grok-combo_100-2` | 100콤보 | 진짜 세다. 박수 쳐 준다. | Real strong. I'll clap for that. | proud · 2 · normal · 1.8초 이내 | 쿨하게 박수<br>Cool applause |
| `grok-warn_squat-1` | 경고: 스쿼트 | 밑으로! | Get down! | urgent · 3 · fast · 1초 이내 | 거칠고 짧게<br>Rough and short |
| `grok-warn_squat-2` | 경고: 스쿼트 | 엉덩이 내려! | Drop it low! | urgent · 2 · fast · 1초 이내 | 코치가 외치듯<br>Like a coach barking |
| `grok-warn_weave_left-1` | 경고: 위빙 왼쪽 | 숙여! 왼쪽! | Head down, left! | urgent · 3 · fast · 1초 이내 | 두 번 끊어 외치기<br>Two sharp barks |
| `grok-warn_weave_left-2` | 경고: 위빙 왼쪽 | 왼쪽 밑으로! | Roll under, left! | urgent · 2 · fast · 1초 이내 | 빠르게 한 호흡에<br>Fast, one breath |
| `grok-warn_weave_right-1` | 경고: 위빙 오른쪽 | 숙여! 오른쪽! | Head down, right! | urgent · 3 · fast · 1초 이내 | 두 번 끊어 외치기<br>Two sharp barks |
| `grok-warn_weave_right-2` | 경고: 위빙 오른쪽 | 오른쪽 밑으로! | Roll under, right! | urgent · 2 · fast · 1초 이내 | 빠르게 한 호흡에<br>Fast, one breath |
| `grok-warn_step_left-1` | 경고: 스텝 왼쪽 | 피해, 왼쪽! | Dodge left! | urgent · 3 · fast · 1초 이내 | 날카롭게<br>Sharp |
| `grok-warn_step_left-2` | 경고: 스텝 왼쪽 | 몸 빼, 왼쪽! | Move it, left! | urgent · 2 · fast · 1초 이내 | 짧고 거칠게<br>Short and rough |
| `grok-warn_step_right-1` | 경고: 스텝 오른쪽 | 피해, 오른쪽! | Dodge right! | urgent · 3 · fast · 1초 이내 | 날카롭게<br>Sharp |
| `grok-warn_step_right-2` | 경고: 스텝 오른쪽 | 몸 빼, 오른쪽! | Move it, right! | urgent · 2 · fast · 1초 이내 | 짧고 거칠게<br>Short and rough |
| `grok-warn_guard-1` | 경고: 가드 연타 (복싱만) | 막아, 막아! | Block, block! | urgent · 3 · fast · 1초 이내 | 다급하게 두 번<br>Urgent, twice |
| `grok-warn_guard-2` | 경고: 가드 연타 (복싱만) | 가드 올려! | Hands up! | urgent · 2 · fast · 1초 이내 | 힘 있게 지시<br>Strong command |
| `grok-warn_fast-1` | 경고: 빠른 구간 예고 | 몰아친다, 버텨! | Hold on tight! | urgent · 2 · fast · 1초 이내 | 이를 악물 듯<br>Gritted teeth |
| `grok-warn_fast-2` | 경고: 빠른 구간 예고 | 속도 붙는다! | Picking up speed! | urgent · 2 · fast · 1초 이내 | 빠르게 경고<br>Quick warning |
| `grok-warn_fast-3` | 경고: 빠른 구간 예고 (소드만) | 짧게 베어, 온다! | Keep it short, here they come! | urgent · 2 · fast · 1초 이내 | 힘 있게 다급하게<br>Strong and urgent |
| `grok-warn_fast-4` | 경고: 빠른 구간 예고 (소드만) | 왕복 준비! | Both ways, ready! | urgent · 3 · fast · 1초 이내 | 구령처럼 크게<br>Big, like a drill call |
| `grok-finish_s-1` | 완주 S 등급 | …할 말 없다. 인정. | ...No words. Respect. | proud · 3 · normal · 4초 이내 | 뜸 들이고 진지하게 존중<br>Pause, then serious respect |
| `grok-finish_s-2` | 완주 S 등급 | 너, 진짜 세다. 두 번은 말 안 한다. | You're seriously strong. Not saying it twice. | proud · 2 · normal · 4초 이내 | 쑥스러움을 거칠게 덮기<br>Covering embarrassment with gruffness |
| `grok-finish_a-1` | 완주 A 등급 | 잘했다. 근데 위가 하나 더 있지? | Good job. But there's one rank higher, right? | teasing · 1 · normal · 4초 이내 | 칭찬하고 바로 부추기기<br>Praise, then an instant push |
| `grok-finish_a-2` | 완주 A 등급 | 깔끔했어. 다음엔 꼭대기 찍자. | Clean. Next time, hit the top. | proud · 1 · normal · 4초 이내 | 쿨하게 목표 제시<br>Cool target-setting |
| `grok-finish_b-1` | 완주 B 등급 | 나쁘지 않다. 다음엔 더 세게. | Decent. Hit harder next time. | neutral · 1 · normal · 4초 이내 | 담백하게<br>Plain |
| `grok-finish_b-2` | 완주 B 등급 | 안 무너진 건 쳐 준다. | Didn't crumble. I'll give you that. | proud · 1 · normal · 4초 이내 | 무심한 척 인정<br>Approving, acting casual |
| `grok-finish_cd-1` | 완주 C·D 등급 | 오늘은 졌다 치자. 다음에 갚아 줘. | Call today a loss. Pay it back next time. | teasing · 1 · normal · 4초 이내 | 복수전 권하듯 씩 웃으며<br>Grinning, proposing a rematch |
| `grok-finish_cd-2` | 완주 C·D 등급 | 포기 안 했잖아. 그럼 된 거다. | You didn't quit. That's what counts. | gentle · 1 · normal · 4초 이내 | 거칠지만 따뜻하게<br>Rough but warm |

## 2순위 — 플레이 반응과 자주 나오는 안내

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `grok-setup_height-1` | 눈높이 측정 안내 | 똑바로 서. 앞 봐. 눈높이 잰다. 움직이지 말고. | Stand straight. Eyes front. Measuring your eye level. Don't move. | serious · 1 · normal · 4초 이내 | 코치처럼 짧게 끊어 지시<br>Clipped, like a drill coach |
| `grok-setup_done-1` | 측정 끝 | 됐다. 이제 준비 끝. | Done. You're set. | neutral · 1 · normal · 4초 이내 | 짧고 무심하게<br>Short and offhand |
| `grok-song_pick-1` | 곡 고름 | 그걸 골라? 좋아, 배짱 있네. | That one? Alright, gutsy. | proud · 1 · normal · 4초 이내 | 살짝 놀라며 인정<br>Mildly surprised approval |
| `grok-song_pick-2` | 곡 고름 | 오케이. 그 곡으로 털어 보자. | Okay. Let's tear it up. | excited · 1 · fast · 4초 이내 | 손 풀듯 가볍게<br>Loose, cracking knuckles |
| `grok-song_pick-3` | 곡 고름 | 나쁘지 않은 선택. 이제 보여 줘. | Not a bad pick. Now show me. | serious · 1 · normal · 4초 이내 | 낮게 도전하듯<br>Low challenge |
| `grok-perfect_streak-1` | 퍼펙트 연속 | 그래, 그거지! | Yeah, that's it! | excited · 2 · fast · 1.8초 이내 | 주먹 쥐듯 힘차게<br>Fist-pump energy |
| `grok-perfect_streak-2` | 퍼펙트 연속 | 계속 꽂네. 좋아. | Landing them all. Good. | proud · 1 · normal · 1.8초 이내 | 짧고 쿨하게<br>Short and cool |
| `grok-perfect_streak-3` | 퍼펙트 연속 | 정타 연속. 이 맛에 친다. | Clean after clean. That's the stuff. | proud · 2 · fast · 1.8초 이내 | 짜릿하다는 듯<br>Like it gives her a thrill |
| `grok-perfect_streak-4` | 퍼펙트 연속 (소드만) | 각도 딱딱 맞네. 좋아. | Angles dead on. Good. | proud · 1 · normal · 1.8초 이내 | 툭 인정하듯<br>A curt nod |
| `grok-halfway-1` | 곡 절반 | 반환점. 이제 진짜다. | Halfway mark. Now it's real. | serious · 2 · normal · 1.8초 이내 | 낮게 다잡기<br>Low, bracing |
| `grok-halfway-2` | 곡 절반 | 아직 반이다. 벌써 숨차냐? | Just half. Winded already? | teasing · 1 · fast · 1.8초 이내 | 놀리듯 툭<br>Teasing jab |
| `grok-last_spurt-1` | 막판 스퍼트 | 막판이다. 남은 거 다 꺼내. | Last push. Empty the tank. | serious · 3 · fast · 1.8초 이내 | 힘껏 몰아붙이기<br>Driving hard |
| `grok-last_spurt-2` | 막판 스퍼트 | 멈추면 아깝다. 끝까지! | Don't waste it now. All the way! | serious · 2 · fast · 1.8초 이내 | 이를 악물 듯<br>Through gritted teeth |
| `grok-last_spurt-3` | 막판 스퍼트 (복싱만) | 다 왔다. 주먹 내리지 마. | Almost there. Fists up. | serious · 2 · normal · 1.8초 이내 | 낮고 단단하게<br>Low and solid |
| `grok-last_spurt-4` | 막판 스퍼트 (소드만) | 끝 보인다. 검 내리지 마. | End's in sight. Blades up. | serious · 2 · normal · 1.8초 이내 | 낮고 단단하게<br>Low and solid |
| `grok-chorus-1` | 빠른 구간 진입 | 터진다! 치고 나가! | Here it drops! Push through! | excited · 3 · fast · 1.8초 이내 | 크게 외치기<br>A big shout |
| `grok-chorus-2` | 빠른 구간 진입 | 본게임이다. 정신 차려. | Main event. Snap to it. | serious · 2 · normal · 1.8초 이내 | 목소리 깔고<br>Voice dropped low |
| `grok-chorus-3` | 빠른 구간 진입 (소드만) | 몰아친다. 왕복으로 베! | It hits hard. Swing both ways! | excited · 3 · fast · 1.8초 이내 | 터지듯 힘 있게<br>Explosive and strong |
| `grok-praise_section-1` | 어려운 구간 통과 | 고비 넘겼다. 좋아. | Over the hump. Good. | proud · 1 · normal · 1.8초 이내 | 낮게 인정<br>Low approval |
| `grok-praise_section-2` | 어려운 구간 통과 | 그걸 넘겨? 좀 놀랐다. | Cleared that? Huh. Surprised. | proud · 2 · normal · 1.8초 이내 | 진짜 놀란 걸 숨기며<br>Hiding real surprise |
| `grok-praise_section-3` | 어려운 구간 통과 | 흥, 운 아니지? 실력이지? | Heh. That wasn't luck, was it? | teasing · 1 · fast · 1.8초 이내 | 떠보듯 씩 웃으며<br>Testing you, grinning |
| `grok-praise_section-4` | 어려운 구간 통과 (소드만) | 전부 베고 나왔네. 좋아. | Cut your way through. Good. | proud · 1 · normal · 1.8초 이내 | 짧게 인정, 목소리 낮춰<br>Short nod, voice lowered |
| `grok-praise_guard-1` | 가드 전부 막음 (복싱만) | 한 대도 안 맞았네. 좋아. | Not one hit landed. Good. | proud · 1 · normal · 1.8초 이내 | 쿨하게 끄덕이듯<br>A cool nod |
| `grok-praise_guard-2` | 가드 전부 막음 (복싱만) | 단단한 가드. 기본이지. | Solid guard. That's basics. | proud · 1 · normal · 1.8초 이내 | 선배처럼 무심하게<br>Offhand, like a senior |
| `grok-praise_power-1` | 강타 (복싱만) | 그래, 그게 펀치지! | Yeah, now that's a punch! | excited · 3 · fast · 1.8초 이내 | 신나서 크게<br>Loud and thrilled |
| `grok-praise_power-2` | 강타 (복싱만) | 묵직하다. 아프겠네. | Heavy. That would hurt. | proud · 2 · normal · 1.8초 이내 | 낮게 감탄<br>Low admiration |
| `grok-praise_power-3` | 강타 (소드만) | 이야, 그게 베기지! | Now that's a cut! | excited · 3 · fast · 1.8초 이내 | 신나서 크게<br>Big and fired up |
| `grok-praise_power-4` | 강타 (소드만) | 빠르다. 깔끔히 갈랐다. | Fast. Clean split. | proud · 2 · normal · 1.8초 이내 | 쿨하게, 낮게 인정<br>Cool, low approval |
| `grok-praise_power-5` | 강타 (소드만) | 바람 소리 났다. 좋아. | Heard the whoosh. Good. | proud · 1 · normal · 1.8초 이내 | 씩 웃듯 짧게<br>Short, with a smirk |
| `grok-praise_power-6` | 강타 (소드만) | 한 번에 끝냈네. 인정. | Done in one stroke. Respect. | proud · 2 · normal · 1.8초 이내 | 인정은 낮고 짧게<br>Respect, low and brief |
| `grok-miss_streak-1` | 연속 실수 달래기 (복싱만) | 야, 그게 펀치냐? 다시! | Call that a punch? Again! | teasing · 2 · fast · 1.8초 이내 | 장난스럽게 도발<br>Playful jab |
| `grok-miss_streak-2` | 연속 실수 달래기 | 털어 버려. 다음 거 친다. | Shake it off. Next one. | calm · 1 · normal · 1.8초 이내 | 침착하고 든든하게<br>Calm and steady |
| `grok-miss_streak-3` | 연속 실수 달래기 | 눈 크게 떠. 보고 쳐. | Eyes open. See it, hit it. | serious · 1 · fast · 1.8초 이내 | 짧게 다잡기<br>Short refocus |
| `grok-miss_streak-4` | 연속 실수 달래기 (소드만) | 그게 베기냐? 드러난 쪽이다! | That a cut? Open side! | teasing · 2 · fast · 1.8초 이내 | 도발하되 화내지 않고<br>Taunting, never angry |
| `grok-miss_streak-5` | 연속 실수 달래기 (소드만) | 손 헷갈리냐? 색 보고 베. | Mixing up your hands? Check the colour and cut. | serious · 1 · fast · 1.8초 이내 | 짧게 짚어서<br>Short and pointed |
| `grok-miss_streak-6` | 연속 실수 달래기 (소드만) | 힘 빼. 손목으로 짧게. | Ease up. Short, from the wrist. | calm · 1 · normal · 1.8초 이내 | 목소리 낮춰 차분하게<br>Lower voice, calm |
| `grok-idle_check-1` | 움직임 멈춤 | 야, 살아 있냐? 괜찮아? | Hey, still alive? You good? | gentle · 1 · normal · 1.8초 이내 | 장난 섞인 걱정<br>Joking concern |
| `grok-idle_check-2` | 움직임 멈춤 | 쉴 거면 쉬어. 무리 말고. | Need rest? Take it. | gentle · 1 · normal · 1.8초 이내 | 거칠지만 진심으로<br>Rough but sincere |
| `grok-pause-1` | 일시정지 | 멈췄다. 물 마시고 와. 기다린다. | Time out. Go drink some water. I'll wait. | calm · 1 · normal · 4초 이내 | 무심하지만 다정하게<br>Offhand but kind |
| `grok-pause-2` | 일시정지 | 숨 돌려. 급할 거 없다. | Catch your breath. No rush. | calm · 1 · normal · 4초 이내 | 낮고 느긋하게<br>Low and unhurried |
| `grok-resume-1` | 재개 (복싱만) | 다시 붙자. 주먹 올려. | Round two. Fists up. | serious · 2 · normal · 1.8초 이내 | 링에 다시 오르듯<br>Like stepping back into the ring |
| `grok-resume-2` | 재개 | 쉬었으면 됐다. 간다. | Rested? Good. Here we go. | serious · 1 · fast · 1.8초 이내 | 짧게 출발<br>Short start |
| `grok-resume-3` | 재개 (소드만) | 검 들어. 다시 간다. | Blades up. Going again. | serious · 2 · normal · 1.8초 이내 | 짧게 끊어 힘 있게<br>Clipped and strong |
| `grok-new_record-1` | 신기록 | 신기록이다. 어깨 펴도 된다. | That's a new best. Stand tall. | proud · 2 · normal · 4초 이내 | 낮고 뿌듯하게<br>Low and proud |
| `grok-new_record-2` | 신기록 | 기록 깼네. 다음 목표는 더 높게 잡는다. | Record smashed. Next target's even higher. | proud · 2 · normal · 4초 이내 | 쿨하게, 기대 담아<br>Cool, with expectation |
| `grok-full_combo-1` | 풀콤보 | 풀콤보다. 내가 졌다. | Full combo. Fine, you win. | proud · 3 · normal · 4초 이내 | 항복하듯 웃으며<br>Surrendering with a laugh |
| `grok-full_combo-2` | 풀콤보 | 실수 제로. 이건 자랑해라. | Zero mistakes. Go brag about it. | proud · 2 · normal · 4초 이내 | 쿨하게 부추기기<br>Cool encouragement |
| `grok-next_song-1` | 다음 곡 권유 | 한 판 더? 겁나면 말고. | Another round? Unless you're scared. | teasing · 1 · normal · 4초 이내 | 도발하듯 씩<br>Smirking dare |
| `grok-next_song-2` | 다음 곡 권유 | 아직 남았지? 다음 곡 간다. | Still got gas? Next song. | teasing · 1 · fast · 4초 이내 | 몰아붙이듯<br>Pushing you on |
| `grok-next_song-3` | 다음 곡 권유 | 좋아, 다음 상대 골라. | Alright, pick your next opponent. | serious · 1 · normal · 4초 이내 | 시합 고르듯 진지하게<br>Serious, like picking a fight |
| `grok-water_break-1` | 물 마시기 권유 | 수분 보충. 이건 명령이다. | Hydrate. That's an order. | serious · 1 · normal · 4초 이내 | 단호하게, 장난 없이<br>Firm, no joke |
| `grok-water_break-2` | 물 마시기 권유 (복싱만) | 목마르면 주먹도 느려진다. 마시고 와. | Thirst slows your fists. Go drink. | neutral · 1 · normal · 4초 이내 | 툭 던지듯 챙기기<br>Offhand care |
| `grok-water_break-3` | 물 마시기 권유 (소드만) | 물 마셔. 마르면 베기도 느려진다. | Drink. Dry throat, slow cuts. | neutral · 1 · normal · 4초 이내 | 툭 던지듯 조언<br>A blunt tip |
| `grok-goodbye-1` | 종료 인사 | 오늘은 여기까지. 다음엔 더 굴린다. | We're done here. Next time, I push harder. | proud · 1 · normal · 4초 이내 | 씩 웃으며<br>With a grin |
| `grok-goodbye-2` | 종료 인사 | 가라. 푹 자고, 또 와. | Go. Sleep well, then come back. | calm · 1 · normal · 4초 이내 | 무심하지만 다정하게<br>Offhand but kind |
| `grok-goodbye-3` | 종료 인사 | 스트레칭 하고 자. 안 하면 내일 운다. | Stretch before bed, or you'll be crying tomorrow. | teasing · 1 · normal · 4초 이내 | 겁주는 척 장난<br>Fake scare, joking |
| `grok-goodbye-4` | 종료 인사 (소드만) | 검 내려. 오늘 베기는 인정해 준다. | Lower the blades. I'll give you today's cuts. | proud · 1 · normal · 4초 이내 | 쿨하게, 인정은 낮게<br>Cool, approval kept low |
| `grok-sword_direction-1` | 소드: 방향 틀림 반복 (소드만) | 거꾸로 베냐? 드러난 쪽부터! | Cutting backwards? Open side first! | teasing · 2 · fast · 1.8초 이내 | 어이없다는 듯 도발<br>Taunting disbelief |
| `grok-sword_direction-2` | 소드: 방향 틀림 반복 (소드만) | 팅 소리 나지? 뾰족한 쪽으로 베. | Hear the clang? Cut to the point. | serious · 1 · fast · 1.8초 이내 | 짧게, 단호하게<br>Short and firm |

## 3순위 — 나머지

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `grok-greet_morning-1` | 아침 인사 | 이른 시간에? 독하네. 마음에 든다. | This early? Tough. I like it. | proud · 1 · normal · 4초 이내 | 감탄을 숨기며 낮게<br>Low, hiding admiration |
| `grok-greet_day-1` | 낮 인사 (복싱만) | 대낮이다. 졸지 말고 주먹 들어. | Broad daylight. No dozing, fists up. | teasing · 1 · normal · 4초 이내 | 깨우듯 툭툭<br>Nudging you awake |
| `grok-greet_day-2` | 낮 인사 (소드만) | 한낮이다. 졸지 말고 검 들어. | Midday. No dozing, blades up. | teasing · 1 · normal · 4초 이내 | 툭 던지듯<br>Tossed off |
| `grok-greet_day-3` | 낮 인사 (소드만) | 점심 먹었냐? 몇 번 베면 잠 깬다. | Ate lunch? A few cuts'll wake you up. | teasing · 1 · normal · 4초 이내 | 무심하게 도발<br>Offhand jab |
| `grok-greet_evening-1` | 저녁 인사 | 하루 끝? 아직 안 끝났다. 한 판 남았지. | Day's over? Not yet. One more round. | teasing · 1 · normal · 4초 이내 | 도전장 내밀듯<br>Throwing down a challenge |
| `grok-greet_evening-2` | 저녁 인사 (소드만) | 저녁이다. 오늘 쌓인 거 다 베고 가. | Evening. Cut down everything that piled up. | serious · 1 · normal · 4초 이내 | 낮고 힘 있게<br>Low and strong |
| `grok-greet_evening-3` | 저녁 인사 (소드만) | 퇴근했냐? 검 들어. 한 판 하자. | Off work? Blades up. One round. | teasing · 1 · fast · 4초 이내 | 빠르게 툭툭<br>Quick, clipped |
| `grok-greet_night-1` | 밤 인사 | 이 시간에 온 건 인정. 대신 소리는 줄이고. | Showing up this late? Respect. Just keep it down. | proud · 1 · normal · 4초 이내 | 낮게, 쿨하게<br>Low and cool |
| `grok-greet_streak-1` | 연속 출석 | 연속이네. 근성 있는 사람 좋아한다. | On a streak. I like people with grit. | proud · 1 · normal · 4초 이내 | 무심한 척 인정<br>Approving, acting casual |
| `grok-greet_streak-2` | 연속 출석 | 매일 오네? 이제 좀 무섭다. | Every day, huh? Now you're kinda scaring me. | teasing · 1 · normal · 4초 이내 | 질린 척 장난<br>Fake spooked, joking |
| `grok-greet_longtime-1` | 오랜만에 옴 | 어디 숨어 있었냐? 몸부터 다시 깨우자. | Where've you been hiding? Let's wake that body up. | teasing · 1 · normal · 4초 이내 | 시비조로 반가움 숨기기<br>Gruff, hiding gladness |
| `grok-greet_longtime-2` | 오랜만에 옴 | 오랜만이다. 감 떨어졌어도 괜찮아. 다시 올리면 돼. | Long time. Lost your edge? That's fine. We'll sharpen it. | gentle · 1 · normal · 4초 이내 | 거칠지만 든든하게<br>Rough but supportive |
| `grok-lobby_idle-1` | 곡 고르며 망설임 | 야, 곡 고르다 해 지겠다. | Hey, the sun'll set before you pick. | teasing · 1 · normal · 4초 이내 | 지루한 척 놀리기<br>Fake-bored teasing |
| `grok-lobby_idle-2` | 곡 고르며 망설임 | 고민 길다. 제일 센 걸로 가. | Overthinking. Just take the toughest one. | teasing · 1 · normal · 4초 이내 | 부추기듯 씩 웃으며<br>Egging you on with a grin |
| `grok-lobby_idle-3` | 곡 고르며 망설임 | 뭘 고르든 어차피 내가 굴린다. | Pick anything. I'm gonna work you either way. | teasing · 2 · normal · 4초 이내 | 장난스러운 협박<br>Playful threat |
| `grok-diff_easy-1` | 난이도 쉬움 | 쉬움? 흥. 다음엔 한 칸 올려. | Easy? Heh. Next time, bump it up. | teasing · 1 · normal · 4초 이내 | 코웃음 치듯<br>A scoff |
| `grok-diff_normal-1` | 난이도 보통 | 보통. 딱 땀 날 만큼이다. | Normal. Just enough to sweat. | neutral · 1 · normal · 4초 이내 | 담백하게<br>Plain |
| `grok-diff_hard-1` | 난이도 어려움 | 어려움? 그래야 재밌지. 각오해. | Hard? Now it's fun. Brace yourself. | excited · 2 · normal · 4초 이내 | 신나서 이를 드러내듯<br>Grinning with excitement |
| `grok-loading_tip-1` | 로딩 한마디 (복싱만) | 주먹 쥘 때 손목은 곧게. 꺾이면 다친다. | Keep your wrist straight when you punch. Bent wrists get hurt. | serious · 1 · normal · 4초 이내 | 진지하게 경고<br>Serious warning |
| `grok-loading_tip-2` | 로딩 한마디 (복싱만) | 숨 참으면 금방 퍼진다. 쉭쉭, 뱉으면서 쳐. | Hold your breath, you gas out. Exhale as you hit. Tss, tss. | serious · 1 · normal · 4초 이내 | 쉭쉭을 실제 호흡처럼<br>Make the "tss" like real breaths |
| `grok-loading_tip-3` | 로딩 한마디 | 물 마셔. 이건 도발 아니고 진짜 조언이다. | Drink water. That's not a taunt, it's real advice. | neutral · 1 · normal · 4초 이내 | 장난기 빼고 진지하게<br>No joking, straight |
| `grok-loading_tip-4` | 로딩 한마디 | 다리 굳히지 마. 무릎 살짝 풀고 리듬 타. | Don't lock your legs. Soft knees, ride the rhythm. | neutral · 1 · normal · 4초 이내 | 툭툭 알려 주듯<br>Casual pointers |
| `grok-loading_tip-5` | 로딩 한마디 | 아프면 멈춰. 참는 건 근성이 아니다. | If it hurts, stop. Pushing through pain isn't grit. | serious · 1 · normal · 4초 이내 | 단호하게, 진심으로<br>Firm and sincere |
| `grok-loading_tip-6` | 로딩 한마디 (소드만) | 드러난 쪽에서 베. 원뿔 쪽에서 들어가면 튕긴다. | Cut from the open side. Come in from the cone and it bounces. | serious · 1 · normal · 4초 이내 | 짧게 끊어 단호하게<br>Clipped and firm |
| `grok-loading_tip-7` | 로딩 한마디 (소드만) | 손 색 봐라. 맞는 손으로 안 베면 안 들어간다. | Watch the hand colour. Wrong hand, no cut. | serious · 1 · normal · 4초 이내 | 툭 던지듯 단정하게<br>Blunt and certain |
| `grok-loading_tip-8` | 로딩 한마디 (소드만) | 한 방향만 되풀이하지 마. 왕복으로 베야 리듬이 산다. | Quit repeating one direction. Back and forth keeps the rhythm. | neutral · 1 · normal · 4초 이내 | 무심하게 조언<br>Casual advice |
| `grok-loading_tip-9` | 로딩 한마디 (소드만) | 팔 다 쓸 필요 없다. 손목이랑 팔뚝만 짧게. | No need for the whole arm. Just a short wrist and forearm. | neutral · 1 · normal · 4초 이내 | 쿨하게 툭<br>Cool and blunt |
| `grok-loading_tip-10` | 로딩 한마디 (소드만) | 손잡이 꽉 쥐지 마. 팔꿈치 잠그면 다친다. | Easy on the grip. Lock your elbow and you'll get hurt. | serious · 1 · normal · 4초 이내 | 진지하게, 걱정은 숨기고<br>Serious, hiding the concern |
| `grok-loading_tip-11` | 로딩 한마디 (소드만) | 주변 비워. 팔에 검 길이까지 더해서다. | Clear your space. Arm plus blade length. | serious · 1 · normal · 4초 이내 | 명령하듯 짧게<br>Short, like an order |
| `grok-next_random-1` | 무작위 곡 | 못 고르겠냐? 내가 하나 던져 준다. | Can't choose? I'll throw you something. | teasing · 1 · normal · 4초 이내 | 툭 던지듯<br>Tossed off |
| `grok-session_result-1` | 오늘 결과 보기 | 오늘 전적이다. 똑바로 봐. | Today's fight record. Look at it straight. | serious · 1 · normal · 4초 이내 | 낮게 들이밀듯<br>Low, holding it up to you |
| `grok-session_result-2` | 오늘 결과 보기 | 어때, 꽤 괜찮잖아? | Well? Pretty decent, huh? | proud · 1 · normal · 4초 이내 | 은근히 뿌듯하게<br>Quietly proud |
| `grok-milestone-1` | 마일스톤 달성 | 또 하나 깼다. 다음 거. | Another one down. Next. | proud · 2 · normal · 4초 이내 | 짧고 힘차게<br>Short and strong |
| `grok-milestone-2` | 마일스톤 달성 | 쌓이는 거 보이냐? 그게 네 힘이다. | See it stacking up? That's your strength. | proud · 1 · normal · 4초 이내 | 낮고 진지하게<br>Low and serious |
| `grok-milestone-3` | 마일스톤 달성 | 안 빠지고 오네. 이런 건 인정해 줘야지. | You keep showing up. Gotta respect that. | proud · 1 · normal · 4초 이내 | 쿨하게 끄덕이며<br>A cool nod |
| `grok-milestone_big-1` | 등급 승급 | 한 단계 올라왔네. 이제 진짜 상대해 준다. | Moved up a rank. Now I'll take you seriously. | proud · 2 · normal · 4초 이내 | 도전자를 맞듯 낮게<br>Low, welcoming a real challenger |
| `grok-signature-1` | 고유 개그 | 도발하는 거 아니다. 응원을 거칠게 하는 거다. | I'm not taunting you. I just cheer rough. | neutral · 1 · normal · 4초 이내 | 진지하게 해명하듯<br>Seriously explaining herself |
| `grok-signature-2` | 고유 개그 | 나 이기려면 백 년은… 아니, 너라면 한 달이면 되겠다. | Beat me? You'd need a hundred years... nah, you'd need a month. | teasing · 2 · normal · 4초 이내 | 허세 부리다 말 바꾸기<br>Bragging, then changing her mind |
| `grok-signature-3` | 고유 개그 | 땀 좀 났냐? 그게 살아 있다는 증거다. | Sweating yet? That's proof you're alive. | proud · 1 · normal · 4초 이내 | 낮고 멋있게<br>Low and cool |
| `grok-mode_sword-1` | 듀얼 소드로 바꿈 (소드만) | 검으로 바꿨냐? 좋아, 베는 맛 보여 줘. | Switched to blades? Good. Show me how you cut. | teasing · 1 · normal · 4초 이내 | 도발하듯, 끝은 기대하며<br>Taunting, expectant at the end |
