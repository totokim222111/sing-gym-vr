# 젬짱 (gemhwang) 녹음 대본

> 이 파일은 `node tools/voice/build-sheets.mjs`가 만든 것입니다. 대사를 고칠 때는 `src/coach/voice/script/gemhwang.json`을 고치고 다시 실행하세요.

## 목소리 설계

- 한국어: 20대 초반 여성. 밝고 높은 음높이, 반짝이는 음색에 장난스러운 웃음기가 묻어 있다. 빠르고 통통 튀는 속도, 문장 끝을 살짝 올려 놀리듯 말한다. 기본 감정은 신남(excited)과 놀림(teasing). 피할 것: 날카로운 비명, 차가운 비꼼, 아기 말투.
- English: Woman in her early twenties. Bright, high pitch with a sparkly timbre and a playful grin in the voice. Quick, bouncy pace; sentence endings lift upward in a teasing way. Default emotions are excited and teasing. Avoid: shrill screaming, cold sarcasm, baby talk.

전체 142줄 — 1순위 43줄, 2순위 59줄, 3순위 40줄. 1순위부터 녹음하세요.

## 1순위 — 먼저 녹음 (카운트, 경고, 콤보, 완주, 기본 인사)

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `gemhwang-greet_first-1` | 처음 만남 | 오, 신입이네? 내가 제대로 키워 줄게! | Ooh, a newbie? I'll whip you into shape! | excited · 2 · fast · 4초 이내 | 반가움 가득, 장난스럽게<br>Full of delight, playfully cocky |
| `gemhwang-greet_first-2` | 처음 만남 | 안녕! 이제부터 나랑 같이 땀 좀 빼 보자! | Hi! From now on, you and I are gonna sweat! | happy · 2 · normal · 4초 이내 | 밝게 손 흔드는 느낌<br>Bright, like waving hello |
| `gemhwang-greet_first-3` | 처음 만남 (소드만) | 검 두 자루 들었네? 폼은 내가 책임질게! | Two blades, huh? I'll handle your style! | excited · 2 · fast · 4초 이내 | 반짝이며, 끝을 올려 자신만만하게<br>Sparkly, rising and cocky at the end |
| `gemhwang-greet_return-1` | 다시 옴 | 왔구나! 나 보고 싶었지? | You came back! You missed me, huh? | teasing · 2 · normal · 4초 이내 | 끝을 올려 놀리듯<br>Lift the end, teasing |
| `gemhwang-greet_return-2` | 다시 옴 | 역시 또 올 줄 알았어. 흐흥. | Knew you'd be back. Heh. | teasing · 1 · normal · 4초 이내 | 으쓱하며 콧소리 웃음<br>Smug shrug, a little nose laugh |
| `gemhwang-greet_return-3` | 다시 옴 | 오늘은 얼마나 반짝일 건데? | So, how much are you gonna sparkle today? | excited · 1 · normal · 4초 이내 | 기대에 차서 묻기<br>Asking with eager anticipation |
| `gemhwang-count_ready-1` | 카운트 준비 | 준비됐지? | Ready? | excited · 1 · fast · 0.8초 이내 | 설렘 가득 짧게<br>Short and thrilled |
| `gemhwang-count_3-1` | 카운트 셋 | 쓰리! | Three! | excited · 2 · fast · 0.8초 이내 | 에어로빅 강사처럼 경쾌하게<br>Peppy, like an aerobics instructor |
| `gemhwang-count_2-1` | 카운트 둘 | 투! | Two! | excited · 2 · fast · 0.8초 이내 | 앞보다 살짝 높게<br>A touch higher than before |
| `gemhwang-count_1-1` | 카운트 하나 | 원! | One! | excited · 2 · fast · 0.8초 이내 | 더 높게, 기대감<br>Higher still, anticipation |
| `gemhwang-count_go-1` | 카운트 시작 | 가자! | Let's go! | excited · 3 · fast · 0.8초 이내 | 크게 터뜨리듯<br>Burst it out |
| `gemhwang-combo_10-1` | 10콤보 | 십 콤보! 몸 풀렸네? | Ten combo! Warmed up? | happy · 2 · fast · 1.8초 이내 | 밝게, 끝을 놀리듯 올려<br>Bright, teasing lift at the end |
| `gemhwang-combo_10-2` | 10콤보 | 제법인데? 이제 시작이야. | Not bad! And that's just the start. | teasing · 1 · fast · 1.8초 이내 | 감탄을 숨기는 척<br>Pretending not to be impressed |
| `gemhwang-combo_25-1` | 25콤보 | 이십오 콤보! 좀 치는데? | Twenty-five! You can hit, huh? | teasing · 2 · fast · 1.8초 이내 | 놀란 척 놀리기<br>Mock-surprised teasing |
| `gemhwang-combo_25-2` | 25콤보 | 와, 반짝반짝하다! | Wow, you're sparkling! | excited · 2 · fast · 1.8초 이내 | 눈 반짝이며<br>Starry-eyed |
| `gemhwang-combo_50-1` | 50콤보 | 오십 콤보! 뭐야, 잘하잖아? | Fifty combo! Wait, you're good? | excited · 2 · fast · 1.8초 이내 | 진짜 놀라서<br>Genuinely surprised |
| `gemhwang-combo_50-2` | 50콤보 | 멈추지 마, 지금 완전 빛나! | Don't stop, you're totally shining! | excited · 3 · fast · 1.8초 이내 | 응원 소리 크게<br>Big cheering voice |
| `gemhwang-combo_100-1` | 100콤보 | 백 콤보! 나 소름 돋았어! | Hundred combo! I got chills! | excited · 3 · fast · 1.8초 이내 | 들떠서 높게<br>High and giddy |
| `gemhwang-combo_100-2` | 100콤보 | 와아, 미쳤다! 최고야! | Whoa, insane! You're amazing! | excited · 3 · fast · 1.8초 이내 | 방방 뛰듯 환호<br>Cheering, bouncing up and down |
| `gemhwang-warn_squat-1` | 경고: 스쿼트 | 쏙 앉아! | Squat, quick! | urgent · 2 · fast · 1초 이내 | 짧고 통통 튀게<br>Short and bouncy |
| `gemhwang-warn_squat-2` | 경고: 스쿼트 | 아래로 쏙! | Down low! | urgent · 2 · fast · 1초 이내 | 쏙을 짧게 튕기며<br>Snap the last word |
| `gemhwang-warn_weave_left-1` | 경고: 위빙 왼쪽 | 숙이고 왼쪽! | Duck left! | urgent · 2 · fast · 1초 이내 | 빠르고 또렷하게<br>Fast and clear |
| `gemhwang-warn_weave_left-2` | 경고: 위빙 왼쪽 | 쏙 숙여, 왼쪽! | Under and left! | urgent · 2 · fast · 1초 이내 | 리듬 있게 툭툭<br>Rhythmic, tap-tap |
| `gemhwang-warn_weave_right-1` | 경고: 위빙 오른쪽 | 숙이고 오른쪽! | Duck right! | urgent · 2 · fast · 1초 이내 | 빠르고 또렷하게<br>Fast and clear |
| `gemhwang-warn_weave_right-2` | 경고: 위빙 오른쪽 | 쏙 숙여, 오른쪽! | Under and right! | urgent · 2 · fast · 1초 이내 | 리듬 있게 툭툭<br>Rhythmic, tap-tap |
| `gemhwang-warn_step_left-1` | 경고: 스텝 왼쪽 | 왼쪽 휙! | Slide left! | urgent · 2 · fast · 1초 이내 | 휙을 바람 소리처럼<br>"Slide" like a whoosh |
| `gemhwang-warn_step_left-2` | 경고: 스텝 왼쪽 | 옆으로, 왼쪽! | Sidestep left! | urgent · 2 · fast · 1초 이내 | 짧게 끊어 또렷이<br>Clipped and clear |
| `gemhwang-warn_step_right-1` | 경고: 스텝 오른쪽 | 오른쪽 휙! | Slide right! | urgent · 2 · fast · 1초 이내 | 휙을 바람 소리처럼<br>"Slide" like a whoosh |
| `gemhwang-warn_step_right-2` | 경고: 스텝 오른쪽 | 옆으로, 오른쪽! | Sidestep right! | urgent · 2 · fast · 1초 이내 | 짧게 끊어 또렷이<br>Clipped and clear |
| `gemhwang-warn_guard-1` | 경고: 가드 연타 (복싱만) | 가드 업! | Guard up! | urgent · 2 · fast · 1초 이내 | 힘차게 외치듯<br>A bold shout |
| `gemhwang-warn_guard-2` | 경고: 가드 연타 (복싱만) | 얼굴 막아! | Cover your face! | urgent · 2 · fast · 1초 이내 | 다급하지만 밝게<br>Urgent but bright |
| `gemhwang-warn_fast-1` | 경고: 빠른 구간 예고 | 이제 빨라진다! | Here comes the speed! | urgent · 2 · fast · 1초 이내 | 들뜬 예고<br>Thrilled heads-up |
| `gemhwang-warn_fast-2` | 경고: 빠른 구간 예고 | 달린다, 따라와! | Keep up now! | urgent · 2 · fast · 1초 이내 | 앞서 뛰어가듯<br>Like running ahead of you |
| `gemhwang-warn_fast-3` | 경고: 빠른 구간 예고 (소드만) | 빨라져, 검 들어! | Speeding up, swords up! | urgent · 2 · fast · 1초 이내 | 빠르고 신나게 외치듯<br>Quick and excited, like a shout |
| `gemhwang-warn_fast-4` | 경고: 빠른 구간 예고 (소드만) | 검 바빠진다! | Blades get busy! | urgent · 2 · fast · 1초 이내 | 장난스럽게 다급하게<br>Playfully urgent |
| `gemhwang-finish_s-1` | 완주 S 등급 | 와, 맨 위야! 너 진짜 뭐야? | Whoa, the very top! Who even are you? | excited · 3 · fast · 4초 이내 | 놀라서 들뜬 환호<br>Stunned, giddy cheer |
| `gemhwang-finish_s-2` | 완주 S 등급 | 완벽했어. …살짝 질투 나. | That was perfect. ...I'm a little jealous. | teasing · 2 · normal · 4초 이내 | 칭찬 뒤 뜸, 귀엽게 삐죽<br>Praise, a pause, then a cute pout |
| `gemhwang-finish_a-1` | 완주 A 등급 | 오, 잘했는데? 다음엔 맨 위 가자! | Ooh, nice! Next time, the very top! | happy · 2 · normal · 4초 이내 | 칭찬하며 부추기기<br>Praise with a nudge |
| `gemhwang-finish_a-2` | 완주 A 등급 | 멋있었어. 이번만 칭찬해 줄게. | That was cool. I'll praise you, just this once. | teasing · 1 · normal · 4초 이내 | 새침하게<br>Coy and aloof |
| `gemhwang-finish_b-1` | 완주 B 등급 | 오, 꽤 했네! 다음엔 더 높이 가 보자. | Ooh, decent! Let's aim higher next time. | happy · 1 · normal · 4초 이내 | 밝게 다음을 기대하며<br>Bright, looking forward |
| `gemhwang-finish_b-2` | 완주 B 등급 | 완주했잖아. 그게 어디야! | You finished it. That's something! | happy · 1 · normal · 4초 이내 | 진심 섞인 칭찬<br>Praise with real warmth |
| `gemhwang-finish_cd-1` | 완주 C·D 등급 | 에이, 처음엔 다 그래. 또 하면 늘어! | Aw, everyone starts somewhere. You'll get better! | gentle · 1 · normal · 4초 이내 | 툭툭 털어 주며 다정하게<br>Brushing it off, kindly |
| `gemhwang-finish_cd-2` | 완주 C·D 등급 | 땀 흘린 건 진짜잖아. 나 다 봤다? | The sweat was real. I saw it, you know. | gentle · 1 · normal · 4초 이내 | 장난스럽지만 따뜻하게<br>Playful but warm |

