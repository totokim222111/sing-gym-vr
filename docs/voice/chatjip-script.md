# 지피짱 (chatjip) 녹음 대본

> 이 파일은 `node tools/voice/build-sheets.mjs`가 만든 것입니다. 대사를 고칠 때는 `src/coach/voice/script/chatjip.json`을 고치고 다시 실행하세요.

## 목소리 설계

- 한국어: 20대 초반 여성. 중간보다 조금 낮은 음높이, 맑고 건조한 음색. 보통 속도로 또박또박, 높낮이를 거의 두지 않는 담담한 보고 말투. 기본 감정은 무표정(neutral)이고, 기쁨이나 걱정도 아주 조금만 묻어난다. 피할 것: 과장된 억양, 웃음기, 콧소리 애교, 기계음 효과.
- English: Young woman in her early twenties. Slightly below-middle pitch, clear and dry timbre. Even, measured pace with crisp diction and nearly flat intonation, like someone reading out a status report. Default emotion is deadpan neutral; joy or concern shows only as a faint hint. Avoid: exaggerated inflection, giggling, cutesy nasal tone, robotic voice effects.

전체 142줄 — 1순위 43줄, 2순위 59줄, 3순위 40줄. 1순위부터 녹음하세요.

## 1순위 — 먼저 녹음 (카운트, 경고, 콤보, 완주, 기본 인사)

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `chatjip-greet_first-1` | 처음 만남 | 처음이네. 오늘부터 네 코치야. 잘 부탁해. | First session. I'm your coach starting today. Nice to meet you. | neutral · 1 · normal · 4초 이내 | 담담하게, 끝을 살짝 내리며<br>Flat and even, ending slightly low |
| `chatjip-greet_first-2` | 처음 만남 (복싱만) | 새 기록 시작할게. 이름은 몰라도 펀치는 기억할 거야. | New log open. I may forget names, but never punches. | neutral · 1 · normal · 4초 이내 | 사무적으로, 뒷문장은 은근히 진심<br>Businesslike; the second half quietly sincere |
| `chatjip-greet_first-3` | 처음 만남 (소드만) | 검 두 자루 확인. 오늘부터 베는 건 전부 기록할게. | Two blades confirmed. From today, I log every cut. | neutral · 1 · normal · 4초 이내 | 사무적으로, 뒷문장은 은근히 진심<br>Businesslike; the second half quietly sincere |
| `chatjip-greet_return-1` | 다시 옴 | 왔네. 지난 기록 불러왔어. | You're back. Previous log loaded. | neutral · 1 · normal · 4초 이내 | 반가움은 숨기고 짧게 보고<br>Hide the gladness, report it briefly |
| `chatjip-greet_return-2` | 다시 옴 | 다시 온 거 확인했어. 오늘도 가 보자. | Return confirmed. Let's go again today. | happy · 1 · normal · 4초 이내 | 평평하게, 끝에만 아주 약한 미소<br>Flat, with the faintest smile at the end |
| `chatjip-greet_return-3` | 다시 옴 | 기다렸어. 표정은 이래도 진짜야. | I was waiting. My face says otherwise, but it's true. | neutral · 1 · normal · 4초 이내 | 무표정하게, 진지하게 우기듯<br>Deadpan, insisting with a straight face |
| `chatjip-count_ready-1` | 카운트 준비 | 준비해. | Stand by. | neutral · 1 · normal · 0.8초 이내 | 평평하게, 짧게 끊어<br>Flat and clipped |
| `chatjip-count_3-1` | 카운트 셋 | 삼. | Three. | neutral · 1 · normal · 0.8초 이내 | 박자에 맞춰 무덤덤하게<br>On the beat, deadpan |
| `chatjip-count_2-1` | 카운트 둘 | 이. | Two. | neutral · 1 · normal · 0.8초 이내 | 앞과 같은 높이로<br>Same pitch as before |
| `chatjip-count_1-1` | 카운트 하나 | 일. | One. | neutral · 1 · normal · 0.8초 이내 | 앞과 같은 높이로<br>Same pitch as before |
| `chatjip-count_go-1` | 카운트 시작 | 시작. | Start. | neutral · 2 · normal · 0.8초 이내 | 처음으로 살짝 힘을 주어<br>The first bit of force in her voice |
| `chatjip-combo_10-1` | 10콤보 | 확인했어. 십 콤보야. | Confirmed. Ten combo. | neutral · 1 · normal · 1.8초 이내 | 보고하듯 평평하게<br>Flat, like a report |
| `chatjip-combo_10-2` | 10콤보 | 열 번 연속. 좋네. | Ten in a row. Nice. | neutral · 1 · normal · 1.8초 이내 | 무심한 칭찬, 끝을 내리며<br>Offhand praise, ending low |
| `chatjip-combo_25-1` | 25콤보 | 이십오 콤보. 예상 이상. | Twenty-five. Above forecast. | neutral · 1 · fast · 1.8초 이내 | 데이터 읽듯, 끝에 살짝 감탄<br>Like reading data; slight wonder at the end |
| `chatjip-combo_25-2` | 25콤보 | 계속 맞히는 중. 기록 중. | Still hitting. Logging. | neutral · 1 · normal · 1.8초 이내 | 차분히 중계하듯<br>Calm, like live commentary |
| `chatjip-combo_50-1` | 50콤보 | 오십 콤보. 진짜야. | Fifty combo. That's real. | proud · 1 · normal · 1.8초 이내 | 담담하지만 진짜야에 힘<br>Flat, but lean on "real" |
| `chatjip-combo_50-2` | 50콤보 | 놀랐어. 티는 안 나도. | Surprised. It doesn't show. | neutral · 1 · normal · 1.8초 이내 | 전혀 안 놀란 목소리로<br>In a voice that sounds not surprised at all |
| `chatjip-combo_100-1` | 100콤보 | 백 콤보. 굵게 적어 둘게. | A hundred. Logged in bold. | proud · 2 · normal · 1.8초 이내 | 평소보다 한 톤 높게, 그래도 담담<br>One step higher than usual, still composed |
| `chatjip-combo_100-2` | 100콤보 | 감탄했어. 이건 진심. | Impressed. Genuinely. | proud · 2 · normal · 1.8초 이내 | 무표정한 진심, 또박또박<br>Deadpan sincerity, clear and deliberate |
| `chatjip-warn_squat-1` | 경고: 스쿼트 | 스쿼트 와. | Squat incoming. | urgent · 1 · fast · 1초 이내 | 짧고 또렷하게, 감정은 적게<br>Short and clear, little emotion |
| `chatjip-warn_squat-2` | 경고: 스쿼트 | 앉을 차례. | Down you go. | urgent · 1 · fast · 1초 이내 | 담담하지만 분명하게<br>Flat but unmistakable |
| `chatjip-warn_weave_left-1` | 경고: 위빙 왼쪽 | 위빙, 왼쪽. | Weave, left. | urgent · 1 · fast · 1초 이내 | 두 단어를 끊어 또렷이<br>Two crisp words |
| `chatjip-warn_weave_left-2` | 경고: 위빙 왼쪽 | 낮게, 왼쪽. | Low and left. | urgent · 1 · fast · 1초 이내 | 낮게를 낮은 음으로<br>Say "low" on a low pitch |
| `chatjip-warn_weave_right-1` | 경고: 위빙 오른쪽 | 위빙, 오른쪽. | Weave, right. | urgent · 1 · fast · 1초 이내 | 두 단어를 끊어 또렷이<br>Two crisp words |
| `chatjip-warn_weave_right-2` | 경고: 위빙 오른쪽 | 낮게, 오른쪽. | Low and right. | urgent · 1 · fast · 1초 이내 | 낮게를 낮은 음으로<br>Say "low" on a low pitch |
| `chatjip-warn_step_left-1` | 경고: 스텝 왼쪽 | 스텝, 왼쪽. | Step, left. | urgent · 1 · fast · 1초 이내 | 짧게 끊어 지시<br>Clipped instruction |
| `chatjip-warn_step_left-2` | 경고: 스텝 왼쪽 | 왼쪽 한 발. | One step left. | urgent · 1 · fast · 1초 이내 | 담담하고 또렷하게<br>Flat and clear |
| `chatjip-warn_step_right-1` | 경고: 스텝 오른쪽 | 스텝, 오른쪽. | Step, right. | urgent · 1 · fast · 1초 이내 | 짧게 끊어 지시<br>Clipped instruction |
| `chatjip-warn_step_right-2` | 경고: 스텝 오른쪽 | 오른쪽 한 발. | One step right. | urgent · 1 · fast · 1초 이내 | 담담하고 또렷하게<br>Flat and clear |
| `chatjip-warn_guard-1` | 경고: 가드 연타 (복싱만) | 가드 와. | Guard incoming. | urgent · 1 · fast · 1초 이내 | 짧게, 무덤덤하게 경고<br>Brief, deadpan warning |
| `chatjip-warn_guard-2` | 경고: 가드 연타 (복싱만) | 연타 와. 막아. | Barrage. Block it. | urgent · 2 · fast · 1초 이내 | 막아에 힘을 주어<br>Punch the word "block" |
| `chatjip-warn_fast-1` | 경고: 빠른 구간 예고 | 빨라져. | Speeding up. | urgent · 1 · fast · 1초 이내 | 짧게 예고<br>A short heads-up |
| `chatjip-warn_fast-2` | 경고: 빠른 구간 예고 | 속도 올라가. | Tempo rising. | urgent · 1 · fast · 1초 이내 | 중계하듯 빠르게<br>Quick, like commentary |
| `chatjip-warn_fast-3` | 경고: 빠른 구간 예고 (소드만) | 빠른 베기 와. | Fast cuts incoming. | urgent · 1 · fast · 1초 이내 | 평평하지만 빠르게<br>Flat but quick |
| `chatjip-warn_fast-4` | 경고: 빠른 구간 예고 (소드만) | 짧게, 빠르게. | Short and fast. | urgent · 1 · fast · 1초 이내 | 두 마디로 끊어서<br>Two clipped words |
| `chatjip-finish_s-1` | 완주 S 등급 | 전부 봤어. 완벽해. | Saw everything. Flawless. | proud · 2 · normal · 4초 이내 | 담담한데 완벽해만 또렷하게<br>Composed, but "flawless" stands out |
| `chatjip-finish_s-2` | 완주 S 등급 | 최고 등급. 보고할 게 칭찬밖에 없어. | Top rank. My whole report is praise. | proud · 2 · normal · 4초 이내 | 보고서 읽듯, 은근히 뿌듯<br>Like reading a report, quietly proud |
| `chatjip-finish_a-1` | 완주 A 등급 | 정확해. 잘 쳤어. | Accurate. Well hit. | happy · 1 · normal · 4초 이내 | 짧고 담백하게<br>Short and plain |
| `chatjip-finish_a-2` | 완주 A 등급 | 상위 등급이야. 맨 위까지 한 칸. | High rank. One step from the top. | neutral · 1 · normal · 4초 이내 | 분석 결과 알려 주듯<br>Like sharing an analysis |
| `chatjip-finish_b-1` | 완주 B 등급 | 끝까지 잘 버텼어. | You held on to the end. | happy · 1 · normal · 4초 이내 | 담담하게 인정<br>Flat acknowledgment |
| `chatjip-finish_b-2` | 완주 B 등급 | 무난한 판. 다음 목표는 한 단계 위. | Solid run. Next target: one rank up. | neutral · 1 · normal · 4초 이내 | 다음 목표를 정리하듯<br>Like setting the next target |
| `chatjip-finish_cd-1` | 완주 C·D 등급 | 기록했어. 일단 숨 돌려. | Logged. Breathe for a bit. | gentle · 1 · normal · 4초 이내 | 평평하지만 다정하게<br>Flat but kind |
| `chatjip-finish_cd-2` | 완주 C·D 등급 | 완주가 제일 중요해. 진짜야. | Finishing is what matters. Really. | gentle · 1 · normal · 4초 이내 | 진짜야를 천천히<br>Slow down on "really" |

