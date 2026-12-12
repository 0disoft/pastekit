# PasteKit v0.21.0 붙여넣기 검증

2026-12-13, Linux 및 Playwright Chromium 160에서 [공통 Markdown 샘플](../../tests/compat/sample.md)을 범용·이메일·문서 프로필로 변환했다. 각 결과의 HTML과 일반 텍스트를 클립보드에 함께 기록하고, 로컬 브라우저에서 실행한 각 편집기에 Ctrl+V로 붙여넣었다. [비교 항목별 기록](../../tests/compat/results.json)은 편집 후의 DOM을 기준으로 한다.

| 편집기         | 제목·강조·링크·번호 목록 | 코드 블록·들여쓰기 | 표 데이터 2칸 유지 | 표 또는 셀의 테두리 지정 | 코드 내부 색상 지정 |
| -------------- | ------------------------ | ------------------ | ------------------ | ------------------------ | ------------------- |
| Quill 2.0.3    | 유지                     | 유지               | 유지               | 미검출                   | 미검출              |
| TinyMCE 8.11.1 | 유지                     | 유지               | 유지               | 이메일에서만 검출        | 미검출              |
| Trix 2.1.21    | 유지                     | 유지               | 텍스트만 유지      | 미검출                   | 미검출              |

모든 조합에서 샘플의 주요 본문 문자열이 남았다. Trix로 옮길 때는 표 구조가 사라지므로 표가 중요하면 HTML 파일로 저장한다. 코드 색상은 대상 편집기가 제거할 수 있다.

테두리는 첫 데이터 셀의 인라인 border 또는 상위 표의 border 속성을 확인했다. 구문 색상은 return 문이 포함된 코드 요소의 하위 인라인 color 지정을 확인했다. 화면에 그려진 픽셀이나 편집기 자체 스타일은 비교하지 않았다. Gmail, Word, Google Docs, DCInside의 새 프로필 동작과 게시 후 표시 결과는 검증 범위 밖이다.

## 재현

저장소 루트에서 실행한다. 편집기 의존성은 테스트 폴더에만 설치하며 앱에 포함되지 않는다.

```sh
bun install --frozen-lockfile
bun x playwright install chromium
(cd tests/compat && bun install --ignore-scripts --frozen-lockfile)
bun run test:compat
```

[비교 스크립트](../../tests/compat/verify.ts)는 브라우저의 네트워크 요청을 차단하고 로컬 편집기 파일을 사용한다. 출력의 대괄호에는 보존을 확인하지 못한 항목이 표시된다. 기준 기록과 차이가 있으면 명령이 실패한다. 편집기 버전이나 변환 정책을 바꿨을 때는 차이의 원인을 확인한 뒤 `bun run test:compat --record`로 갱신하고 변경된 기록을 재검토한다.

실제 앱의 클립보드 쓰기, 복사 차단 시 수동 선택과 재시도, HTML 다운로드, 다국어 안내는 `bun run test:e2e pastekit.spec.ts --project=chromium`에서 별도로 검사한다.