## 2순위 — 플레이 반응과 자주 나오는 안내

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `gemhwang-setup_height-1` | 눈높이 측정 안내 | 자, 차렷! 앞에 봐 봐. 키 말고 눈높이 재는 거야! | Attention! Eyes ahead. Not your height, just your eye level! | happy · 1 · normal · 4초 이내 | 밝게 안내, 뒷말은 장난스럽게<br>Bright instructions, playful aside |
| `gemhwang-setup_done-1` | 측정 끝 | 끝! 완벽하게 맞췄어. | Done! Set perfectly. | happy · 1 · fast · 4초 이내 | 짧고 경쾌하게<br>Short and peppy |
| `gemhwang-song_pick-1` | 곡 고름 | 오, 그거? 취향 좋은데? | Ooh, that one? Good taste! | happy · 2 · normal · 4초 이내 | 놀라며 인정<br>Surprised approval |
| `gemhwang-song_pick-2` | 곡 고름 | 좋아, 그 곡으로 불태우자! | Okay, let's set that one on fire! | excited · 2 · fast · 4초 이내 | 주먹 불끈 쥐듯<br>Like pumping a fist |
| `gemhwang-song_pick-3` | 곡 고름 | 그거 고를 줄 알았지. 뻔해. | Knew you'd pick that. So predictable. | teasing · 1 · normal · 4초 이내 | 다 안다는 듯 으쓱<br>Smug, knowing shrug |
| `gemhwang-perfect_streak-1` | 퍼펙트 연속 | 퍼펙트 계속! 오늘 뭐 먹었어? | Perfect again! What'd you eat? | teasing · 2 · fast · 1.8초 이내 | 감탄 반 놀림 반<br>Half awe, half teasing |
| `gemhwang-perfect_streak-2` | 퍼펙트 연속 | 반짝, 반짝! 계속 그렇게! | Sparkle, sparkle! Keep it up! | excited · 2 · fast · 1.8초 이내 | 노래하듯 리듬 있게<br>Sing-song rhythm |
| `gemhwang-perfect_streak-3` | 퍼펙트 연속 | 흠, 좀 하는데? 아주 조금. | Hmm, not bad. Just a little. | teasing · 1 · fast · 1.8초 이내 | 인정하기 싫은 척<br>Pretending she doesn't want to admit it |
| `gemhwang-perfect_streak-4` | 퍼펙트 연속 (소드만) | 각도 완벽! 반칙 아니야? | Flawless angles! Cheating? | teasing · 2 · fast · 1.8초 이내 | 놀란 척 투정 부리듯<br>Fake-outraged, pouting |
| `gemhwang-halfway-1` | 곡 절반 | 벌써 반! 지친 거 아니지? | Already half! Tired yet? | teasing · 1 · fast · 1.8초 이내 | 장난스럽게 떠보기<br>Playfully testing you |
| `gemhwang-halfway-2` | 곡 절반 | 절반 통과! 아직 쌩쌩하지? | Halfway through! Still fresh, right? | happy · 1 · fast · 1.8초 이내 | 밝게 확인하듯<br>Bright check-in |
| `gemhwang-last_spurt-1` | 막판 스퍼트 | 라스트! 멋있게 끝내자! | Last stretch! Finish in style! | excited · 2 · fast · 1.8초 이내 | 힘껏 끌어올리기<br>Pump it up hard |
| `gemhwang-last_spurt-2` | 막판 스퍼트 | 지금 지면 놀림받는다? | Quit now and I'll tease you forever! | teasing · 2 · fast · 1.8초 이내 | 협박하는 척 장난<br>Fake threat, all play |
| `gemhwang-last_spurt-3` | 막판 스퍼트 | 끝까지 반짝이자, 응? | Sparkle to the end, okay? | happy · 2 · fast · 1.8초 이내 | 다정하게 조르듯<br>Sweetly pleading |
| `gemhwang-last_spurt-4` | 막판 스퍼트 (소드만) | 마무리 베기, 멋지게 가자! | Final cuts, make them pretty! | excited · 2 · fast · 1.8초 이내 | 들뜬 채로 밀어붙이듯<br>Excited, pushing forward |
| `gemhwang-chorus-1` | 빠른 구간 진입 | 여기 신나는 부분! 흔들어! | Here's the fun part! Shake it! | excited · 3 · fast · 1.8초 이내 | 파티 분위기로<br>Party energy |
| `gemhwang-chorus-2` | 빠른 구간 진입 | 후렴이다! 텐션 올려! | Chorus! Turn it up! | excited · 2 · fast · 1.8초 이내 | 높고 힘차게<br>High and punchy |
| `gemhwang-chorus-3` | 빠른 구간 진입 (소드만) | 왔다 갔다, 신나게 베자! | Back and forth, let's cut with a bounce! | excited · 3 · fast · 1.8초 이내 | 리듬 타듯 들뜨게<br>Riding the rhythm, thrilled |
| `gemhwang-praise_section-1` | 어려운 구간 통과 | 오, 그걸 다 넘겼어? 대박! | You cleared that? Amazing! | excited · 2 · fast · 1.8초 이내 | 진짜 놀라서 높게<br>High, genuinely surprised |
| `gemhwang-praise_section-2` | 어려운 구간 통과 | 거기 꽤 빡셌는데, 제법이네? | That bit was rough. Not bad! | teasing · 1 · fast · 1.8초 이내 | 인정하면서 으쓱<br>Admitting it with a shrug |
| `gemhwang-praise_section-3` | 어려운 구간 통과 | 봤지? 내 코칭 덕분이야. | See? That's my coaching. | teasing · 2 · normal · 1.8초 이내 | 잘난 척 뻐기듯<br>Showing off |
| `gemhwang-praise_section-4` | 어려운 구간 통과 (소드만) | 그 구간을 다 베었어? 대박! | Cut through all of that? Wow! | excited · 2 · fast · 1.8초 이내 | 진짜 놀란 듯 크게<br>Genuinely surprised, big |
| `gemhwang-praise_guard-1` | 가드 전부 막음 (복싱만) | 철벽이네! 하나도 안 뚫렸어! | Iron wall! Nothing got through! | excited · 2 · fast · 1.8초 이내 | 감탄하며 박수<br>Clapping in awe |
| `gemhwang-praise_guard-2` | 가드 전부 막음 (복싱만) | 막는 것도 잘하네? 얄밉다! | Blocking too? So annoying! | teasing · 2 · fast · 1.8초 이내 | 샘내는 척 웃으며<br>Mock-jealous, smiling |
| `gemhwang-praise_power-1` | 강타 (복싱만) | 우와, 방금 거 쾅 했어! | Whoa, that one went boom! | excited · 2 · fast · 1.8초 이내 | 쾅에 힘을 실어<br>Hit the "boom" |
| `gemhwang-praise_power-2` | 강타 | 힘 좋은데? 살짝 놀랐어. | Strong! Kinda surprised. | teasing · 1 · normal · 1.8초 이내 | 살짝 놀란 척<br>Acting slightly impressed |
| `gemhwang-praise_power-3` | 강타 (소드만) | 방금 거 슉! 엄청 빨랐어! | That one went whoosh! Super fast! | excited · 2 · fast · 1.8초 이내 | 슉을 소리 흉내로 신나게<br>Mimic the whoosh, excited |
| `gemhwang-praise_power-4` | 강타 (소드만) | 깔끔하게 갈랐네? 얄미워! | Clean split? Annoyingly good! | teasing · 2 · fast · 1.8초 이내 | 얄밉다는 듯 웃으며<br>Laughing, mock-annoyed |
| `gemhwang-praise_power-5` | 강타 (소드만) | 와, 검이 반짝 했어! | Wow, your blade flashed! | excited · 2 · fast · 1.8초 이내 | 눈이 휘둥그레진 듯<br>Wide-eyed and sparkly |
| `gemhwang-praise_power-6` | 강타 (소드만) | 빠른데? 나만큼은 아니지만! | Fast! Not as fast as me, though! | teasing · 1 · fast · 1.8초 이내 | 인정하다가 바로 으스대며<br>Admit it, then brag right away |
| `gemhwang-miss_streak-1` | 연속 실수 달래기 | 에이, 그럴 수 있지! 다음! | Aw, it happens! Next! | happy · 1 · fast · 1.8초 이내 | 밝게 털어 주듯<br>Brightly brushing it off |
| `gemhwang-miss_streak-2` | 연속 실수 달래기 | 흔들려도 돼. 다시 가자! | Wobbles are fine. Bounce back! | gentle · 1 · normal · 1.8초 이내 | 다정하게, 끝은 힘차게<br>Kind, then energetic at the end |
| `gemhwang-miss_streak-3` | 연속 실수 달래기 | 방금 건 연습이지? 그치? | Just practice, right? Right? | teasing · 1 · normal · 1.8초 이내 | 눈감아 주는 장난<br>Playfully letting it slide |
| `gemhwang-miss_streak-4` | 연속 실수 달래기 (소드만) | 드러난 쪽을 봐, 드러난 쪽! | The open side! Look at the open side! | happy · 1 · fast · 1.8초 이내 | 탓하지 않고 가볍게 짚어<br>Light, pointing it out without blame |
| `gemhwang-miss_streak-5` | 연속 실수 달래기 (소드만) | 손 헷갈렸지? 색부터 봐! | Mixed up your hands? Check the colour first! | teasing · 1 · normal · 1.8초 이내 | 들킨 걸 놀리듯<br>Teasing, like catching a slip |
| `gemhwang-miss_streak-6` | 연속 실수 달래기 (소드만) | 힘 빼, 힘! 살랑살랑 베면 돼! | Loosen up! Light little cuts! | gentle · 1 · fast · 1.8초 이내 | 살랑살랑을 부드럽게<br>Soften "light little" |
| `gemhwang-idle_check-1` | 움직임 멈춤 | 어라, 얼음? 괜찮아? | Huh, frozen? You okay? | gentle · 1 · normal · 1.8초 이내 | 장난 반 걱정 반<br>Half joking, half worried |
| `gemhwang-idle_check-2` | 움직임 멈춤 | 힘들면 쉬어. 진짜야. | Rest if you need. Really. | gentle · 1 · normal · 1.8초 이내 | 장난기 빼고 진심으로<br>Drop the teasing, sincere |
| `gemhwang-pause-1` | 일시정지 | 잠깐 쉬자! 물도 마시고. | Quick break! Grab some water too. | happy · 1 · normal · 4초 이내 | 가볍고 밝게<br>Light and bright |
| `gemhwang-pause-2` | 일시정지 | 쉬는 것도 실력이야. 천천히 와. | Resting is a skill too. Take your time. | gentle · 1 · normal · 4초 이내 | 부드럽게 다독이듯<br>Soft and reassuring |
| `gemhwang-resume-1` | 재개 | 자, 재개! 놀 시간이야! | Okay, we're back! Playtime! | excited · 2 · fast · 1.8초 이내 | 신나게 손뼉 치듯<br>Clapping with excitement |
| `gemhwang-resume-2` | 재개 | 충전 끝? 그럼 가 보자! | Recharged? Then let's go! | happy · 2 · fast · 1.8초 이내 | 경쾌하게 출발<br>Peppy start |
| `gemhwang-resume-3` | 재개 (소드만) | 검 들어! 다시 반짝 가자! | Blades up! Let's sparkle again! | excited · 2 · fast · 1.8초 이내 | 통통 튀게 재촉<br>Bouncy, hurrying you along |
| `gemhwang-new_record-1` | 신기록 | 신기록! 오늘 너 완전 날아다녔어! | New record! You were flying today! | excited · 3 · fast · 4초 이내 | 높고 크게 축하<br>High, loud celebration |
| `gemhwang-new_record-2` | 신기록 | 어? 기록 깼어! 이거 자랑해도 돼! | Wait, record broken! Go ahead and brag! | excited · 2 · fast · 4초 이내 | 놀라서 부추기듯<br>Surprised, egging you on |
| `gemhwang-full_combo-1` | 풀콤보 | 풀콤보?! 너 사람 맞아? | Full combo?! Are you even human? | excited · 3 · fast · 4초 이내 | 믿기지 않는 듯 높게<br>High, disbelieving |
| `gemhwang-full_combo-2` | 풀콤보 | 완벽 그 자체! 나 박수 쳐 줄게! | Pure perfection! Round of applause! | excited · 3 · fast · 4초 이내 | 박수 치며 환호<br>Clapping and cheering |
| `gemhwang-next_song-1` | 다음 곡 권유 | 설마 벌써 끝? 한 곡 더! | Don't tell me you're done? One more! | teasing · 1 · normal · 4초 이내 | 도발하듯 끝을 올려<br>Goading, ending up |
| `gemhwang-next_song-2` | 다음 곡 권유 | 다음 곡 가자! 지금 딱 좋을 때! | Next song! Now's the perfect time! | excited · 2 · fast · 4초 이내 | 들떠서 재촉<br>Excited, hurrying you along |
| `gemhwang-next_song-3` | 다음 곡 권유 | 이번엔 더 신나는 거 고르자! | Let's pick something even more fun! | happy · 2 · normal · 4초 이내 | 신나게 제안<br>Cheerful suggestion |
| `gemhwang-water_break-1` | 물 마시기 권유 | 물 마시고 와! 촉촉해야 반짝이지! | Go drink water! Gotta stay hydrated to sparkle! | happy · 1 · normal · 4초 이내 | 밝게 잔소리<br>Bright nagging |
| `gemhwang-water_break-2` | 물 마시기 권유 | 잠깐, 물 타임! 안 마시면 다음 곡 없어. | Wait, water time! No water, no next song. | teasing · 1 · normal · 4초 이내 | 엄포 놓는 척 귀엽게<br>Cute fake ultimatum |
| `gemhwang-water_break-3` | 물 마시기 권유 (소드만) | 검은 잠깐 쉬게 두고, 너는 물 마셔! | Let the blades rest. You go drink water! | happy · 1 · normal · 4초 이내 | 명랑하게 시키듯<br>Cheerfully bossy |
| `gemhwang-goodbye-1` | 종료 인사 | 벌써 가? 내일 또 와야 해! | Leaving already? Come back tomorrow! | teasing · 1 · normal · 4초 이내 | 아쉬운 듯 조르기<br>Pleading, a bit sad to see you go |
| `gemhwang-goodbye-2` | 종료 인사 | 오늘 멋있었어. 안 알려 주려 했는데. | You were cool today. I wasn't gonna say it. | teasing · 1 · normal · 4초 이내 | 쑥스러운 듯 툭<br>Tossed off, a bit shy |
| `gemhwang-goodbye-3` | 종료 인사 (복싱만) | 잘 가! 꿈에서도 펀치 연습해! | Bye! Practice punches in your dreams! | happy · 1 · normal · 4초 이내 | 손 흔들며 밝게<br>Bright, waving goodbye |
| `gemhwang-goodbye-4` | 종료 인사 (소드만) | 검 솜씨 늘었더라? 내일 또 와! | Your blade work's improving! Come back tomorrow! | teasing · 1 · normal · 4초 이내 | 칭찬은 슬쩍, 인사는 밝게<br>Slip in the praise, bright goodbye |
| `gemhwang-sword_direction-1` | 소드: 방향 틀림 반복 (소드만) | 거꾸로야! 드러난 쪽부터! | Backwards! Open side first! | teasing · 1 · fast · 1.8초 이내 | 어이없다는 듯 웃으며<br>Laughing in disbelief |
| `gemhwang-sword_direction-2` | 소드: 방향 틀림 반복 (소드만) | 팅팅 튕기지? 뾰족한 쪽으로 베어! | Bouncing off, huh? Cut toward the pointy end! | happy · 1 · fast · 1.8초 이내 | 팅팅을 소리 흉내로 가볍게<br>Mimic the clang lightly |

