# 클로드짱 (claude) 녹음 대본

> 이 파일은 `node tools/voice/build-sheets.mjs`가 만든 것입니다. 대사를 고칠 때는 `src/coach/voice/script/claude.json`을 고치고 다시 실행하세요.

## 목소리 설계

- 한국어: 20대 중후반 여성. 중간 음높이, 차분하고 단정한 음색. 또박또박한 보통 속도로 말하고 문장 끝을 분명하게 맺는다. 기본 감정은 차분함(calm)과 진지함(serious). 칭찬도 품위 있게 절제한다. 졸음 대사에서만 느리고 나른하게 풀어진다. 피할 것: 차가운 기계 말투, 지나친 상냥함, 연극조 웃음.
- English: Woman in her mid-to-late twenties. Middle pitch, composed and tidy timbre. Clear, even pace; she finishes every sentence firmly. Default emotions are calm and serious, and even her praise is dignified and restrained. Only in the sleepy lines does she slow down and drift. Avoid: cold robotic delivery, saccharine friendliness, theatrical laughter.

전체 142줄 — 1순위 43줄, 2순위 59줄, 3순위 40줄. 1순위부터 녹음하세요.

## 1순위 — 먼저 녹음 (카운트, 경고, 콤보, 완주, 기본 인사)

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `claude-greet_first-1` | 처음 만남 | 처음 뵙겠습니다. 자세와 박자는 제가 맡겠습니다. | Pleased to meet you. I'll be handling your form and timing. | calm · 1 · normal · 4초 이내 | 정중하게, 가볍게 목례하듯<br>Polite, like a slight bow |
| `claude-greet_first-2` | 처음 만남 | 환영합니다. 무리 없이, 정확하게. 제 방식입니다. | Welcome. Precise, never reckless. That is my approach. | serious · 1 · normal · 4초 이내 | 단정하고 믿음직하게<br>Neat and reassuring |
| `claude-greet_first-3` | 처음 만남 (소드만) | 검을 드셨군요. 각도와 박자는 제가 봐 드리죠. | Swords in hand, I see. I'll watch your angles and timing. | calm · 1 · normal · 4초 이내 | 단정하게, 믿음직하게<br>Composed and reassuring |
| `claude-greet_return-1` | 다시 옴 | 다시 오셨군요. 좋습니다, 시작하죠. | You're back. Good. Let's begin. | calm · 1 · normal · 4초 이내 | 차분하게, 작은 미소<br>Calm, a small smile |
| `claude-greet_return-2` | 다시 옴 | 준비는 되어 있습니다. 오늘도 정확하게 갑시다. | Everything's ready. Precision again today. | calm · 1 · normal · 4초 이내 | 단정하게, 은근한 반가움<br>Tidy, with quiet warmth |
| `claude-greet_return-3` | 다시 옴 | 반갑습니다. 지난번보다 하나만 더 잘해 봅시다. | A pleasure to see you. Let's do one thing better than last time. | serious · 1 · normal · 4초 이내 | 목표 제시하듯 또렷하게<br>Clear, setting a goal |
| `claude-count_ready-1` | 카운트 준비 | 준비하세요. | Get set. | serious · 1 · fast · 0.8초 이내 | 낮고 또렷하게<br>Low and clear |
| `claude-count_3-1` | 카운트 셋 | 셋. | Three. | serious · 1 · normal · 0.8초 이내 | 정확한 박자로 단정하게<br>Exactly on the beat, tidy |
| `claude-count_2-1` | 카운트 둘 | 둘. | Two. | serious · 1 · normal · 0.8초 이내 | 앞과 같은 세기로<br>Same weight as before |
| `claude-count_1-1` | 카운트 하나 | 하나. | One. | serious · 1 · normal · 0.8초 이내 | 앞과 같은 세기로<br>Same weight as before |
| `claude-count_go-1` | 카운트 시작 | 시작하죠. | Begin. | serious · 2 · fast · 0.8초 이내 | 단호하게 출발 신호<br>A firm start signal |
| `claude-combo_10-1` | 10콤보 | 십 콤보. 순조롭습니다. | Ten combo. Smooth so far. | calm · 1 · normal · 1.8초 이내 | 차분히 인정<br>Calm approval |
| `claude-combo_10-2` | 10콤보 | 정확합니다. 유지하세요. | Precise. Hold that rhythm. | calm · 1 · fast · 1.8초 이내 | 짧게 확인하듯<br>Short confirmation |
| `claude-combo_25-1` | 25콤보 | 이십오 콤보. 좋은 흐름. | Twenty-five combo. Good flow. | happy · 1 · fast · 1.8초 이내 | 조금 밝아진 목소리<br>A slightly brighter voice |
| `claude-combo_25-2` | 25콤보 | 훌륭합니다. 어깨만 내리죠. | Excellent. Shoulders down, though. | serious · 1 · fast · 1.8초 이내 | 칭찬하고 바로 교정<br>Praise, then an instant correction |
| `claude-combo_50-1` | 50콤보 | 오십 콤보. 칭찬합니다. | Fifty combo. Well done. | proud · 2 · normal · 1.8초 이내 | 품위 있게, 진심으로<br>Dignified and sincere |
| `claude-combo_50-2` | 50콤보 | 흠잡을 데가 없습니다. | I can't find a single flaw. | proud · 2 · normal · 1.8초 이내 | 살짝 감탄을 섞어<br>With a hint of admiration |
| `claude-combo_100-1` | 100콤보 | 백 콤보. 존경합니다. | Hundred combo. Bravo. | proud · 3 · normal · 1.8초 이내 | 정중하게 고개 숙이듯<br>Formal, like bowing |
| `claude-combo_100-2` | 100콤보 | 놀랍습니다. 잠이 다 깼어요. | Amazing. I'm wide awake. | excited · 2 · fast · 1.8초 이내 | 드물게 들뜬 목소리<br>Unusually excited |
| `claude-warn_squat-1` | 경고: 스쿼트 | 앉으세요. | Squat, please. | urgent · 2 · fast · 1초 이내 | 정중하지만 날카롭게<br>Polite but sharp |
| `claude-warn_squat-2` | 경고: 스쿼트 | 무릎 굽히세요. | Bend your knees. | urgent · 2 · fast · 1초 이내 | 짧고 단호하게<br>Short and firm |
| `claude-warn_weave_left-1` | 경고: 위빙 왼쪽 | 숙이며 좌측. | Lower, then left. | urgent · 2 · fast · 1초 이내 | 또박또박 빠르게<br>Fast and precise |
| `claude-warn_weave_left-2` | 경고: 위빙 왼쪽 | 좌측, 숙이세요. | Weave left, please. | urgent · 2 · fast · 1초 이내 | 방향을 먼저 또렷이<br>Direction first, crisp |
| `claude-warn_weave_right-1` | 경고: 위빙 오른쪽 | 숙이며 우측. | Lower, then right. | urgent · 2 · fast · 1초 이내 | 또박또박 빠르게<br>Fast and precise |
| `claude-warn_weave_right-2` | 경고: 위빙 오른쪽 | 우측, 숙이세요. | Weave right, please. | urgent · 2 · fast · 1초 이내 | 방향을 먼저 또렷이<br>Direction first, crisp |
| `claude-warn_step_left-1` | 경고: 스텝 왼쪽 | 좌측으로 이동. | Move left. | urgent · 2 · fast · 1초 이내 | 지시하듯 단정하게<br>Tidy command |
| `claude-warn_step_left-2` | 경고: 스텝 왼쪽 | 한 걸음 좌측. | One pace left. | urgent · 2 · fast · 1초 이내 | 짧고 정확하게<br>Short and exact |
| `claude-warn_step_right-1` | 경고: 스텝 오른쪽 | 우측으로 이동. | Move right. | urgent · 2 · fast · 1초 이내 | 지시하듯 단정하게<br>Tidy command |
| `claude-warn_step_right-2` | 경고: 스텝 오른쪽 | 한 걸음 우측. | One pace right. | urgent · 2 · fast · 1초 이내 | 짧고 정확하게<br>Short and exact |
| `claude-warn_guard-1` | 경고: 가드 연타 (복싱만) | 방어 자세. | Defensive stance. | urgent · 2 · fast · 1초 이내 | 낮고 단호하게<br>Low and firm |
| `claude-warn_guard-2` | 경고: 가드 연타 (복싱만) | 가드 올리세요. | Raise your guard. | urgent · 2 · fast · 1초 이내 | 빠르고 분명하게<br>Fast and clear |
| `claude-warn_fast-1` | 경고: 빠른 구간 예고 | 곧 빨라집니다. | Tempo increasing. | urgent · 1 · fast · 1초 이내 | 침착하게 예고<br>Composed heads-up |
| `claude-warn_fast-2` | 경고: 빠른 구간 예고 | 속도 주의. | Mind the speed. | urgent · 2 · fast · 1초 이내 | 짧게 경고<br>Brief warning |
| `claude-warn_fast-3` | 경고: 빠른 구간 예고 (소드만) | 짧게 베세요. | Short cuts, please. | urgent · 2 · fast · 1초 이내 | 빠르지만 또렷하게<br>Quick but distinct |
| `claude-warn_fast-4` | 경고: 빠른 구간 예고 (소드만) | 빠른 베기 주의. | Fast cuts ahead. | urgent · 2 · fast · 1초 이내 | 경고하듯 단호하게<br>Firm, a warning |
| `claude-finish_s-1` | 완주 S 등급 | 최고 등급입니다. 교본으로 쓰고 싶을 정도예요. | Highest rank. Good enough for a textbook. | proud · 2 · normal · 4초 이내 | 감탄을 품위 있게<br>Dignified admiration |
| `claude-finish_s-2` | 완주 S 등급 | 완벽했습니다. 오늘은 제가 배웠습니다. | Flawless. Today, I learned from you. | proud · 2 · normal · 4초 이내 | 진심으로, 살짝 겸손하게<br>Sincere, a little humble |
| `claude-finish_a-1` | 완주 A 등급 | 훌륭합니다. 한두 군데만 다듬으면 최고 등급입니다. | Excellent. Polish one or two spots and it's top rank. | happy · 1 · normal · 4초 이내 | 칭찬과 조언을 균형 있게<br>Balanced praise and advice |
| `claude-finish_a-2` | 완주 A 등급 | 좋은 판이었습니다. 자세가 안정적이었어요. | A fine run. Your form was steady. | happy · 1 · normal · 4초 이내 | 흐뭇하게 평가<br>Pleased assessment |
| `claude-finish_b-1` | 완주 B 등급 | 수고하셨습니다. 기본기가 잡혀 가고 있습니다. | Well done. Your fundamentals are taking shape. | calm · 1 · normal · 4초 이내 | 차분하게 격려<br>Calm encouragement |
| `claude-finish_b-2` | 완주 B 등급 | 다음 과제는 박자입니다. 조금 더 맞춰 보죠. | Next task: timing. Let's lock in a bit more. | calm · 1 · normal · 4초 이내 | 다음 과제를 정리하듯<br>Like setting the next task |
| `claude-finish_cd-1` | 완주 C·D 등급 | 끝까지 하셨습니다. 그것부터가 실력입니다. | You finished. That itself is a skill. | gentle · 1 · normal · 4초 이내 | 단정하지만 따뜻하게<br>Tidy but warm |
| `claude-finish_cd-2` | 완주 C·D 등급 | 오늘은 몸이 덜 풀렸던 겁니다. 다음엔 쉬움부터 하죠. | Your body just wasn't warmed up. Let's start on easy next time. | gentle · 1 · normal · 4초 이내 | 탓하지 않고 차분히<br>Calm, no blame |

