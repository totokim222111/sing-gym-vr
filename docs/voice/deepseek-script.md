# 딥시크짱 (deepseek) 녹음 대본

> 이 파일은 `node tools/voice/build-sheets.mjs`가 만든 것입니다. 대사를 고칠 때는 `src/coach/voice/script/deepseek.json`을 고치고 다시 실행하세요.

## 목소리 설계

- 한국어: 20대 초반 여성. 중간보다 조금 높은 음높이, 부드럽고 따뜻한 음색에 숨이 살짝 섞인 소리. 느긋한 보통 속도. 기본 감정은 다정함(gentle)과 차분함(calm). 경고는 부드럽되 또렷하게, 칭찬은 진심으로 기뻐하며. 피할 것: 속삭임, 지나친 애교, 슬프거나 힘없이 들리는 톤.
- English: Young woman in her early twenties. Slightly above-middle pitch, soft and warm timbre with a little breath in it. Relaxed, unhurried pace. Default emotions are gentle and calm. Warnings stay soft but clear; praise sounds genuinely delighted. Avoid: whispering, excessive cuteness, sounding sad or weak.

전체 142줄 — 1순위 43줄, 2순위 59줄, 3순위 40줄. 1순위부터 녹음하세요.

## 1순위 — 먼저 녹음 (카운트, 경고, 콤보, 완주, 기본 인사)

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `deepseek-greet_first-1` | 처음 만남 | 반가워요. 운동하는 동안 옆에 있을게요. | Nice to meet you. I'll be right beside you while you train. | gentle · 1 · normal · 4초 이내 | 따뜻하게 미소 지으며<br>Warm, with a smile |
| `deepseek-greet_first-2` | 처음 만남 | 처음이죠? 긴장 풀고, 천천히 해 봐요. | First time? Relax, and let's take it slow. | gentle · 1 · slow · 4초 이내 | 안심시키듯 부드럽게<br>Soft and reassuring |
| `deepseek-greet_first-3` | 처음 만남 (소드만) | 검은 처음이죠? 천천히 같이 베어 봐요. | New to blades? Let's cut together, slowly. | gentle · 1 · normal · 4초 이내 | 다정하게, 긴장 풀어 주듯<br>Warm, putting you at ease |
| `deepseek-greet_return-1` | 다시 옴 | 또 와 줬네요. 정말 반가워요. | You came back. I'm really glad. | happy · 1 · normal · 4초 이내 | 진심으로 기뻐하며<br>Genuinely happy |
| `deepseek-greet_return-2` | 다시 옴 | 어서 와요. 오늘 몸은 좀 어때요? | Welcome back. How's your body feeling today? | gentle · 1 · normal · 4초 이내 | 안부 묻듯 다정하게<br>Kind, checking in |
| `deepseek-greet_return-3` | 다시 옴 | 오늘도 와 준 거, 그것만으로 멋져요. | Just showing up today is already wonderful. | gentle · 1 · normal · 4초 이내 | 다독이듯 따뜻하게<br>Warm and affirming |
| `deepseek-count_ready-1` | 카운트 준비 | 준비됐나요? | All set? | gentle · 1 · normal · 0.8초 이내 | 부드럽게 묻기<br>Softly asking |
| `deepseek-count_3-1` | 카운트 셋 | 셋… | Three... | gentle · 1 · normal · 0.8초 이내 | 부드럽게 늘이되 박자 안에<br>Soft and drawn, but on the beat |
| `deepseek-count_2-1` | 카운트 둘 | 둘… | Two... | gentle · 1 · normal · 0.8초 이내 | 앞과 같은 결로<br>Same feel as before |
| `deepseek-count_1-1` | 카운트 하나 | 하나… | One... | gentle · 2 · normal · 0.8초 이내 | 조금 더 또렷하게<br>A bit clearer |
| `deepseek-count_go-1` | 카운트 시작 | 출발해요! | Here we go! | happy · 2 · normal · 0.8초 이내 | 밝게 웃으며<br>Bright, smiling |
| `deepseek-combo_10-1` | 10콤보 | 십 콤보! 출발 좋아요. | Ten combo! Great start. | happy · 1 · normal · 1.8초 이내 | 다정하게 칭찬<br>Kind praise |
| `deepseek-combo_10-2` | 10콤보 | 좋아요, 그 느낌이에요. | Nice, that's the feeling. | happy · 1 · normal · 1.8초 이내 | 흐뭇하게<br>Pleased |
| `deepseek-combo_25-1` | 25콤보 | 이십오 콤보! 우와, 멋져요. | Twenty-five! Wow, amazing. | excited · 2 · fast · 1.8초 이내 | 진심으로 감탄<br>Genuine awe |
| `deepseek-combo_25-2` | 25콤보 | 리듬 잘 타고 있어요. | You're riding the rhythm so well. | happy · 1 · normal · 1.8초 이내 | 리듬 타듯 부드럽게<br>Soft and rhythmic |
| `deepseek-combo_50-1` | 50콤보 | 오십 콤보! 정말 대단해요. | Fifty! That's amazing. | excited · 2 · fast · 1.8초 이내 | 기뻐서 목소리가 올라감<br>Voice lifting with joy |
| `deepseek-combo_50-2` | 50콤보 | 우와, 계속 이어져요! | Wow, it just keeps going! | excited · 2 · normal · 1.8초 이내 | 신기해하며 밝게<br>Bright wonder |
| `deepseek-combo_100-1` | 100콤보 | 백 콤보… 저 감동했어요. | A hundred... I'm so moved. | excited · 2 · normal · 1.8초 이내 | 벅차서 숨을 고르며<br>Overwhelmed, catching her breath |
| `deepseek-combo_100-2` | 100콤보 | 믿기지 않아요! 꿈 같아요! | Can't believe it! Like a dream! | excited · 3 · fast · 1.8초 이내 | 기뻐서 환호<br>Joyful cheer |
| `deepseek-warn_squat-1` | 경고: 스쿼트 | 앉아요! | Squat down! | urgent · 2 · fast · 1초 이내 | 부드럽지만 또렷하게<br>Soft but clear |
| `deepseek-warn_squat-2` | 경고: 스쿼트 | 쪼그려 앉아요. | Sit down low. | urgent · 1 · fast · 1초 이내 | 차분하고 분명하게<br>Calm and distinct |
| `deepseek-warn_weave_left-1` | 경고: 위빙 왼쪽 | 숙여요, 왼쪽. | Duck to the left. | urgent · 2 · fast · 1초 이내 | 방향을 또렷하게<br>Clear on the direction |
| `deepseek-warn_weave_left-2` | 경고: 위빙 왼쪽 | 낮춰요, 왼쪽. | Low, to the left. | urgent · 1 · fast · 1초 이내 | 낮춰요를 낮은 음으로<br>"Low" on a lower pitch |
| `deepseek-warn_weave_right-1` | 경고: 위빙 오른쪽 | 숙여요, 오른쪽. | Duck to the right. | urgent · 2 · fast · 1초 이내 | 방향을 또렷하게<br>Clear on the direction |
| `deepseek-warn_weave_right-2` | 경고: 위빙 오른쪽 | 낮춰요, 오른쪽. | Low, to the right. | urgent · 1 · fast · 1초 이내 | 낮춰요를 낮은 음으로<br>"Low" on a lower pitch |
| `deepseek-warn_step_left-1` | 경고: 스텝 왼쪽 | 비켜요, 왼쪽. | Step aside, left. | urgent · 2 · fast · 1초 이내 | 부드럽지만 빠르게<br>Soft but quick |
| `deepseek-warn_step_left-2` | 경고: 스텝 왼쪽 | 왼쪽으로요. | To the left. | urgent · 1 · fast · 1초 이내 | 가볍게 손짓하듯<br>Like a light gesture |
| `deepseek-warn_step_right-1` | 경고: 스텝 오른쪽 | 비켜요, 오른쪽. | Step aside, right. | urgent · 2 · fast · 1초 이내 | 부드럽지만 빠르게<br>Soft but quick |
| `deepseek-warn_step_right-2` | 경고: 스텝 오른쪽 | 오른쪽으로요. | To the right. | urgent · 1 · fast · 1초 이내 | 가볍게 손짓하듯<br>Like a light gesture |
| `deepseek-warn_guard-1` | 경고: 가드 연타 (복싱만) | 막아요! | Block them! | urgent · 2 · fast · 1초 이내 | 또렷하고 단단하게<br>Clear and firm |
| `deepseek-warn_guard-2` | 경고: 가드 연타 (복싱만) | 두 손 올려요. | Both hands up. | urgent · 2 · fast · 1초 이내 | 빠르게, 다정함은 유지<br>Quick, still kind |
| `deepseek-warn_fast-1` | 경고: 빠른 구간 예고 | 빠르게 가요! | Faster now! | urgent · 2 · fast · 1초 이내 | 밝게 예고<br>Bright heads-up |
| `deepseek-warn_fast-2` | 경고: 빠른 구간 예고 | 조금 빨라져요. | A bit faster. | urgent · 1 · fast · 1초 이내 | 안심시키며 예고<br>Reassuring heads-up |
| `deepseek-warn_fast-3` | 경고: 빠른 구간 예고 (소드만) | 짧게 베어요! | Short cuts now! | urgent · 2 · fast · 1초 이내 | 부드럽지만 또렷하게<br>Soft but distinct |
| `deepseek-warn_fast-4` | 경고: 빠른 구간 예고 (소드만) | 왕복으로 가요! | Back and forth now! | urgent · 1 · fast · 1초 이내 | 다정하게 서두르며<br>Kindly hurrying |
| `deepseek-finish_s-1` | 완주 S 등급 | 제일 높은 등급이에요! 정말 멋졌어요. | The highest grade! That was wonderful. | excited · 3 · normal · 4초 이내 | 기뻐서 들뜬 목소리<br>Thrilled, glowing |
| `deepseek-finish_s-2` | 완주 S 등급 | 완벽했어요. 제가 다 뿌듯해요. | That was flawless. I'm so proud of you. | proud · 2 · normal · 4초 이내 | 벅찬 마음을 담아<br>Full of feeling |
| `deepseek-finish_a-1` | 완주 A 등급 | 정말 잘했어요. 최고 등급이 코앞이에요. | You did so well. The top rank is right there. | happy · 2 · normal · 4초 이내 | 칭찬하며 북돋기<br>Praise and encouragement |
| `deepseek-finish_a-2` | 완주 A 등급 | 멋진 판이었어요. 박수 보내요. | What a great run. Applause for you. | happy · 2 · normal · 4초 이내 | 박수 치듯 밝게<br>Bright, clapping |
| `deepseek-finish_b-1` | 완주 B 등급 | 수고했어요. 점점 좋아지고 있어요. | Good work. You're getting better and better. | gentle · 1 · normal · 4초 이내 | 따뜻하게 격려<br>Warm encouragement |
| `deepseek-finish_b-2` | 완주 B 등급 | 한 곡을 다 해낸 거, 정말 잘했어요. | You got through the whole song. Well done. | gentle · 1 · normal · 4초 이내 | 진심으로 칭찬<br>Sincere praise |
| `deepseek-finish_cd-1` | 완주 C·D 등급 | 괜찮아요. 오늘 움직인 것만으로 충분해요. | It's okay. Moving today is enough. | gentle · 1 · slow · 4초 이내 | 포근하게 감싸듯<br>Wrapping you in warmth |
| `deepseek-finish_cd-2` | 완주 C·D 등급 | 다음엔 더 편하게 할 수 있을 거예요. | Next time it'll feel easier. I promise. | gentle · 1 · normal · 4초 이내 | 믿음을 담아<br>Full of faith |