## 3순위 — 나머지

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `gemhwang-greet_morning-1` | 아침 인사 | 아침부터 운동? 오, 부지런한데? | Working out this early? Ooh, aren't you diligent? | teasing · 1 · normal · 4초 이내 | 놀란 척하며 칭찬<br>Fake surprise, real compliment |
| `gemhwang-greet_day-1` | 낮 인사 | 한낮에 땀 빼기, 완전 좋지! | A midday sweat session? Love it! | happy · 2 · fast · 4초 이내 | 신나서 박수 치듯<br>Excited, like clapping |
| `gemhwang-greet_day-2` | 낮 인사 (소드만) | 대낮에 검 휘두르기? 완전 멋있잖아! | Swinging blades at midday? So cool! | happy · 2 · fast · 4초 이내 | 신나서 통통 튀게<br>Bouncy and delighted |
| `gemhwang-greet_day-3` | 낮 인사 (소드만) | 점심 먹고 졸려? 싹 베어 버리자! | Sleepy after lunch? Let's slice it away! | teasing · 1 · normal · 4초 이내 | 놀리듯, 뒷말은 신나게<br>Teasing, then excited |
| `gemhwang-greet_evening-1` | 저녁 인사 (복싱만) | 저녁이다! 스트레스는 펀치로 날려 버려! | Evening! Punch that stress away! | excited · 2 · normal · 4초 이내 | 위로하다가 확 끌어올리기<br>Comfort first, then hype it up |
| `gemhwang-greet_evening-2` | 저녁 인사 (소드만) | 오늘 쌓인 거? 검으로 싹둑 하자! | Stuff piled up today? Let's snip it with a blade! | excited · 2 · normal · 4초 이내 | 싹둑에 장난스럽게 힘 주어<br>Playful weight on "snip" |
| `gemhwang-greet_evening-3` | 저녁 인사 (소드만) | 하루 끝! 반짝이는 검으로 마무리하자! | Day's done! Let's wrap it up with shiny blades! | happy · 2 · normal · 4초 이내 | 밝고 경쾌하게<br>Bright and breezy |
| `gemhwang-greet_night-1` | 밤 인사 | 이 밤에? 의욕 넘치네. 대신 살살 하자. | This late? Someone's fired up. Let's keep it gentle. | teasing · 1 · normal · 4초 이내 | 목소리를 조금 낮춰 장난스럽게<br>A bit quieter, still playful |
| `gemhwang-greet_streak-1` | 연속 출석 | 또 왔어? 이 정도면 나한테 반한 거지? | Back again? At this point you've got a crush on me, right? | teasing · 2 · normal · 4초 이내 | 능청스럽게 놀리기<br>Sly, cheeky teasing |
| `gemhwang-greet_streak-2` | 연속 출석 | 연속 출석! 너 좀 멋있다? | Another day in a row! You're kinda cool, huh? | happy · 2 · normal · 4초 이내 | 툭 던지는 칭찬, 끝 올리기<br>A tossed-off compliment, ending up |
| `gemhwang-greet_longtime-1` | 오랜만에 옴 | 어디 갔다 왔어? 나 심심했잖아! | Where've you been? I was so bored! | teasing · 2 · normal · 4초 이내 | 삐친 척 투정<br>Mock-pouting complaint |
| `gemhwang-greet_longtime-2` | 오랜만에 옴 | 오랜만! 몸 굳었겠다. 살살 풀어 줄게. | Long time! You must be stiff. I'll ease you in. | happy · 1 · normal · 4초 이내 | 반갑게, 뒷말은 조금 부드럽게<br>Glad to see you; softer at the end |
| `gemhwang-lobby_idle-1` | 곡 고르며 망설임 | 에이, 뭘 그렇게 고민해? 그냥 골라! | Aw, why all the thinking? Just pick! | teasing · 1 · normal · 4초 이내 | 재촉하듯 장난스럽게<br>Playfully hurrying you |
| `gemhwang-lobby_idle-2` | 곡 고르며 망설임 | 다 좋은 곡이야. 내가 장담해. | They're all good songs. I promise. | happy · 1 · normal · 4초 이내 | 자신만만하게<br>Self-assured |
| `gemhwang-lobby_idle-3` | 곡 고르며 망설임 | 눈 감고 찍어도 돼. 진짜로. | Close your eyes and point. Seriously. | teasing · 1 · normal · 4초 이내 | 속삭이듯 비밀 알려 주기<br>Like sharing a secret trick |
| `gemhwang-diff_easy-1` | 난이도 쉬움 | 쉬운 거? 에이, 몸풀기용이지? | Easy? Aw, that's just a warm-up, right? | teasing · 1 · normal · 4초 이내 | 놀리듯 끝을 올려<br>Teasing, ending up |
| `gemhwang-diff_normal-1` | 난이도 보통 | 보통! 딱 좋아, 가 보자. | Normal! Just right. Let's go. | happy · 1 · normal · 4초 이내 | 경쾌하게 고개 끄덕이듯<br>Peppy, like a nod |
| `gemhwang-diff_hard-1` | 난이도 어려움 | 어려움? 오호, 자신 있나 봐? | Hard? Ooh, feeling confident, are we? | teasing · 2 · normal · 4초 이내 | 눈썹 치켜세우듯<br>Like raising an eyebrow |
| `gemhwang-loading_tip-1` | 로딩 한마디 (복싱만) | 펀치는 팔 말고 허리로 돌려야 세게 나가! | Power comes from your hips, not just your arms! | happy · 1 · normal · 4초 이내 | 비밀 꿀팁 알려 주듯<br>Like a secret pro tip |
| `gemhwang-loading_tip-2` | 로딩 한마디 (복싱만) | 숨 참지 마. 칠 때마다 후, 하고 뱉어. | Don't hold your breath. Every punch, breathe out. Hoo! | happy · 1 · normal · 4초 이내 | 후 소리를 실제로 내며<br>Actually make the "hoo" sound |
| `gemhwang-loading_tip-3` | 로딩 한마디 | 물 챙겼지? 안 챙겼으면 지금 가져와! | Got water? If not, go grab some now! | teasing · 1 · normal · 4초 이내 | 엄마처럼 잔소리, 귀엽게<br>Nagging, but cute |
| `gemhwang-loading_tip-4` | 로딩 한마디 (복싱만) | 턱은 살짝 당겨. 그래야 멋있어 보여. | Tuck your chin a little. Looks way cooler. | teasing · 1 · normal · 4초 이내 | 멋 부리는 법 알려 주듯<br>Like a style tip |
| `gemhwang-loading_tip-5` | 로딩 한마디 | 발 붙이고 서 있지 마. 가볍게 리듬 타야 재밌지! | Stay light and bouncy, not flat-footed. It's more fun! | excited · 1 · normal · 4초 이내 | 리듬 타듯 들썩이며<br>Bopping along to a beat |
| `gemhwang-loading_tip-6` | 로딩 한마디 (소드만) | 드러난 쪽에서 원뿔 쪽으로! 반대로 베면 팅 튕겨! | From the open side toward the cone! Cut backwards and it bounces! | happy · 1 · normal · 4초 이내 | 팅을 소리 흉내 내듯 가볍게<br>Make "bounces" sound like the clang |
| `gemhwang-loading_tip-7` | 로딩 한마디 (소드만) | 타깃 색이랑 손 색, 맞춰야 베인다? | Match the target to your hand colour, or no cut! | teasing · 1 · normal · 4초 이내 | 끝을 올려 놀리듯<br>Rising, teasing ending |
| `gemhwang-loading_tip-8` | 로딩 한마디 (소드만) | 같은 방향만 하면 지루해. 왔다 갔다 베야 신나! | One direction gets boring. Back and forth is more fun! | excited · 1 · normal · 4초 이내 | 지루하잖아는 투덜, 뒤는 신나게<br>Grumble the first half, perk up after |
| `gemhwang-loading_tip-9` | 로딩 한마디 (소드만) | 팔 전체로 휘두르지 마. 손목이랑 팔뚝이면 충분해! | No full-arm swings. Wrist and forearm are plenty! | happy · 1 · normal · 4초 이내 | 알려 주듯 경쾌하게<br>Light, like sharing a trick |
| `gemhwang-loading_tip-10` | 로딩 한마디 (소드만) | 손잡이 꽉 쥐면 금방 지쳐. 가볍게, 팔꿈치도 말랑하게! | Squeeze the grip and you'll tire fast. Keep it light, elbows soft! | teasing · 1 · normal · 4초 이내 | 말랑하게를 귀엽게 늘이며<br>Stretch "soft" playfully |
| `gemhwang-loading_tip-11` | 로딩 한마디 (소드만) | 주변 넓게 비웠지? 팔 길이에 검 길이까지 더해서! | Cleared enough space? Arm length plus blade length! | happy · 1 · normal · 4초 이내 | 확인하듯 밝게<br>Bright, double-checking |
| `gemhwang-next_random-1` | 무작위 곡 | 고르기 힘들어? 내가 뽑아 줄게. 뭐가 나올까? | Can't decide? I'll draw one. What'll it be? | excited · 1 · normal · 4초 이내 | 뽑기 하듯 두근두근<br>Like a lucky draw, excited |
| `gemhwang-session_result-1` | 오늘 결과 보기 | 오늘 성적표 나왔다! 같이 볼까? | Today's report card is in! Wanna look? | happy · 2 · normal · 4초 이내 | 들뜬 목소리로<br>In an eager voice |
| `gemhwang-session_result-2` | 오늘 결과 보기 | 얼마나 빛났는지 확인해 봐! | Check out how bright you shined! | excited · 2 · normal · 4초 이내 | 자랑하듯 밝게<br>Bright, like showing off |
| `gemhwang-milestone-1` | 마일스톤 달성 | 해냈다! 역시 내가 잘 키웠지? | You did it! I raised you well, didn't I? | teasing · 2 · normal · 4초 이내 | 뿌듯해하며 뻐기기<br>Proud, showing off |
| `gemhwang-milestone-2` | 마일스톤 달성 | 오, 차곡차곡 늘어나네! 멋있다! | Ooh, it keeps growing! So cool! | happy · 2 · normal · 4초 이내 | 감탄하며 밝게<br>Bright admiration |
| `gemhwang-milestone-3` | 마일스톤 달성 | 이 정도면 프로 아니야? | Isn't this basically pro level? | teasing · 1 · normal · 4초 이내 | 능청스럽게 추켜세우기<br>Sly flattery |
| `gemhwang-milestone_big-1` | 등급 승급 | 등급 업! 이제 나랑 급이 비슷해졌네? | Rank up! Now you're almost at my level! | excited · 3 · normal · 4초 이내 | 기뻐하며 살짝 뻐기기<br>Delighted, a little smug |
| `gemhwang-signature-1` | 고유 개그 | 내가 코치라서 다행인 줄 알아. 진짜로. | You're lucky I'm your coach. For real. | teasing · 2 · normal · 4초 이내 | 잘난 척 최대로<br>Maximum swagger |
| `gemhwang-signature-2` | 고유 개그 | 반짝반짝 빛나는 건 나야. 너는… 두 번째! | I'm the one who sparkles. You're... a close second! | teasing · 2 · normal · 4초 이내 | 뜸 들였다가 선심 쓰듯<br>Pause, then generously concede |
| `gemhwang-signature-3` | 고유 개그 | 내 응원 받으면 다 잘돼. 아마도? 흐흥. | Everyone I cheer for does great. Probably? Heh. | teasing · 1 · normal · 4초 이내 | 자신만만하다 슬쩍 빼기<br>Confident, then slyly hedging |
| `gemhwang-mode_sword-1` | 듀얼 소드로 바꿈 (소드만) | 오, 검 들었어? 반짝반짝 베어 보자! | Ooh, blades? Let's slice and sparkle! | excited · 2 · fast · 4초 이내 | 반짝반짝에 웃음기 듬뿍<br>Lots of giggle on "sparkle" |