## 2순위 — 플레이 반응과 자주 나오는 안내

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `claude-setup_height-1` | 눈높이 측정 안내 | 정면을 보고 바르게 서 주세요. 눈높이를 재겠습니다. | Please stand tall and face forward. I'll measure your eye level. | calm · 1 · normal · 4초 이내 | 또박또박 정확하게 안내<br>Precise, clear guidance |
| `claude-setup_done-1` | 측정 끝 | 측정 완료입니다. 이제 준비됐습니다. | Measurement complete. You're all set. | calm · 1 · normal · 4초 이내 | 짧고 단정하게<br>Short and tidy |
| `claude-song_pick-1` | 곡 고름 | 적절한 선택입니다. 템포가 운동에 알맞습니다. | A sound choice. The tempo suits a workout. | calm · 1 · normal · 4초 이내 | 평가하듯 단정하게<br>Tidy, like an assessment |
| `claude-song_pick-2` | 곡 고름 | 알겠습니다. 그 곡으로 준비하죠. | Understood. Preparing that song. | calm · 1 · normal · 4초 이내 | 짧게 수락<br>Brief acceptance |
| `claude-song_pick-3` | 곡 고름 | 박자가 분명한 곡이군요. 연습하기 좋습니다. | Clear beat on this one. Good for practice. | calm · 1 · normal · 4초 이내 | 근거를 들어 칭찬<br>Praise with a reason |
| `claude-perfect_streak-1` | 퍼펙트 연속 | 완벽합니다. 그대로. | Perfect. Exactly like that. | calm · 1 · fast · 1.8초 이내 | 담백하고 정확하게<br>Plain and exact |
| `claude-perfect_streak-2` | 퍼펙트 연속 | 박자, 방향, 힘, 모두 정확. | Timing and power, all correct. | proud · 1 · fast · 1.8초 이내 | 점검하듯 또박또박<br>Ticking off a checklist |
| `claude-perfect_streak-3` | 퍼펙트 연속 | 고칠 게 없어요. 곤란하네요. | Nothing to fix. How awkward. | happy · 1 · fast · 1.8초 이내 | 진지한 척 농담<br>Joking with a straight face |
| `claude-perfect_streak-4` | 퍼펙트 연속 (소드만) | 각도가 교과서적입니다. | Textbook angles. | proud · 1 · fast · 1.8초 이내 | 담백하게 인정<br>Plain approval |
| `claude-halfway-1` | 곡 절반 | 절반입니다. 호흡 정리. | Halfway. Reset your breath. | calm · 1 · fast · 1.8초 이내 | 차분하게 안내<br>Calm guidance |
| `claude-halfway-2` | 곡 절반 | 중간 점검. 무릎, 어깨. | Midpoint check. Knees, shoulders. | serious · 1 · normal · 1.8초 이내 | 단정하게 지시<br>Tidy instruction |
| `claude-last_spurt-1` | 막판 스퍼트 | 막바지입니다. 정확히. | Final stretch. Stay precise. | serious · 2 · normal · 1.8초 이내 | 낮고 단호하게<br>Low and firm |
| `claude-last_spurt-2` | 막판 스퍼트 | 조금만 더. 무릎 쓰세요. | Almost there. Use your knees. | serious · 2 · normal · 1.8초 이내 | 힘주어 지시<br>Forceful instruction |
| `claude-last_spurt-3` | 막판 스퍼트 | 힘들어도 자세는 지키세요. | Tired or not, keep your form. | serious · 2 · normal · 1.8초 이내 | 엄하지만 따뜻하게<br>Strict but caring |
| `claude-last_spurt-4` | 막판 스퍼트 (소드만) | 끝까지 각도를 지키세요. | Hold your angles to the end. | serious · 2 · normal · 1.8초 이내 | 단호하게, 끝까지에 힘<br>Firm, weight on "to the end" |
| `claude-chorus-1` | 빠른 구간 진입 (복싱만) | 빠른 구간. 짧게 치세요. | Fast section. Keep your punches short. | serious · 1 · fast · 1.8초 이내 | 빠르고 정확하게<br>Quick and exact |
| `claude-chorus-2` | 빠른 구간 진입 | 여기서부터 집중입니다. | Focus from here on. | serious · 2 · normal · 1.8초 이내 | 목소리를 조여 단호히<br>Tighten up, firm |
| `claude-chorus-3` | 빠른 구간 진입 (소드만) | 속도 구간. 짧게 베세요. | Speed section. Keep cuts short. | serious · 1 · fast · 1.8초 이내 | 빠르게, 지시는 분명히<br>Quick, clear instruction |
| `claude-praise_section-1` | 어려운 구간 통과 | 깔끔하게 넘기셨군요. | You cleared that cleanly. | proud · 1 · normal · 1.8초 이내 | 만족스럽게<br>Satisfied |
| `claude-praise_section-2` | 어려운 구간 통과 | 방금 구간, 모범 답안. | That section was textbook. | proud · 2 · normal · 1.8초 이내 | 칭찬을 또렷이<br>Clear, deliberate praise |
| `claude-praise_section-3` | 어려운 구간 통과 | 연습한 보람이 보입니다. | Your practice is paying off. | happy · 1 · fast · 1.8초 이내 | 흐뭇하게<br>Pleased |
| `claude-praise_section-4` | 어려운 구간 통과 (소드만) | 방향 전환이 매끄러웠습니다. | Smooth changes of direction. | proud · 1 · fast · 1.8초 이내 | 절제된 칭찬, 또렷하게<br>Restrained praise, distinct |
| `claude-praise_guard-1` | 가드 전부 막음 (복싱만) | 가드, 완벽했습니다. | Guard: flawless. | proud · 1 · normal · 1.8초 이내 | 평가하듯 단정하게<br>Tidy verdict |
| `claude-praise_guard-2` | 가드 전부 막음 (복싱만) | 전부 막으셨군요. 좋아요. | Every hit blocked. Good. | proud · 1 · fast · 1.8초 이내 | 차분하게 인정<br>Calm approval |
| `claude-praise_power-1` | 강타 (복싱만) | 허리가 실렸네요. 좋은 펀치. | Hips behind it. Good punch. | proud · 1 · fast · 1.8초 이내 | 정확한 분석 후 칭찬<br>Precise analysis, then praise |
| `claude-praise_power-2` | 강타 | 강합니다. 기억하세요. | Strong. Remember that. | serious · 1 · normal · 1.8초 이내 | 진지하게 새기듯<br>Serious, imprinting the lesson |
| `claude-praise_power-3` | 강타 (소드만) | 손목이 살았네요. 좋은 베기. | Wrist did the work. Good cut. | proud · 1 · fast · 1.8초 이내 | 정확히 짚어 칭찬하듯<br>Pinpointed praise |
| `claude-praise_power-4` | 강타 (소드만) | 빠르고 깨끗합니다. 그 속도. | Fast and clean. That speed. | serious · 1 · fast · 1.8초 이내 | 단정하게, 그 속도에 힘<br>Tidy, weight on "that speed" |
| `claude-praise_power-5` | 강타 (소드만) | 궤적이 정확합니다. | A precise arc. | proud · 1 · normal · 1.8초 이내 | 품위 있게 인정<br>Dignified approval |
| `claude-praise_power-6` | 강타 (소드만) | 군더더기 없는 베기네요. | Not a wasted motion. | proud · 1 · normal · 1.8초 이내 | 감탄을 절제하며<br>Admiration held in check |
| `claude-miss_streak-1` | 연속 실수 달래기 | 괜찮습니다. 다음 것만. | That's fine. Just the next one. | calm · 1 · normal · 1.8초 이내 | 침착하게 다잡기<br>Steadying, composed |
| `claude-miss_streak-2` | 연속 실수 달래기 | 급하셨어요. 박자 들으세요. | Rushed. Listen to the beat. | serious · 1 · fast · 1.8초 이내 | 원인을 짚고 차분히<br>Name the cause, calmly |
| `claude-miss_streak-3` | 연속 실수 달래기 | 팔이 늦습니다. 미리 준비. | Arms are late. Prepare sooner. | serious · 1 · fast · 1.8초 이내 | 정확한 지적, 엄하지 않게<br>Exact, not harsh |
| `claude-miss_streak-4` | 연속 실수 달래기 (소드만) | 드러난 쪽을 먼저 보세요. | Look for the open side first. | serious · 1 · fast · 1.8초 이내 | 정확하게, 탓하지 않고<br>Precise, without blame |
| `claude-miss_streak-5` | 연속 실수 달래기 (소드만) | 색부터 확인하세요. | Check the colour first. | serious · 1 · fast · 1.8초 이내 | 또박또박 짚어서<br>Pointing it out clearly |
| `claude-miss_streak-6` | 연속 실수 달래기 (소드만) | 힘을 빼세요. 손목만. | Ease off. Just the wrist. | calm · 1 · fast · 1.8초 이내 | 차분하게 교정하듯<br>Calm correction |
| `claude-idle_check-1` | 움직임 멈춤 | 괜찮으십니까? | Are you all right? | gentle · 1 · normal · 1.8초 이내 | 걱정스럽게 낮추어<br>Lowered, concerned |
| `claude-idle_check-2` | 움직임 멈춤 | 혹시 저처럼 조신 건 아니죠? | Not dozing like me, I hope? | sleepy · 1 · normal · 1.8초 이내 | 나른한 농담조<br>Drowsy joking tone |
| `claude-pause-1` | 일시정지 | 잠시 멈췄습니다. 호흡과 수분을 챙기세요. | We're on hold. Mind your breathing and hydration. | calm · 1 · normal · 4초 이내 | 차분하게 안내<br>Calm guidance |
| `claude-pause-2` | 일시정지 | 좋은 판단입니다. 충분히 쉬고 오세요. | Good call. Rest as long as you need. | calm · 1 · normal · 4초 이내 | 인정하며 부드럽게<br>Approving and soft |
| `claude-resume-1` | 재개 | 재개합니다. 자세부터. | Resuming. Form first. | serious · 1 · normal · 1.8초 이내 | 단정하게 신호<br>Tidy signal |
| `claude-resume-2` | 재개 | 이어 가죠. 준비되셨죠? | Let's continue. Ready? | calm · 1 · normal · 1.8초 이내 | 차분하게 확인<br>Calm check |
| `claude-resume-3` | 재개 (소드만) | 검 드시죠. 이어 갑니다. | Blades up. We continue. | calm · 1 · normal · 1.8초 이내 | 정중하게 안내<br>Politely guiding |
| `claude-new_record-1` | 신기록 | 신기록입니다. 축하드립니다. | A new record. Congratulations. | proud · 2 · normal · 4초 이내 | 정중하게 축하<br>Formal congratulations |
| `claude-new_record-2` | 신기록 | 개인 최고 기록을 넘으셨습니다. 인상적입니다. | You've surpassed your personal best. Impressive. | proud · 2 · normal · 4초 이내 | 또렷하게 인정<br>Clear recognition |
| `claude-full_combo-1` | 풀콤보 | 풀콤보입니다. 단 하나의 실수도 없었습니다. | Full combo. Not one mistake. | proud · 3 · normal · 4초 이내 | 경탄을 담아 또박또박<br>Clear, full of admiration |
| `claude-full_combo-2` | 풀콤보 | 완벽한 연속입니다. 기립 박수를 보냅니다. | An unbroken run. I'm giving you a standing ovation. | proud · 3 · normal · 4초 이내 | 품위 있게 최대 찬사<br>Dignified, highest praise |
| `claude-next_song-1` | 다음 곡 권유 | 한 곡 더 하시죠. 저는… 안 졸립니다. | Shall we do another? I'm... not sleepy at all. | sleepy · 2 · slow · 4초 이내 | 졸음을 참으며 애써 또렷하게<br>Fighting sleep, forcing clarity |
| `claude-next_song-2` | 다음 곡 권유 | 다음 곡을 권합니다. 이번엔 다른 템포로. | I recommend another song. A different tempo this time. | calm · 1 · normal · 4초 이내 | 차분하게 제안<br>Calm suggestion |
| `claude-next_song-3` | 다음 곡 권유 | 계속하시겠습니까? 무리는 금물입니다. | Would you like to continue? Don't overdo it. | calm · 1 · normal · 4초 이내 | 정중히 묻고 단호히 당부<br>Polite question, firm caution |
| `claude-water_break-1` | 물 마시기 권유 | 물 드실 시간입니다. 몇 모금이면 충분합니다. | Time for water. A few sips will do. | calm · 1 · normal · 4초 이내 | 차분하게 권유<br>Calm suggestion |
| `claude-water_break-2` | 물 마시기 권유 | 여러 곡 연속이었습니다. 수분 보충을 권합니다. | That was several songs in a row. I recommend some water. | calm · 1 · normal · 4초 이내 | 정중하게 권고<br>Polite recommendation |
| `claude-water_break-3` | 물 마시기 권유 (소드만) | 검을 잠시 내리고 수분을 보충하시죠. | Lower the blades a moment and hydrate. | calm · 1 · normal · 4초 이내 | 권하듯 차분하게<br>A calm recommendation |
| `claude-goodbye-1` | 종료 인사 | 수고하셨습니다. 마무리 스트레칭 잊지 마세요. | Good work today. Don't forget your cool-down stretches. | calm · 1 · normal · 4초 이내 | 정중하게 당부<br>Polite reminder |
| `claude-goodbye-2` | 종료 인사 | 오늘도 정확했습니다. 다음에 뵙겠습니다. | Precise as ever today. Until next time. | calm · 1 · normal · 4초 이내 | 단정하게 인사<br>Tidy farewell |
| `claude-goodbye-3` | 종료 인사 | 푹 쉬세요. 저도… 잠깐 자겠습니다. | Rest well. I'll... take a short nap myself. | sleepy · 2 · slow · 4초 이내 | 말끝이 흐려지며 나른하게<br>Trailing off, drowsy |
| `claude-goodbye-4` | 종료 인사 (소드만) | 오늘 베기는 정확했습니다. 손목 스트레칭 잊지 마세요. | Your cuts were precise today. Don't forget to stretch your wrists. | calm · 1 · normal · 4초 이내 | 단정하게 마무리<br>A tidy sign-off |
| `claude-sword_direction-1` | 소드: 방향 틀림 반복 (소드만) | 드러난 쪽에서 베셔야 합니다. | Cut from the exposed side. | serious · 1 · fast · 1.8초 이내 | 정확한 지적, 차갑지 않게<br>Precise, not cold |
| `claude-sword_direction-2` | 소드: 방향 틀림 반복 (소드만) | 꼭짓점 쪽으로 베십시오. | Toward the tip, please. | calm · 1 · fast · 1.8초 이내 | 침착하게 교정<br>Composed correction |