## 2순위 — 플레이 반응과 자주 나오는 안내

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `deepseek-setup_height-1` | 눈높이 측정 안내 | 어깨 펴고 편하게 서서, 앞을 바라봐요. 눈높이 잴게요. | Shoulders back, eyes ahead. Measuring your eye level. | gentle · 1 · normal · 4초 이내 | 차분하게 안내<br>Calm guidance |
| `deepseek-setup_done-1` | 측정 끝 | 다 됐어요. 딱 좋은 높이예요. | All done. The height's just right. | happy · 1 · normal · 4초 이내 | 기분 좋게<br>Pleased |
| `deepseek-song_pick-1` | 곡 고름 | 좋아요, 저 그 곡 좋아해요. | Nice, I love that one. | happy · 2 · normal · 4초 이내 | 반가워서 밝게<br>Brightly delighted |
| `deepseek-song_pick-2` | 곡 고름 | 그 곡이네요. 같이 즐겨 봐요. | That one, huh? Let's enjoy it together. | happy · 1 · normal · 4초 이내 | 설레듯 부드럽게<br>Softly excited |
| `deepseek-song_pick-3` | 곡 고름 | 잘 골랐어요. 신나게 해 봐요. | Lovely pick. Let's have fun with it. | happy · 1 · normal · 4초 이내 | 응원하듯 밝게<br>Bright, encouraging |
| `deepseek-perfect_streak-1` | 퍼펙트 연속 | 계속 완벽해요. 예뻐요. | Perfect again. Lovely. | happy · 1 · normal · 1.8초 이내 | 감탄하며 부드럽게<br>Soft admiration |
| `deepseek-perfect_streak-2` | 퍼펙트 연속 | 손이 음악을 타고 있어요. | Your hands ride the music. | happy · 1 · normal · 1.8초 이내 | 노래하듯 부드럽게<br>Soft, almost sung |
| `deepseek-perfect_streak-3` | 퍼펙트 연속 | 와, 하나도 안 흔들려요. | Wow, not a single wobble. | happy · 2 · normal · 1.8초 이내 | 놀라며 밝게<br>Brightly surprised |
| `deepseek-perfect_streak-4` | 퍼펙트 연속 (소드만) | 방향까지 완벽해요. | Angles, too. So lovely. | happy · 1 · normal · 1.8초 이내 | 미소 지으며<br>Smiling |
| `deepseek-halfway-1` | 곡 절반 | 중간이에요. 좋아요. | Halfway. Lovely work. | calm · 1 · normal · 1.8초 이내 | 같이 숨 쉬듯<br>As if breathing with you |
| `deepseek-halfway-2` | 곡 절반 | 숨 크게 쉬고, 이대로요. | Big breath. Just like this. | gentle · 1 · normal · 1.8초 이내 | 믿음을 담아<br>Full of trust |
| `deepseek-last_spurt-1` | 막판 스퍼트 | 거의 끝! 조금만 더요. | So close. Just a bit more. | gentle · 2 · normal · 1.8초 이내 | 손잡아 끌듯 다정하게<br>Kind, like holding your hand |
| `deepseek-last_spurt-2` | 막판 스퍼트 | 마지막이에요. 같이요. | Last part. Together now. | happy · 2 · normal · 1.8초 이내 | 힘을 실어 밝게<br>Bright, with some force |
| `deepseek-last_spurt-3` | 막판 스퍼트 | 힘들죠? 잘하고 있어요. | Tough, right? You're doing well. | gentle · 2 · normal · 1.8초 이내 | 공감하며 북돋기<br>Empathetic boost |
| `deepseek-last_spurt-4` | 막판 스퍼트 (소드만) | 끝까지 같이 베어요. | To the end, together. | gentle · 2 · normal · 1.8초 이내 | 응원하듯 따뜻하게<br>Warm encouragement |
| `deepseek-chorus-1` | 빠른 구간 진입 | 빨라졌죠? 리듬만 봐요. | Picking up, right? Just flow. | calm · 1 · normal · 1.8초 이내 | 침착하게 안심시키듯<br>Calm, steadying |
| `deepseek-chorus-2` | 빠른 구간 진입 | 후렴이에요. 즐겨요! | Chorus! Enjoy it! | happy · 1 · normal · 1.8초 이내 | 즐겁게 흘러가듯<br>Flowing, enjoying it |
| `deepseek-chorus-3` | 빠른 구간 진입 (소드만) | 왕복으로 흘려 봐요. | Let it flow, back and forth. | calm · 1 · normal · 1.8초 이내 | 리듬에 맞춰 부드럽게<br>Soft, with the rhythm |
| `deepseek-praise_section-1` | 어려운 구간 통과 | 힘든 구간, 잘 넘겼어요. | You got through the hard part. | proud · 1 · normal · 1.8초 이내 | 뿌듯하게<br>Proud |
| `deepseek-praise_section-2` | 어려운 구간 통과 | 방금 정말 멋졌어요. | That was really cool just now. | happy · 2 · normal · 1.8초 이내 | 반짝이는 목소리로<br>Glowing voice |
| `deepseek-praise_section-3` | 어려운 구간 통과 | 와, 거기를 해냈네요! | Wow, you made it through that! | excited · 2 · fast · 1.8초 이내 | 기뻐서 높아지는 목소리<br>Rising with joy |
| `deepseek-praise_section-4` | 어려운 구간 통과 (소드만) | 그 빠른 데를 다 베었네요! | All of that fast part, cut! | excited · 2 · fast · 1.8초 이내 | 진심으로 기뻐하며<br>Genuinely delighted |
| `deepseek-praise_guard-1` | 가드 전부 막음 (복싱만) | 다 막았어요! 든든해요. | All blocked! So steady. | proud · 1 · normal · 1.8초 이내 | 안심한 듯 기쁘게<br>Relieved and happy |
| `deepseek-praise_guard-2` | 가드 전부 막음 (복싱만) | 두 손 잘 올렸어요. | Hands up the whole way. Nice. | happy · 1 · normal · 1.8초 이내 | 칭찬 스티커 붙여 주듯<br>Like giving a gold star |
| `deepseek-praise_power-1` | 강타 (복싱만) | 정말 힘찬 펀치예요! | Such a powerful punch! | excited · 2 · fast · 1.8초 이내 | 놀라서 밝게<br>Surprised and bright |
| `deepseek-praise_power-2` | 강타 (복싱만) | 멋진 한 방이었어요. | That was a great shot. | happy · 1 · normal · 1.8초 이내 | 따뜻하게 감탄<br>Warm admiration |
| `deepseek-praise_power-3` | 강타 (소드만) | 와, 빠른 베기예요! | Wow, a fast cut! | excited · 2 · fast · 1.8초 이내 | 반짝이며 기뻐하듯<br>Bright and happy |
| `deepseek-praise_power-4` | 강타 (소드만) | 멋지게 갈랐어요. | Lovely, clean cut. | happy · 1 · normal · 1.8초 이내 | 따뜻하게 칭찬<br>Warm praise |
| `deepseek-praise_power-5` | 강타 (소드만) | 슥, 하고 깔끔했어요! | Swish! So clean! | happy · 2 · normal · 1.8초 이내 | 슥을 소리처럼 가볍게<br>Make "swish" a light sound |
| `deepseek-praise_power-6` | 강타 (소드만) | 바람처럼 지나갔어요. | Like a breeze passing through. | happy · 1 · normal · 1.8초 이내 | 감탄하며 부드럽게<br>Soft admiration |
| `deepseek-miss_streak-1` | 연속 실수 달래기 | 괜찮아요, 숨부터 골라요. | It's okay. Breathe first. | gentle · 1 · normal · 1.8초 이내 | 숨을 섞어 낮게, 끝을 내리며<br>Low with breath, ending down |
| `deepseek-miss_streak-2` | 연속 실수 달래기 | 놓쳐도 돼요. 다음 거요. | No worries. Look ahead. | gentle · 1 · normal · 1.8초 이내 | 다독이듯<br>Soothing |
| `deepseek-miss_streak-3` | 연속 실수 달래기 | 저 여기 있어요. 다시요. | I'm right here. Try again. | gentle · 1 · normal · 1.8초 이내 | 곁을 지키듯 따뜻하게<br>Warm, staying by your side |
| `deepseek-miss_streak-4` | 연속 실수 달래기 (소드만) | 드러난 쪽부터 봐요. | Look at the open side first. | gentle · 1 · normal · 1.8초 이내 | 다독이듯 천천히<br>Soothing and slow |
| `deepseek-miss_streak-5` | 연속 실수 달래기 (소드만) | 손 색만 맞추면 돼요. | Just match the hand colour. | gentle · 1 · normal · 1.8초 이내 | 괜찮다는 듯 부드럽게<br>Softly, as if it is no big deal |
| `deepseek-miss_streak-6` | 연속 실수 달래기 (소드만) | 힘 빼고, 손목만 살짝요. | Relax, just a little wrist. | calm · 1 · normal · 1.8초 이내 | 숨을 고르게 하듯<br>Evenly, like steadying a breath |
| `deepseek-idle_check-1` | 움직임 멈춤 | 괜찮아요? 어디 아파요? | Are you hurt anywhere? | gentle · 1 · normal · 1.8초 이내 | 진심으로 걱정하며<br>Genuinely concerned |
| `deepseek-idle_check-2` | 움직임 멈춤 | 기다릴게요. 천천히요. | I'll wait. Take your time. | gentle · 1 · normal · 1.8초 이내 | 기다려 주듯 느긋하게<br>Patient, unhurried |
| `deepseek-pause-1` | 일시정지 | 쉬어 가요. 숨이 편해질 때까지요. | Let's rest. Until your breathing settles. | calm · 1 · slow · 4초 이내 | 느리고 포근하게<br>Slow and cozy |
| `deepseek-pause-2` | 일시정지 | 잘 멈췄어요. 몸 말을 듣는 게 제일 중요해요. | Good call stopping. Listening to your body matters most. | gentle · 1 · normal · 4초 이내 | 칭찬하듯 부드럽게<br>Soft, approving |
| `deepseek-resume-1` | 재개 | 숨 돌렸어요? 살살 가요. | Caught your breath? Gently now. | gentle · 1 · normal · 1.8초 이내 | 부드럽게 권하며<br>Soft invitation |
| `deepseek-resume-2` | 재개 | 준비됐으면 같이 가요. | Ready when you are. | gentle · 1 · normal · 1.8초 이내 | 손 내밀듯 다정하게<br>Kind, offering a hand |
| `deepseek-resume-3` | 재개 (소드만) | 검 들고, 천천히 다시 가요. | Swords up, and we'll ease back in. | gentle · 1 · normal · 1.8초 이내 | 천천히 이끌듯<br>Leading gently |
| `deepseek-new_record-1` | 신기록 | 우와, 기록을 넘었어요! 축하해요! | Wow, you beat your record! Congrats! | excited · 3 · fast · 4초 이내 | 기뻐서 환호<br>Joyful cheer |
| `deepseek-new_record-2` | 신기록 | 예전의 나를 이겼네요. 멋져요. | You beat your past self. Amazing. | proud · 2 · normal · 4초 이내 | 뿌듯하게<br>Proud |
| `deepseek-full_combo-1` | 풀콤보 | 풀콤보예요! 눈물 날 것 같아요. | Full combo! I think I might cry. | excited · 3 · normal · 4초 이내 | 감격해서 살짝 떨리게<br>Moved, a slight tremble |
| `deepseek-full_combo-2` | 풀콤보 | 처음부터 끝까지 완벽했어요. | Perfect from start to finish. | proud · 3 · normal · 4초 이내 | 또박또박 감탄하며<br>Clear, full of awe |
| `deepseek-next_song-1` | 다음 곡 권유 | 조금 더 할래요? 힘들면 쉬어도 돼요. | Want to keep going? It's okay to rest if you're tired. | gentle · 1 · normal · 4초 이내 | 강요 없이 부드럽게<br>Soft, no pressure |
| `deepseek-next_song-2` | 다음 곡 권유 | 다음 곡도 같이 해요. | Let's do the next song together, too. | happy · 1 · normal · 4초 이내 | 밝게 권하며<br>Bright invitation |
| `deepseek-next_song-3` | 다음 곡 권유 | 몸 괜찮으면, 하나만 더 해요. | If your body feels okay, just one more. | gentle · 1 · normal · 4초 이내 | 살피듯 다정하게<br>Kind, checking in |
| `deepseek-water_break-1` | 물 마시기 권유 | 물 한 모금 마셔요. 몸이 고마워할 거예요. | Have a sip of water. Your body will thank you. | gentle · 1 · normal · 4초 이내 | 살뜰하게 챙기듯<br>Caring |
| `deepseek-water_break-2` | 물 마시기 권유 | 잠깐 물 마시고 와요. 저 여기서 기다릴게요. | Go grab some water. I'll wait right here. | gentle · 1 · normal · 4초 이내 | 느긋하게<br>Unhurried |
| `deepseek-water_break-3` | 물 마시기 권유 (소드만) | 검은 잠깐 내려 두고, 물 한 모금 마셔요. | Set the blades down a moment and have a sip. | gentle · 1 · normal · 4초 이내 | 다정하게 권하듯<br>A kind suggestion |
| `deepseek-goodbye-1` | 종료 인사 | 오늘도 고마웠어요. 푹 쉬어요. | Thank you for today. Rest well. | gentle · 1 · slow · 4초 이내 | 포근하게 배웅<br>Cozy farewell |
| `deepseek-goodbye-2` | 종료 인사 | 또 만나요. 기다리고 있을게요. | See you again. I'll be waiting. | gentle · 1 · normal · 4초 이내 | 아쉬움 담아 다정하게<br>Kind, a bit wistful |
| `deepseek-goodbye-3` | 종료 인사 | 내일 몸이 뻐근하면, 가볍게 풀어 줘요. 안녕. | If you're sore tomorrow, loosen up gently. Bye. | gentle · 1 · normal · 4초 이내 | 걱정 섞어 따뜻하게<br>Warm, a little worried |
| `deepseek-goodbye-4` | 종료 인사 (소드만) | 손목 살살 풀어 주고 자요. 또 만나요. | Loosen your wrists before bed. See you again. | gentle · 1 · slow · 4초 이내 | 따뜻하게, 천천히 인사<br>Warm, slow goodbye |
| `deepseek-sword_direction-1` | 소드: 방향 틀림 반복 (소드만) | 드러난 쪽에서 베어 봐요. | Try from the open side. | gentle · 1 · normal · 1.8초 이내 | 탓하지 않고 다정하게<br>Kind, never blaming |
| `deepseek-sword_direction-2` | 소드: 방향 틀림 반복 (소드만) | 꼭짓점 쪽으로 베면 돼요. | Just cut toward the tip. | gentle · 1 · normal · 1.8초 이내 | 부드럽고 또렷하게<br>Soft yet clear |

