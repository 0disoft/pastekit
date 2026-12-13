# PasteKit v1.10.0

## 배포 기준

v1.10.0 출시 당시에는 패키지 이름과 GitHub Pages 경로에 `dc-code-paste`를 사용했습니다. 현재 패키지 이름은 `pastekit`, 기본 경로는 `/pastekit/`입니다. 기존 저장 키와 `/legacy/` 편집기 경로도 유지합니다.

## 코드 줄 표시

편집기의 강조·추가·삭제 줄과 Markdown 가져오기가 같은 범위 표기법을 사용합니다. 입력은 1번부터 10,000번 줄까지 받습니다. 저장된 표시가 겹칠 때는 삭제, 추가, 강조 순으로 적용하고 직접 변경한 표시를 우선합니다. Markdown 가져오기는 기존처럼 장식용 줄을 제외하며 정확한 범위를 지정한 내보내기 파일은 해당 범위를 유지합니다.

Fairy C는 공식 JSON 문법을 불러오는 TypeScript 모듈이 지연 로딩 진입점입니다. Markdown 내보내기와 다시 가져오기 단계에서는 문법을 요청하지 않고 HTML을 만들 때 Fairy C와 Brownie C를 함께 불러오는지 확인합니다.

## 새 체크아웃 검증

`package.json`에 지정된 Bun 버전에서 실행합니다. 브라우저 검증에는 Playwright 브라우저와 시스템 라이브러리가 필요합니다.

```sh
bun install --frozen-lockfile
bun run check
bun run i18n:types
git diff --exit-code -- src/generated.d.ts
bun run typecheck:go
bun run lint
bun run format:check
bun run test --run
(cd tests/compat && bun install --ignore-scripts --frozen-lockfile)
bun run test:compat
bun run test:e2e
BASE_PATH=/pastekit bun run build
bun run test:pages
```

브라우저 검증 전에는 기존 미리보기 서버를 종료해 새 빌드를 확인합니다. 성능 검사는 [CI 워크플로](../../.github/workflows/ci.yml)의 루트 경로 빌드를 사용합니다.