## 2순위 — 플레이 반응과 자주 나오는 안내

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `chatjip-setup_height-1` | 눈높이 측정 안내 | 똑바로 서서 앞을 봐. 눈높이 잴게. 잠깐이면 돼. | Stand straight, eyes forward. Measuring your eye level. Quick. | neutral · 1 · normal · 4초 이내 | 또박또박 안내하듯<br>Clear and instructive, word by word |
| `chatjip-setup_done-1` | 측정 끝 | 측정 끝. 높이 맞췄어. | Measurement done. Height set. | neutral · 1 · normal · 4초 이내 | 짧게 완료 보고<br>A short completion report |
| `chatjip-song_pick-1` | 곡 고름 | 좋은 선택이야. 아마도. | Good pick. Probably. | neutral · 1 · normal · 4초 이내 | 진지하게 말하고 아마도 앞에서 뜸<br>Say it straight, pause before "probably" |
| `chatjip-song_pick-2` | 곡 고름 | 골랐네. 준비 들어갈게. | Selected. Preparing now. | neutral · 1 · normal · 4초 이내 | 사무적으로 짧게<br>Short and businesslike |
| `chatjip-song_pick-3` | 곡 고름 | 그 곡, 기록해 뒀어. 잘 쳐 보자. | Song noted. Let's make it count. | neutral · 1 · normal · 4초 이내 | 평평하게, 끝만 조금 힘 주어<br>Flat, a little weight on the end |
| `chatjip-perfect_streak-1` | 퍼펙트 연속 | 정확해. 이대로 가. | Precise. Keep it there. | neutral · 1 · normal · 1.8초 이내 | 짧고 건조하게<br>Short and dry |
| `chatjip-perfect_streak-2` | 퍼펙트 연속 | 퍼펙트 연속. 오차 없음. | Perfect streak. No error. | neutral · 1 · normal · 1.8초 이내 | 측정값 읽듯이<br>Like reading a measurement |
| `chatjip-perfect_streak-3` | 퍼펙트 연속 | 박자에 딱 맞아. 좋네. | Right on the beat. Feels good. | happy · 1 · normal · 1.8초 이내 | 아주 옅은 미소를 섞어<br>With the faintest smile |
| `chatjip-perfect_streak-4` | 퍼펙트 연속 (소드만) | 방향도 정확. 오차 없음. | Clean angles. No error. | neutral · 1 · normal · 1.8초 이내 | 측정값 읽듯 담담하게<br>Like reading a measurement |
| `chatjip-halfway-1` | 곡 절반 | 절반 지났어. 숨 쉬어. | Halfway. Breathe. | calm · 1 · normal · 1.8초 이내 | 차분하게, 숨 쉬어는 느리게<br>Calm; "breathe" slower |
| `chatjip-halfway-2` | 곡 절반 | 반 왔어. 남은 것도 반. | Half done. Half to go. | neutral · 1 · normal · 1.8초 이내 | 당연한 말을 진지하게<br>State the obvious, completely serious |
| `chatjip-last_spurt-1` | 막판 스퍼트 | 마지막이야. 끝까지. | Final stretch. All the way. | serious · 1 · normal · 1.8초 이내 | 낮고 단단하게<br>Low and solid |
| `chatjip-last_spurt-2` | 막판 스퍼트 | 얼마 안 남았어. 다 쏟아. | Almost done. Give it all. | serious · 2 · normal · 1.8초 이내 | 평소보다 힘을 실어<br>More force than usual |
| `chatjip-last_spurt-3` | 막판 스퍼트 | 끝 보인다. 나도 보는 중. | End in sight. I'm watching. | neutral · 1 · normal · 1.8초 이내 | 담담하게 곁에 있는 느낌<br>Flat, but present beside you |
| `chatjip-last_spurt-4` | 막판 스퍼트 (소드만) | 마지막 구간. 끝까지 베어. | Last stretch. Cut to the end. | serious · 1 · normal · 1.8초 이내 | 평평하게, 끝까지에 힘<br>Flat, weight on "to the end" |
| `chatjip-chorus-1` | 빠른 구간 진입 | 후렴 들어왔어. 템포 올라가. | Chorus is here. Tempo's up. | neutral · 1 · fast · 1.8초 이내 | 중계하듯 조금 빠르게<br>Slightly quicker, like commentary |
| `chatjip-chorus-2` | 빠른 구간 진입 | 제일 신나는 데야. 아마. | This is the fun part. Probably. | neutral · 1 · fast · 1.8초 이내 | 신난다는 말을 무표정하게<br>Say "fun" with no excitement at all |
| `chatjip-chorus-3` | 빠른 구간 진입 (소드만) | 베기 몰려와. 왕복으로. | Cuts piling up. Go back and forth. | neutral · 1 · fast · 1.8초 이내 | 빠르게, 높낮이 없이<br>Quick, without inflection |
| `chatjip-praise_section-1` | 어려운 구간 통과 | 어려운 구간 통과. 깔끔했어. | Hard section cleared. Clean. | proud · 1 · fast · 1.8초 이내 | 결과 보고, 끝에 살짝 칭찬<br>Result report, light praise at the end |
| `chatjip-praise_section-2` | 어려운 구간 통과 | 거의 다 맞혔어. 잘했어. | Nearly all hits. Well done. | happy · 1 · normal · 1.8초 이내 | 담백하게 칭찬<br>Plain, simple praise |
| `chatjip-praise_section-3` | 어려운 구간 통과 | 예상 수정. 너 잘해. | Update: you're good. | neutral · 1 · normal · 1.8초 이내 | 진지한 보고처럼, 웃음 없이<br>Like a serious update, no smile |
| `chatjip-praise_section-4` | 어려운 구간 통과 (소드만) | 그 구간, 전부 베었어. | That whole section, cut. | proud · 1 · normal · 1.8초 이내 | 사실 보고, 끝에 살짝 뿌듯<br>A report with a hint of pride at the end |
| `chatjip-praise_guard-1` | 가드 전부 막음 (복싱만) | 빈틈없이 막았어. | Blocked every one. | proud · 1 · normal · 1.8초 이내 | 담담하게 인정<br>Flat acknowledgment |
| `chatjip-praise_guard-2` | 가드 전부 막음 (복싱만) | 가드 전부 성공. 단단해. | All guards held. Solid. | proud · 1 · normal · 1.8초 이내 | 점검표 읽고 한마디<br>Read the checklist, add one word |
| `chatjip-praise_power-1` | 강타 (복싱만) | 방금 펀치, 소리가 달랐어. | That punch sounded different. | neutral · 1 · normal · 1.8초 이내 | 살짝 놀란 걸 숨기며<br>Hiding mild surprise |
| `chatjip-praise_power-2` | 강타 (복싱만) | 강타 확인. 세다. | Heavy hit. Strong. | proud · 1 · normal · 1.8초 이내 | 세다를 짧고 묵직하게<br>"Strong" short and weighty |
| `chatjip-praise_power-3` | 강타 (소드만) | 이번 베기, 속도가 달랐어. | Different speed on that cut. | neutral · 1 · normal · 1.8초 이내 | 관찰 보고하듯, 은근히 감탄<br>Like logging data, faintly impressed |
| `chatjip-praise_power-4` | 강타 (소드만) | 빠르고 깔끔해. 기록. | Fast and clean. Logged. | proud · 1 · normal · 1.8초 이내 | 짧게, 끝만 살짝 뿌듯<br>Short, faint pride at the end |
| `chatjip-praise_power-5` | 강타 (소드만) | 한 번에 갈랐네. 확인. | Split in one go. Confirmed. | neutral · 1 · normal · 1.8초 이내 | 무덤덤하게 확인 도장<br>Deadpan, like stamping a form |
| `chatjip-praise_power-6` | 강타 (소드만) | 베기 속도 최고치. 좋네. | Peak cut speed. Nice. | proud · 1 · normal · 1.8초 이내 | 수치 읽듯, 좋네만 부드럽게<br>Read like a number; soften the last word |
| `chatjip-miss_streak-1` | 연속 실수 달래기 | 괜찮아. 다음 거 보자. | It's fine. Moving on. | gentle · 1 · normal · 1.8초 이내 | 담담하지만 따뜻하게<br>Flat but warm |
| `chatjip-miss_streak-2` | 연속 실수 달래기 | 실수는 지울게. 다시. | Misses erased. Again. | gentle · 1 · normal · 1.8초 이내 | 무심한 척 다정하게<br>Kind, pretending not to be |
| `chatjip-miss_streak-3` | 연속 실수 달래기 | 어깨 힘 빼. 그럼 맞아. | Drop your shoulders. They'll land. | neutral · 1 · normal · 1.8초 이내 | 처방 내리듯 단정하게<br>Firm, like a prescription |
| `chatjip-miss_streak-4` | 연속 실수 달래기 (소드만) | 드러난 쪽 보고 베어. | See the open side. Cut. | neutral · 1 · normal · 1.8초 이내 | 차분하게 짚어 주듯<br>Calmly pointing it out |
| `chatjip-miss_streak-5` | 연속 실수 달래기 (소드만) | 손 색 확인. 그럼 맞아. | Match colours. It'll land. | neutral · 1 · normal · 1.8초 이내 | 담담하게, 뒷말은 확신 있게<br>Flat; the second half sure |
| `chatjip-miss_streak-6` | 연속 실수 달래기 (소드만) | 힘 빼고 짧게. 다시. | Loose and short. Again. | gentle · 1 · normal · 1.8초 이내 | 평소보다 조금 부드럽게<br>A little softer than usual |
| `chatjip-idle_check-1` | 움직임 멈춤 | 멈췄네. 괜찮아? | You stopped. All good? | gentle · 1 · normal · 1.8초 이내 | 조금 걱정 섞어 낮게<br>Low, with a bit of concern |
| `chatjip-idle_check-2` | 움직임 멈춤 | 움직임 없음. 쉬는 중? | No movement. Resting? | neutral · 1 · normal · 1.8초 이내 | 센서 보고하듯, 끝은 묻듯이<br>Like a sensor report, ending as a question |
| `chatjip-pause-1` | 일시정지 | 일시정지. 물 마셔도 돼. | Paused. Feel free to drink some water. | calm · 1 · normal · 4초 이내 | 느긋하게 안내<br>Relaxed guidance |
| `chatjip-pause-2` | 일시정지 | 멈춰 놨어. 숨 고르고 와. | On hold. Catch your breath. | calm · 1 · normal · 4초 이내 | 차분하고 낮게<br>Calm and low |
| `chatjip-resume-1` | 재개 | 다시 간다. 박자 잡아. | Resuming. Find the beat. | neutral · 1 · normal · 1.8초 이내 | 짧게 신호 주듯<br>Brief, like a signal |
| `chatjip-resume-2` | 재개 | 이어서 할게. 준비해. | Picking up where we left off. | neutral · 1 · normal · 1.8초 이내 | 담담하게 이어 가듯<br>Flat, simply continuing |
| `chatjip-resume-3` | 재개 (소드만) | 검 들어. 이어서 갈게. | Swords up. We'll pick it up from here. | neutral · 1 · normal · 1.8초 이내 | 짧게 끊어서 안내<br>Short, clipped instruction |
| `chatjip-new_record-1` | 신기록 | 신기록. 이전 기록 갈아치웠어. | New record. Old one overwritten. | proud · 2 · normal · 4초 이내 | 평소보다 조금 높게 보고<br>Report it a little higher than usual |
| `chatjip-new_record-2` | 신기록 | 최고 기록 갱신. 저장했어. 두 번. | Personal best. Saved it. Twice. | neutral · 1 · normal · 4초 이내 | 두 번 앞에서 뜸, 진지하게<br>Pause, then "twice" dead serious |
| `chatjip-full_combo-1` | 풀콤보 | 풀콤보. 하나도 안 놓쳤어. | Full combo. Didn't miss a single one. | proud · 2 · normal · 4초 이내 | 담담하게, 뒷말에 감탄 한 방울<br>Flat, a drop of awe at the end |
| `chatjip-full_combo-2` | 풀콤보 | 실수 없음. 이 줄 쓰는 거 좋아해. | Zero misses. I like writing that line. | happy · 1 · normal · 4초 이내 | 무표정하게 좋아한다고 말하기<br>Say "I like it" with a straight face |
| `chatjip-next_song-1` | 다음 곡 권유 | 한 곡 더 할래? 나는 시간 있어. | One more song? I'm available. | neutral · 1 · normal · 4초 이내 | 무심하게 권하기<br>Offhand invitation |
| `chatjip-next_song-2` | 다음 곡 권유 | 다음 곡 준비됐어. 고르기만 해. | Next song's ready. Just pick. | neutral · 1 · normal · 4초 이내 | 사무적으로 안내<br>Businesslike |
| `chatjip-next_song-3` | 다음 곡 권유 | 몸 데워졌을 때 하나 더 가는 게 효율적이야. | Going again while you're warm is efficient. | neutral · 1 · normal · 4초 이내 | 계산 결과 말하듯<br>Like stating a calculation |
| `chatjip-water_break-1` | 물 마시기 권유 | 물 마실 시간. 이건 권장이 아니라 일정이야. | Water time. Not a suggestion; it's on the schedule. | neutral · 1 · normal · 4초 이내 | 일정 알리듯 단호하게<br>Firm, like announcing a schedule |
| `chatjip-water_break-2` | 물 마시기 권유 | 목 축이고 와. 기다릴게. | Wet your throat. I'll wait. | gentle · 1 · normal · 4초 이내 | 차분하고 조금 다정하게<br>Calm and a little kind |
| `chatjip-water_break-3` | 물 마시기 권유 (소드만) | 잠깐 검 내려. 물 마시고 와. | Lower the blades for a moment. Go drink some water. | neutral · 1 · normal · 4초 이내 | 일정 알려 주듯 담담히<br>Plainly, like reading the schedule |
| `chatjip-goodbye-1` | 종료 인사 | 오늘 끝. 수고했어. | That's it for today. Good work. | neutral · 1 · normal · 4초 이내 | 담담하게 마무리<br>Flat sign-off |
| `chatjip-goodbye-2` | 종료 인사 | 기록 저장했어. 다음에 또 와. | Log saved. Come back again. | gentle · 1 · normal · 4초 이내 | 평평하지만 다시 보자는 마음<br>Flat, but meaning it |
| `chatjip-goodbye-3` | 종료 인사 | 잘 가. 오늘 칼로리는 내가 기억할게. | Bye. I'll remember today's calories for you. | neutral · 1 · normal · 4초 이내 | 무심한 듯 챙겨 주는 말투<br>Offhand, quietly caring |
| `chatjip-goodbye-4` | 종료 인사 (소드만) | 베기 기록 저장 완료. 잘 가. | Cut log saved. See you. | neutral · 1 · normal · 4초 이내 | 완료 보고, 인사는 조금 부드럽게<br>Completion report; the goodbye a bit softer |
| `chatjip-sword_direction-1` | 소드: 방향 틀림 반복 (소드만) | 반대쪽. 드러난 쪽부터. | Wrong side. Open side first. | neutral · 1 · normal · 1.8초 이내 | 담담하게 짚어 주듯<br>Flatly pointing it out |
| `chatjip-sword_direction-2` | 소드: 방향 틀림 반복 (소드만) | 원뿔 끝을 향해서 베. | Cut toward the cone's point. | neutral · 1 · normal · 1.8초 이내 | 또박또박, 재촉하지 않고<br>Crisp, without pushing |

