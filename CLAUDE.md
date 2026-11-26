# CLAUDE.md

- 사용자가 "내 음악으로 게임 만들기·배포"를 부탁하면 [AGENTS.md](AGENTS.md)의 순서와 "하지 말 것"을 그대로 따른다.
- 음원과 `public/songs/`는 커밋하지 않는다. 개인 설정은 Git에서 제외된 `.local/config.json`에만 둔다. 비밀번호·토큰은 묻지 않는다.
- 게임과 스튜디오에서 사용자에게 보이는 문구는 한국어로 쓴다. 규칙과 숫자의 기준은 `docs/기획서.md`다.
- 코드를 고친 뒤 `npm run typecheck`와 `npm test`(바쁜 PC는 `npx vitest run --maxWorkers=2`)를 통과시킨다. 서버는 `npx vitest run --root server --maxWorkers=2`.