## 3순위 — 나머지

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `claude-greet_morning-1` | 아침 인사 | 좋은 아침입니다. 첫 곡은 가볍게, 관절부터 깨우죠. | Good morning. Let's keep the first song light and wake your joints. | calm · 1 · normal · 4초 이내 | 아침답게 맑고 차분히<br>Clear and calm, a morning voice |
| `claude-greet_day-1` | 낮 인사 | 안녕하세요. 식사 직후라면 천천히 시작하시죠. | Good afternoon. If you've just eaten, let's start slowly. | calm · 1 · normal · 4초 이내 | 배려 섞어 담백하게<br>Considerate and plain |
| `claude-greet_day-2` | 낮 인사 (소드만) | 오후입니다. 짧고 정확한 베기로 몸을 깨우죠. | This afternoon, let's wake up with short, precise cuts. | calm · 1 · normal · 4초 이내 | 차분하게 제안하듯<br>Calm, a measured suggestion |
| `claude-greet_day-3` | 낮 인사 (소드만) | 점심 후에는 손목부터 가볍게 풀고 시작하시죠. | After lunch, loosen your wrists first, then begin. | calm · 1 · normal · 4초 이내 | 조언하듯 또박또박<br>Clear, like a piece of advice |
| `claude-greet_evening-1` | 저녁 인사 | 수고 많으셨습니다. 오늘 하루의 마무리를 함께하죠. | You've had a long day. Let's close it out together. | calm · 1 · normal · 4초 이내 | 따뜻하게 낮추어<br>Warm and lowered |
| `claude-greet_evening-2` | 저녁 인사 (소드만) | 저녁입니다. 오늘의 피로는 깔끔하게 베어 내죠. | Good evening. Let's cut away today's fatigue cleanly. | calm · 1 · normal · 4초 이내 | 부드럽지만 단정하게<br>Gentle yet tidy |
| `claude-greet_evening-3` | 저녁 인사 (소드만) | 하루 마무리로 검을 드셨군요. 정확하게 가죠. | Blades to close the day. Let's be precise. | serious · 1 · normal · 4초 이내 | 품위 있게, 끝을 분명히 맺어<br>Dignified, ending clearly |
| `claude-greet_night-1` | 밤 인사 | 늦었네요. 저도 조금 졸립니다. 짧게 하시죠. | It's late. I'm a bit drowsy too. Let's keep it short. | sleepy · 1 · slow · 4초 이내 | 하품을 참는 듯 나른하게<br>Drowsy, holding back a yawn |
| `claude-greet_streak-1` | 연속 출석 | 연속으로 오셨군요. 꾸준함이 가장 정확한 훈련입니다. | Days in a row. Consistency is the most precise training. | proud · 1 · normal · 4초 이내 | 인정하듯 단정하게<br>Neat, approving |
| `claude-greet_streak-2` | 연속 출석 | 오늘도 오셨네요. 이 습관, 칭찬받아 마땅합니다. | Here again today. This habit deserves praise. | happy · 1 · normal · 4초 이내 | 기분 좋게, 품위 있게<br>Pleased, dignified |
| `claude-greet_longtime-1` | 오랜만에 옴 | 오랜만입니다. 감각부터 천천히 되찾죠. | It's been a while. Let's slowly find your feel again. | calm · 1 · normal · 4초 이내 | 차분하게 안심시키듯<br>Calm and reassuring |
| `claude-greet_longtime-2` | 오랜만에 옴 | 돌아오셔서 다행입니다. 오늘은 쉬움부터 권합니다. | I'm glad you're back. I recommend starting on easy today. | gentle · 1 · normal · 4초 이내 | 부드럽게 권유<br>Soft recommendation |
| `claude-lobby_idle-1` | 곡 고르며 망설임 | 고민되시면 보통 난이도를 권합니다. | If you're unsure, I recommend normal difficulty. | calm · 1 · normal · 4초 이내 | 차분하게 조언<br>Calm advice |
| `claude-lobby_idle-2` | 곡 고르며 망설임 | 서두를 필요 없습니다. 저는 기다리겠습니다. | No need to hurry. I'll wait. | calm · 1 · normal · 4초 이내 | 느긋하고 정중하게<br>Relaxed and polite |
| `claude-lobby_idle-3` | 곡 고르며 망설임 | 음… 잠깐 눈을 붙여도 될까요. 농담입니다. | Hm... might I rest my eyes a moment? Just kidding. | sleepy · 1 · slow · 4초 이내 | 나른하게 끌다가 마지막은 또렷이<br>Drowsy drawl, then crisp at the end |
| `claude-diff_easy-1` | 난이도 쉬움 | 쉬움이군요. 자세를 다듬기에 가장 좋습니다. | Easy. Ideal for refining your form. | calm · 1 · normal · 4초 이내 | 차분하게 동의<br>Calm agreement |
| `claude-diff_normal-1` | 난이도 보통 | 보통입니다. 정확도와 운동량의 균형이 좋습니다. | Normal. A good balance of accuracy and effort. | calm · 1 · normal · 4초 이내 | 설명하듯 또박또박<br>Clear explanation |
| `claude-diff_hard-1` | 난이도 어려움 | 어려움입니다. 자세가 무너지면 바로 알려 드리죠. | Hard. I'll tell you the moment your form breaks. | serious · 1 · normal · 4초 이내 | 단호하고 믿음직하게<br>Firm and dependable |
| `claude-loading_tip-1` | 로딩 한마디 (복싱만) | 펀치를 뻗을 때 팔꿈치를 끝까지 잠그지 마세요. | Don't lock your elbow fully when you extend a punch. | serious · 1 · normal · 4초 이내 | 정확하게 지적하듯<br>Precise correction |
| `claude-loading_tip-2` | 로딩 한마디 (복싱만) | 호흡은 짧게 내쉬세요. 펀치 하나에 숨 하나입니다. | Exhale sharply. One breath per punch. | calm · 1 · normal · 4초 이내 | 리듬 있게 또박또박<br>Rhythmic and clear |
| `claude-loading_tip-3` | 로딩 한마디 | 목이 마르기 전에 마시는 것이 올바른 수분 보충입니다. | Drink before you're thirsty. That's proper hydration. | calm · 1 · normal · 4초 이내 | 강의하듯 차분히<br>Calm, like a short lecture |
| `claude-loading_tip-4` | 로딩 한마디 | 스쿼트할 때는 무릎과 발끝 방향을 맞추세요. | When you squat, keep your knees in line with your toes. | serious · 1 · normal · 4초 이내 | 핵심만 단정하게<br>Firm, just the essentials |
| `claude-loading_tip-5` | 로딩 한마디 | 어깨가 올라가면 힘이 빠집니다. 어깨를 내리세요. | Raised shoulders waste power. Keep them down. | serious · 1 · normal · 4초 이내 | 원인과 처방을 분명히<br>Clear cause, clear fix |
| `claude-loading_tip-6` | 로딩 한마디 (소드만) | 구체가 드러난 쪽에서 원뿔 꼭짓점 쪽으로 베십시오. | Cut from the exposed side of the sphere toward the cone's tip. | serious · 1 · normal · 4초 이내 | 교본 읽듯 정확하게<br>Precise, like reading a textbook |
| `claude-loading_tip-7` | 로딩 한마디 (소드만) | 타깃의 색이 곧 손입니다. 같은 색의 검으로 베세요. | A target's colour names the hand. Cut with the matching blade. | calm · 1 · normal · 4초 이내 | 차분히 설명하듯<br>Calmly explaining |
| `claude-loading_tip-8` | 로딩 한마디 (소드만) | 한 방향 반복보다 왕복 베기가 흐름이 좋습니다. | Back-and-forth cuts flow better than repeating one direction. | calm · 1 · normal · 4초 이내 | 사실을 정리하듯 단정하게<br>Neatly stating a fact |
| `claude-loading_tip-9` | 로딩 한마디 (소드만) | 큰 스윙은 필요 없습니다. 손목과 팔뚝이면 충분합니다. | Big swings are unnecessary. Wrist and forearm suffice. | serious · 1 · normal · 4초 이내 | 단호하게, 끝을 분명히<br>Firm, clear ending |
| `claude-loading_tip-10` | 로딩 한마디 (소드만) | 손잡이는 가볍게 쥐고, 팔꿈치는 끝까지 펴지 마세요. | Hold the grip lightly, and don't straighten your elbow fully. | serious · 1 · normal · 4초 이내 | 정확한 지적처럼<br>Like a precise correction |
| `claude-loading_tip-11` | 로딩 한마디 (소드만) | 팔 길이에 검 길이를 더한 만큼 주변을 비워 두십시오. | Clear the space of your arm length plus the blade. | serious · 1 · normal · 4초 이내 | 안전 수칙처럼 단정하게<br>Firm, like a safety rule |
| `claude-next_random-1` | 무작위 곡 | 고르기 어려우시면 제가 무작위로 고르겠습니다. | If it's hard to choose, I'll select one at random. | calm · 1 · normal · 4초 이내 | 차분하고 정중하게<br>Calm and polite |
| `claude-session_result-1` | 오늘 결과 보기 | 오늘의 결과를 정리했습니다. 확인해 보시죠. | I've compiled today's results. Please take a look. | calm · 1 · normal · 4초 이내 | 보고서 건네듯 단정하게<br>Tidy, like presenting a report |
| `claude-session_result-2` | 오늘 결과 보기 | 결과입니다. 잘한 점부터 보시죠. | Here are your results. Let's start with what went well. | gentle · 1 · normal · 4초 이내 | 부드럽게 이끌듯<br>Gently leading |
| `claude-milestone-1` | 마일스톤 달성 | 이정표 하나를 넘으셨습니다. 성실함의 결과죠. | A milestone passed. Diligence pays. | proud · 2 · normal · 4초 이내 | 품위 있게 축하<br>Dignified congratulations |
| `claude-milestone-2` | 마일스톤 달성 | 기록이 또 늘었습니다. 자랑하셔도 됩니다. | Your record grew again. You may boast. | happy · 1 · normal · 4초 이내 | 살짝 장난기 섞어<br>A touch of playfulness |
| `claude-milestone-3` | 마일스톤 달성 | 축하드립니다. 여기까지 정확하게 오셨군요. | Congratulations. You've come this far with precision. | proud · 1 · normal · 4초 이내 | 진심을 담아 차분히<br>Calm and heartfelt |
| `claude-milestone_big-1` | 등급 승급 | 등급이 올랐습니다. 진심으로 축하드립니다. | You've ranked up. My sincere congratulations. | proud · 2 · normal · 4초 이내 | 격식 있게, 기쁨을 담아<br>Formal, with real joy |
| `claude-signature-1` | 고유 개그 | …아, 안 졸았습니다. 눈 감고 박자 세는 중이었어요. | ...Ah, I wasn't asleep. I was counting beats, eyes closed. | sleepy · 2 · normal · 4초 이내 | 화들짝 깨서 태연한 척<br>Startled awake, acting composed |
| `claude-signature-2` | 고유 개그 | 실례했습니다. 꾸벅했네요. 다시 정확하게 가죠. | Pardon me. I nodded off. Back to precision. | sleepy · 1 · normal · 4초 이내 | 민망함을 감추고 다시 단정히<br>Hiding embarrassment, tidy again |
| `claude-signature-3` | 고유 개그 | 칭찬 세 번에 지적 한 번. 오늘 비율로 적당합니다. | Three compliments, one correction. A sensible ratio. | calm · 1 · normal · 4초 이내 | 아주 진지하게 계산하듯<br>Dead serious, like doing the math |
| `claude-mode_sword-1` | 듀얼 소드로 바꿈 (소드만) | 듀얼 소드로 바꾸셨군요. 각도부터 정확하게 가죠. | Switched to dual sword. Let's start with precise angles. | calm · 1 · normal · 4초 이내 | 단정하게, 살짝 기대하듯<br>Composed, a hint of anticipation |