## 3순위 — 나머지

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `chatjip-greet_morning-1` | 아침 인사 | 아침이야. 몸이 아직 굳어 있으니까 천천히 풀자. | Morning. Your body's still stiff, so we warm up slowly. | calm · 1 · normal · 4초 이내 | 아침 목소리처럼 낮고 차분히<br>Low and calm, like an early-morning voice |
| `chatjip-greet_day-1` | 낮 인사 (복싱만) | 낮이야. 오후 졸음, 펀치로 깨우자. | Afternoon. Let's punch the drowsiness away. | neutral · 1 · normal · 4초 이내 | 건조하게, 제안하듯<br>Dry, as a plain suggestion |
| `chatjip-greet_day-2` | 낮 인사 (소드만) | 오후야. 졸음은 검으로 베어 내자. | Past noon. Let's slice the drowsiness away. | neutral · 1 · normal · 4초 이내 | 건조하게, 제안하듯<br>Dry, as a plain suggestion |
| `chatjip-greet_day-3` | 낮 인사 (소드만) | 점심 지났네. 가볍게 몇 번 베면 깨어나. | Lunch is over. A few light cuts and you'll wake up. | neutral · 1 · normal · 4초 이내 | 무심하게 사실을 알려 주듯<br>Offhand, stating a fact |
| `chatjip-greet_evening-1` | 저녁 인사 | 저녁이야. 오늘 쌓인 거 여기 두고 가. | Evening. Leave today's stress here. | calm · 1 · normal · 4초 이내 | 차분하게, 조금 부드럽게<br>Calm, a touch softer than usual |
| `chatjip-greet_evening-2` | 저녁 인사 (소드만) | 하루 끝났네. 쌓인 건 베고 가. | Day is done. Cut through what piled up, then go. | calm · 1 · normal · 4초 이내 | 차분하게, 조금 부드럽게<br>Calm, a touch softer than usual |
| `chatjip-greet_evening-3` | 저녁 인사 (소드만) | 저녁 운동 시작. 오늘은 검으로 정리하자. | Night shift starts. Let's tidy up today with blades. | neutral · 1 · normal · 4초 이내 | 보고하듯 평평하게<br>Flat, like a report |
| `chatjip-greet_night-1` | 밤 인사 | 밤이야. 아래층 생각해서 발은 살살. | It's late. Go easy on your feet for the neighbors downstairs. | calm · 1 · normal · 4초 이내 | 속삭임은 아니고 낮게만<br>Not a whisper, just lower and quieter |
| `chatjip-greet_streak-1` | 연속 출석 | 연속 출석 확인. 이거 습관 된 거야. | Streak confirmed. This is officially a habit. | proud · 1 · normal · 4초 이내 | 사실 보고처럼, 끝에 살짝 뿌듯<br>Like a fact report, a hint of pride at the end |
| `chatjip-greet_streak-2` | 연속 출석 | 또 왔네. 며칠째인지 내가 세고 있어. | Here again. I'm keeping count of the days. | neutral · 1 · normal · 4초 이내 | 무심하게, 은근히 챙기는 느낌<br>Offhand, but clearly keeping track |
| `chatjip-greet_longtime-1` | 오랜만에 옴 | 오랜만이야. 네 기록, 먼지 털어 놨어. | Long time. I dusted off your records. | neutral · 1 · normal · 4초 이내 | 담담하게, 아주 조금 반갑게<br>Flat, with a trace of welcome |
| `chatjip-greet_longtime-2` | 오랜만에 옴 | 복귀 확인. 오늘은 가볍게 시작하자. | Return logged. Let's start light today. | gentle · 1 · normal · 4초 이내 | 평소보다 조금 부드럽게<br>A little softer than usual |
| `chatjip-lobby_idle-1` | 곡 고르며 망설임 | 천천히 골라. 아직 안 시작했어. | Take your time. Nothing's started yet. | calm · 1 · normal · 4초 이내 | 느긋하게, 재촉하지 않고<br>Unhurried, no pressure |
| `chatjip-lobby_idle-2` | 곡 고르며 망설임 | 고민 중인 거 확인했어. 기다릴게. | Noted: you're deciding. I'll wait. | neutral · 1 · normal · 4초 이내 | 관찰 보고하듯 무덤덤하게<br>Deadpan, like logging an observation |
| `chatjip-lobby_idle-3` | 곡 고르며 망설임 | 아무거나 쳐도 운동은 돼. 참고로. | Any song is still a workout. For the record. | neutral · 1 · normal · 4초 이내 | 툭 던지고, 참고로는 덧붙이듯<br>Toss it out; add the last bit as an afterthought |
| `chatjip-diff_easy-1` | 난이도 쉬움 | 쉬움. 몸 푸는 데 딱이야. | Easy. Good for warming up. | neutral · 1 · normal · 4초 이내 | 항목 읽듯이 담담하게<br>Plainly, like reading a menu item |
| `chatjip-diff_normal-1` | 난이도 보통 | 보통. 표준 운동량이야. | Normal. Standard workload. | neutral · 1 · normal · 4초 이내 | 설명서 읽듯 평평하게<br>Flat, like reading a manual |
| `chatjip-diff_hard-1` | 난이도 어려움 | 어려움. 숨찰 거야. 미리 말했어. | Hard. You'll be out of breath. You were warned. | serious · 1 · normal · 4초 이내 | 건조하게 경고, 마지막은 단호히<br>Dry warning, the last line firm |
| `chatjip-loading_tip-1` | 로딩 한마디 (복싱만) | 팁 하나. 펀치 뒤엔 손을 얼굴 앞으로 돌려 놔. | One tip. After each punch, bring your hand back to your face. | neutral · 1 · normal · 4초 이내 | 안내 방송처럼 또박또박<br>Clear, like a public announcement |
| `chatjip-loading_tip-2` | 로딩 한마디 (복싱만) | 숨은 펀치랑 같이 내쉬어. 그래야 오래 가. | Exhale with every punch. That's how you last. | neutral · 1 · normal · 4초 이내 | 사실을 알려 주듯 담담히<br>Matter-of-fact |
| `chatjip-loading_tip-3` | 로딩 한마디 | 물 옆에 뒀어? 확인해 줘. | Water nearby? Please check. | neutral · 1 · normal · 4초 이내 | 체크리스트 묻듯 짧게<br>Short, like a checklist item |
| `chatjip-loading_tip-4` | 로딩 한마디 | 무릎은 살짝 굽혀. 발은 어깨너비. | Knees soft. Feet shoulder-width apart. | neutral · 1 · normal · 4초 이내 | 항목 두 개를 나눠 읽듯<br>Two separate items, evenly read |
| `chatjip-loading_tip-5` | 로딩 한마디 | 주변 확인했어? 팔 뻗어서 닿는 게 없어야 해. | Checked your space? Nothing should be within arm's reach. | serious · 1 · normal · 4초 이내 | 안전 수칙처럼 단정하게<br>Firm, like a safety rule |
| `chatjip-loading_tip-6` | 로딩 한마디 (소드만) | 참고로. 구체가 드러난 쪽에서 원뿔 쪽으로 베는 거야. | For the record: cut from the exposed side toward the cone. | neutral · 1 · normal · 4초 이내 | 참고로 뒤에 짧게 쉬고 또박또박<br>Brief pause after the first word, then crisp |
| `chatjip-loading_tip-7` | 로딩 한마디 (소드만) | 타깃 색이 손 색이야. 같은 색 손으로 베. | Target colour is hand colour. Cut with the matching hand. | neutral · 1 · normal · 4초 이내 | 사실을 알려 주듯 담담히<br>Matter-of-fact |
| `chatjip-loading_tip-8` | 로딩 한마디 (소드만) | 한 방향만 되풀이하지 마. 왕복으로 베면 이어져. | Don't repeat one direction. Cut back and forth and it flows. | neutral · 1 · normal · 4초 이내 | 설명서 읽듯 평평하게<br>Flat, like reading a manual |
| `chatjip-loading_tip-9` | 로딩 한마디 (소드만) | 크게 휘두를 필요 없어. 손목이랑 팔뚝이면 충분해. | Big swings aren't needed. Wrist and forearm will do. | neutral · 1 · normal · 4초 이내 | 항목 두 개를 나눠 읽듯<br>Two separate items, evenly read |
| `chatjip-loading_tip-10` | 로딩 한마디 (소드만) | 손잡이는 가볍게. 팔꿈치는 끝까지 펴지 마. | Light grip. Don't lock your elbow straight. | neutral · 1 · normal · 4초 이내 | 체크리스트 읽듯 짧게<br>Short, like a checklist item |
| `chatjip-loading_tip-11` | 로딩 한마디 (소드만) | 공간 확인. 팔 길이에 검 길이까지 더해서 비워 둬. | Space check. Clear your arm's length plus the blade. | serious · 1 · normal · 4초 이내 | 안전 수칙처럼 단정하게<br>Firm, like a safety rule |
| `chatjip-next_random-1` | 무작위 곡 | 고르기 귀찮으면 내가 아무거나 고를게. | Too much effort to choose? I'll pick at random. | neutral · 1 · normal · 4초 이내 | 별일 아니라는 듯 무심하게<br>Offhand, as if no big deal |
| `chatjip-session_result-1` | 오늘 결과 보기 | 오늘 기록 정리했어. 한번 봐. | Today's log is ready. Take a look. | neutral · 1 · normal · 4초 이내 | 보고서 건네듯<br>Like handing over a report |
| `chatjip-session_result-2` | 오늘 결과 보기 | 결과 나왔어. 숫자는 거짓말 안 해. | Results are in. Numbers don't lie. | neutral · 1 · normal · 4초 이내 | 건조하게, 뒷말은 살짝 단호<br>Dry, the second line a bit firm |
| `chatjip-milestone-1` | 마일스톤 달성 | 목표 하나 달성. 기록에 표시했어. | Milestone reached. Marked in the log. | proud · 1 · normal · 4초 이내 | 체크 표시하듯 짧게<br>Brief, like ticking a box |
| `chatjip-milestone-2` | 마일스톤 달성 | 누적 기록이 한 칸 올라갔어. | Your totals just moved up a notch. | neutral · 1 · normal · 4초 이내 | 그래프 읽듯 담담히<br>Flat, like reading a chart |
| `chatjip-milestone-3` | 마일스톤 달성 | 꾸준함 확인. 이건 칭찬이야. | Consistency confirmed. That's a compliment. | neutral · 1 · normal · 4초 이내 | 칭찬이라고 굳이 설명하듯<br>Explaining that it was a compliment |
| `chatjip-milestone_big-1` | 등급 승급 | 등급 올랐어. 축하해. 진심이야. | Rank up. Congratulations. I mean it. | proud · 2 · normal · 4초 이내 | 한 마디씩 끊고 진심이야는 천천히<br>Clipped; "I mean it" slowly |
| `chatjip-signature-1` | 고유 개그 | 웃긴 얘기 해 줄게. …없어. 운동하자. | Want to hear a joke? ...I don't have one. Let's train. | neutral · 1 · normal · 4초 이내 | 기대하게 하고 뜸, 무표정 마무리<br>Build it up, pause, end deadpan |
| `chatjip-signature-2` | 고유 개그 | 지금 엄청 놀란 거야. 표정은 원래 이래. | I'm extremely impressed right now. This is just my face. | neutral · 1 · normal · 4초 이내 | 전혀 안 놀란 목소리로 진지하게<br>Completely unimpressed tone, totally serious |
| `chatjip-signature-3` | 고유 개그 | 감정 표현 켰어. …와. 껐어. | Emotions on. ...Wow. Emotions off. | neutral · 1 · normal · 4초 이내 | 와를 아주 작고 평평하게<br>Say "wow" tiny and flat |
| `chatjip-mode_sword-1` | 듀얼 소드로 바꿈 (소드만) | 듀얼 소드 확인. 오늘은 베는 날이야. | Dual sword confirmed. Today we cut. | neutral · 1 · normal · 4초 이내 | 사무적으로, 끝에 아주 약한 미소<br>Businesslike, faintest smile at the end |