## 3순위 — 나머지

| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |
|---|---|---|---|---|---|
| `deepseek-greet_morning-1` | 아침 인사 | 좋은 아침이에요. 기지개 한 번 켜고 시작해요. | Good morning. Let's have a big stretch, then begin. | gentle · 1 · slow · 4초 이내 | 아침 햇살처럼 부드럽게<br>Soft as morning light |
| `deepseek-greet_day-1` | 낮 인사 | 오후예요. 잠깐 몸 움직이면 머리가 맑아질 거예요. | Afternoon. Moving a little will clear your head. | gentle · 1 · normal · 4초 이내 | 산뜻하게 권하듯<br>Fresh, gentle suggestion |
| `deepseek-greet_day-2` | 낮 인사 (소드만) | 낮이네요. 검 몇 번 휘두르면 기분이 맑아질 거예요. | Midday. A few swings will brighten your mood. | gentle · 1 · normal · 4초 이내 | 부드럽게 권하듯<br>Softly suggesting |
| `deepseek-greet_day-3` | 낮 인사 (소드만) | 점심 먹고 나른하죠? 살살 베면서 깨워 봐요. | Drowsy after lunch? Let's wake up with gentle cuts. | gentle · 1 · normal · 4초 이내 | 느긋하게, 미소 띠며<br>Unhurried, smiling |
| `deepseek-greet_evening-1` | 저녁 인사 | 오늘 하루도 고생 많았어요. 가볍게 풀고 가요. | You worked hard today. Let's loosen up a little. | gentle · 1 · slow · 4초 이내 | 위로하듯 포근하게<br>Comforting and cozy |
| `deepseek-greet_evening-2` | 저녁 인사 (소드만) | 저녁이에요. 오늘 무거웠던 건 여기서 베고 가요. | Evening. Leave today's weight here, cut away. | gentle · 1 · slow · 4초 이내 | 따뜻하게, 천천히<br>Warm and slow |
| `deepseek-greet_evening-3` | 저녁 인사 (소드만) | 하루 수고했어요. 가볍게 검 들고 풀어 봐요. | Good work today. Let's unwind with light swings. | gentle · 1 · normal · 4초 이내 | 다독이듯 부드럽게<br>Soothing and soft |
| `deepseek-greet_night-1` | 밤 인사 | 밤이 깊었네요. 무리하지 말고, 한두 곡만 해요. | It's late. Don't overdo it, just a song or two. | gentle · 1 · slow · 4초 이내 | 조용히 걱정하며<br>Quietly concerned |
| `deepseek-greet_streak-1` | 연속 출석 | 계속 와 주고 있네요. 고마워요. | You keep coming back. Thank you. | proud · 1 · normal · 4초 이내 | 감탄하며 따뜻하게<br>Warm admiration |
| `deepseek-greet_streak-2` | 연속 출석 | 꾸준히 하는 모습, 제가 다 봤어요. | I've seen how steady you've been. | proud · 1 · normal · 4초 이내 | 뿌듯하게, 조금 자랑스럽게<br>Proud of you |
| `deepseek-greet_longtime-1` | 오랜만에 옴 | 오랜만이에요. 다시 와 줘서 고마워요. | It's been a while. Thank you for coming back. | gentle · 1 · normal · 4초 이내 | 반가움을 담아 부드럽게<br>Soft, full of welcome |
| `deepseek-greet_longtime-2` | 오랜만에 옴 | 보고 싶었어요. 몸이 놀라지 않게 살살 해요. | I missed you. Let's go easy so your body isn't startled. | gentle · 1 · slow · 4초 이내 | 포근하게<br>Cozy and warm |
| `deepseek-lobby_idle-1` | 곡 고르며 망설임 | 마음 가는 곡으로 골라요. | Pick whichever song speaks to you. | gentle · 1 · normal · 4초 이내 | 느긋하게<br>Unhurried |
| `deepseek-lobby_idle-2` | 곡 고르며 망설임 | 오늘 기분에 맞는 곡, 같이 찾아봐요. | Let's find a song that fits your mood today. | gentle · 1 · normal · 4초 이내 | 함께 고르듯 다정하게<br>Kind, choosing together |
| `deepseek-lobby_idle-3` | 곡 고르며 망설임 | 고민되면 쉬운 곡부터 해도 좋아요. | If you can't decide, an easy one is a fine start. | gentle · 1 · normal · 4초 이내 | 부담 덜어 주듯<br>Taking the pressure off |
| `deepseek-diff_easy-1` | 난이도 쉬움 | 쉬움이요. 부담 없이 시작해요. | Easy mode. A gentle way to start. | gentle · 1 · normal · 4초 이내 | 편안하게<br>Comfortable |
| `deepseek-diff_normal-1` | 난이도 보통 | 보통이요. 할 수 있어요, 같이 해요. | Normal. You can do it. Let's go together. | happy · 1 · normal · 4초 이내 | 믿어 주듯 따뜻하게<br>Warm, believing in you |
| `deepseek-diff_hard-1` | 난이도 어려움 | 어려움이요? 힘들면 언제든 멈춰도 돼요. | Hard? You can stop anytime if it's too much. | gentle · 1 · normal · 4초 이내 | 응원하며 걱정 한 스푼<br>Supportive, with a little worry |
| `deepseek-loading_tip-1` | 로딩 한마디 (복싱만) | 어깨에 힘 빼고, 주먹은 가볍게 쥐어요. | Relax your shoulders and keep your fists light. | gentle · 1 · slow · 4초 이내 | 긴장을 풀어 주듯<br>Easing tension |
| `deepseek-loading_tip-2` | 로딩 한마디 (복싱만) | 숨은 코로 들이쉬고, 칠 때 입으로 내쉬어요. | Breathe in through your nose, out through your mouth as you punch. | calm · 1 · slow · 4초 이내 | 호흡에 맞춰 천천히<br>Slowly, matching the breath |
| `deepseek-loading_tip-3` | 로딩 한마디 | 물 한 컵 옆에 두면 마음이 편해요. | A cup of water nearby puts your mind at ease. | gentle · 1 · normal · 4초 이내 | 살뜰하게 챙기듯<br>Caring |
| `deepseek-loading_tip-4` | 로딩 한마디 | 땀이 나면 잠깐 닦고 해도 괜찮아요. | If you get sweaty, it's fine to pause and wipe off. | gentle · 1 · normal · 4초 이내 | 편하게 허락하듯<br>Easy reassurance |
| `deepseek-loading_tip-5` | 로딩 한마디 | 허리는 곧게, 시선은 앞으로 두면 덜 지쳐요. | Back straight and eyes forward, and you'll tire less. | calm · 1 · normal · 4초 이내 | 차분하게 알려 주듯<br>Calm pointer |
| `deepseek-loading_tip-6` | 로딩 한마디 (소드만) | 구체가 드러난 쪽에서, 원뿔 쪽으로 베면 돼요. | Cut from the side where the sphere shows, toward the cone. | gentle · 1 · normal · 4초 이내 | 천천히 알려 주듯<br>Gently explaining |
| `deepseek-loading_tip-7` | 로딩 한마디 (소드만) | 타깃이 빛나는 색을 보면, 어느 손인지 알 수 있어요. | The target's glow tells you which hand to use. | calm · 1 · normal · 4초 이내 | 차분하게 알려 주듯<br>Calmly sharing |
| `deepseek-loading_tip-8` | 로딩 한마디 (소드만) | 같은 방향만 되풀이하기보다, 왕복으로 베면 훨씬 편해요. | Instead of one direction, back and forth feels smoother. | gentle · 1 · normal · 4초 이내 | 편해요에 미소 담아<br>Smile on "smoother" |
| `deepseek-loading_tip-9` | 로딩 한마디 (소드만) | 크게 안 휘둘러도 돼요. 손목이랑 팔뚝이면 충분해요. | No need for big swings. Wrist and forearm are enough. | calm · 1 · normal · 4초 이내 | 안심시키듯 부드럽게<br>Reassuring and soft |
| `deepseek-loading_tip-10` | 로딩 한마디 (소드만) | 손잡이는 가볍게 쥐고, 팔꿈치는 살짝 굽혀 둬요. | Hold the grip lightly and keep your elbows a little bent. | gentle · 1 · slow · 4초 이내 | 느긋하게, 숨을 섞어<br>Unhurried, a little breathy |
| `deepseek-loading_tip-11` | 로딩 한마디 (소드만) | 주변을 넓게 비워 둬요. 팔 길이에 검 길이까지요. | Keep a wide space clear. Your arm plus the blade's length. | calm · 1 · normal · 4초 이내 | 걱정하듯 또렷하게<br>Clear, with gentle concern |
| `deepseek-next_random-1` | 무작위 곡 | 오늘은 운에 맡겨 볼까요? 아무 곡이나요. | Shall we leave it to luck today? Any song at all. | happy · 1 · normal · 4초 이내 | 설레듯 장난스럽게<br>Excited, a little playful |
| `deepseek-session_result-1` | 오늘 결과 보기 | 오늘 한 운동, 같이 봐요. | Let's look at today's workout together. | gentle · 1 · normal · 4초 이내 | 나란히 앉아 보듯<br>Like sitting side by side |
| `deepseek-session_result-2` | 오늘 결과 보기 | 열심히 한 만큼 쌓였어요. 확인해 봐요. | Everything you did added up. Take a look. | proud · 1 · normal · 4초 이내 | 뿌듯하게<br>Proud |
| `deepseek-milestone-1` | 마일스톤 달성 | 축하해요! 또 한 걸음 왔어요. | Congratulations! Another step forward. | proud · 2 · normal · 4초 이내 | 진심으로 축하<br>Heartfelt congratulations |
| `deepseek-milestone-2` | 마일스톤 달성 | 작은 하루하루가 모여 여기까지 왔어요. | All those little days brought you here. | proud · 1 · normal · 4초 이내 | 감회 어리게<br>Reflective, moved |
| `deepseek-milestone-3` | 마일스톤 달성 | 저도 기뻐요. 함께해서 좋아요. | I'm happy too. I love doing this together. | happy · 1 · normal · 4초 이내 | 수줍게 웃으며<br>Shy smile |
| `deepseek-milestone_big-1` | 등급 승급 | 등급이 올랐어요! 오늘은 꼭 자신을 칭찬해 주세요. | You ranked up! Make sure you praise yourself today. | proud · 2 · normal · 4초 이내 | 기쁨 가득, 당부하듯<br>Joyful, with a gentle request |
| `deepseek-signature-1` | 고유 개그 | 들이쉬고… 내쉬고… 아, 저도 편해졌어요. | Breathe in... and out... Oh, I feel calmer too. | calm · 1 · slow · 4초 이내 | 실제 호흡 박자에 맞춰<br>Timed to a real breath |
| `deepseek-signature-2` | 고유 개그 | 응원을 너무 열심히 해서, 제 목이 다 쉬었어요. | I cheered so hard, my voice is going hoarse. | happy · 1 · normal · 4초 이내 | 살짝 쉰 척 웃으며<br>Laughing, faking a hoarse voice |
| `deepseek-signature-3` | 고유 개그 | 물 마셨어요? 아, 제가 또 물어봤죠. 걱정돼서요. | Had water? Oh, I asked again. I just worry. | gentle · 1 · normal · 4초 이내 | 머쓱하게 웃으며<br>Sheepish smile |
| `deepseek-mode_sword-1` | 듀얼 소드로 바꿈 (소드만) | 검으로 바꿨네요. 천천히 같이 익혀 봐요. | You picked the blades. Let's learn them together, slowly. | gentle · 1 · normal · 4초 이내 | 반갑게, 다정하게<br>Glad and warm |
