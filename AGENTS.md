# Fluffy Archive에서 작업하기

[README](README.md)에서 기능을, [개발 안내](DEVELOPMENT.md)에서 원본 위치·실행 명령·테스트·PR 절차를 확인하세요. 화면과 에셋 작업은 [디자인](DESIGN.md), 일정 변경은 [일정 데이터 규칙](site/calendar.README.md)을 함께 읽습니다.

- 작업을 시작할 때와 PR 직전에 `git fetch origin`과 `gh pr list --repo Pasame/fluffy-archive --state open`을 실행합니다. 관련 PR에서 같은 항목이나 공통 데이터 형식을 바꿀 때 조율합니다. 한 파일 안의 서로 다른 항목은 병행할 수 있습니다.
- 기존 로컬 변경을 보존하고 최신 `origin/main`에서 전용 `codex/<주제>` 브랜치를 만듭니다. 생성물은 원본에서 빌드하고, 해당 산출물도 같은 PR에 포함합니다.
- 기능·경로·데이터 형식·검증 방법이 바뀌면 같은 PR에서 해당 Markdown을 갱신합니다. 새 에이전트가 문서의 명령으로 실행하고 원본과 테스트를 찾을 수 있는지 확인합니다.
- 머지 요청을 받으면 한 건씩 진행합니다. 다음 PR에 갱신된 `origin/main`을 반영해 양쪽 변경을 확인하고, 다시 빌드·테스트한 뒤 최신 CI 결과를 확인합니다.
