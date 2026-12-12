# PasteKit v1.12.0

## 복사 전 확인

텍스트 중심으로 변환하면 주소를 실제로 덧붙인 링크 수를 안내합니다. 예를 들어 `<https://example.org/> [문서](https://example.org/)`에서 첫 링크는 이미 주소가 보이므로 두 번째 링크만 집계합니다. 표와 인용 안의 링크도 같은 방식으로 셉니다.

변환 중 바뀐 표, 단색 코드, 들여쓰기 보호, 굵게 표시한 제목, 기호로 표시한 목록과 인용은 **변환 단계**에 표시합니다. 코드 색상이나 표 테두리가 붙여넣는 앱에서 사라질 가능성은 따로 안내합니다. 실제 손실은 대상 편집기에서 다시 복사한 결과를 비교해야 확인할 수 있습니다.

## 대상 등록과 검증

[출력 대상 레지스트리](../../src/lib/converter/destinations.ts)의 `registry`가 선택 메뉴 순서, 최근 대상 검증, 비교 화면의 이름과 변환 정책을 결정합니다. 선택한 대상 두 개의 ID만 기존 `pastekit.recentProfiles` 키에 유지합니다.

| ID                         | 분류        | 검증 범위                     |
| -------------------------- | ----------- | ----------------------------- |
| universal, email, document | 범용        | 로컬 편집기 부분 검증         |
| portable                   | 텍스트 중심 | 로컬 편집기 부분 검증         |
| gmail, googleDocs, word    | 서비스별    | 실험용, 실제 서비스 검증 대기 |

1. 기존 스타일과 동작을 재사용할 때는 레지스트리에 고유 ID, 분류, 검증 상태, 도움말 키, 본문 스타일, 스타일 이름과 변환 방식을 등록합니다. 이름 키는 `app:` 뒤에 ID를 붙여 만듭니다. 네 언어의 `app.json`에 이름과 도움말을 추가합니다.
2. 새 스타일이나 변환 방식이 필요하면 [profiles.ts](../../src/lib/converter/profiles.ts)의 `presentation` 또는 `behaviors`를 확장합니다. 세부 CSS와 HTML 속성은 변환 모듈을 불러올 때 로드합니다.
3. [정책 테스트](../../tests/unit/pastekit-policy.test.ts)에서 메뉴 순서, 검증 상태, HTML·텍스트·표·조각 위치의 기존 출력 해시를 확인합니다. [호환성 검사](../../tests/compat/verify.ts)에서 로컬 편집기별 결과를 확인합니다. 실제 서비스 검증 전에는 실험용 표시를 유지합니다.

## 변환 계약

`contractVersion: 1`을 유지합니다. [ConversionReport와 ConversionResult](../../src/lib/converter/types.ts)의 선택 필드 `rendering`에는 렌더링할 때 집계한 숫자만 들어갑니다. 원문, HTML이나 DOM은 추가로 보관하지 않습니다. 워커와 메인 스레드에서 같은 형식을 사용합니다. [outputQuality](../../src/lib/pastekit/quality.ts)는 이 필드가 없는 기존 결과에도 종전의 안내 규칙을 적용합니다.
