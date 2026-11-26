# Chatterbox 코치 음성

[Chatterbox Multilingual V3](https://github.com/resemble-ai/chatterbox)를 프로젝트의 `.local/voice-chatterbox/venv`에서 CPU로 실행합니다. 모델은 `.local/voice-chatterbox/model`에 있습니다. 코치별 참조 WAV는 검증한 MiniMax H3 여성 음성의 첫인사와 10콤보 대사로 만들었으며 `.local/voice-chatterbox/references-h3-female`에 저장했습니다.

ComfyUI에서 `workflow.json`을 로드하면 `VR Gym Chatterbox TTS`가 대사를 합성하고 `Save Audio (MP3)`가 결과를 저장합니다. `coach`를 선택하면 고정 참조 WAV가 적용됩니다. 다른 참조를 쓰려면 `Load Audio`를 `reference_audio`에 연결하세요. `max_sec`는 목표 길이이며 `0`을 입력하면 길이 목표 없이 재생 속도만 적용합니다.

ComfyUI는 설치 폴더의 `custom_nodes`에서 커스텀 노드를 읽습니다. 여기에 등록한 `my_vr_gym_chatterbox` 정션은 이 프로젝트의 `docs/voice/chatterbox`를 가리킵니다. 서버는 다음 시작 시 노드를 읽습니다.

프로젝트 루트에서 아래 명령으로 샘플을 다시 만들 수 있습니다. 기존 결과가 있는 대사는 건너뜁니다.

```powershell
& ./.local/voice-chatterbox/venv/Scripts/python.exe ./docs/voice/chatterbox/worker.py samples --output ./.local/voice-chatterbox/regenerated
```

샘플 생성기는 `lines-ko.csv`에서 첫인사와 10콤보, 스쿼트 경고를 코치당 한 줄씩 골라 합성합니다. 젬짱과 그록짱의 스쿼트 경고는 각각 두 번째 대사를 사용합니다. Chatterbox 비교용 WAV는 로컬 작업용이며, 게임은 H3 음성이 설치된 `public/voice/ko`를 읽습니다.
