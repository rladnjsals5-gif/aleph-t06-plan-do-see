# T06 · PLAN / DO / SEE — 학습 다이어리

**SKT ALEPH T06 · 계획 / 실행 / 회고를 실제 데이터베이스에 연결하는 웹 앱**

Cloudflare Pages + Pages Functions + D1(SQLite 호환)을 활용하는 공개 교육용 웹 앱입니다. T04/T05와는 별도 프로젝트입니다.

## 구현 범위

| 구분 | 지원 기능 | DB |
|---|---|---|
| PLAN | 제목, 시작 시각, 예상 시간(분), 우선순위, 완료 기준 | plans |
| 계획 변경 이력 | 생성 0차, 수정 1~5차 이상마다 이유와 모든 당시 값 보존 | plan_revisions |
| TASK | 등록/조회/수정/삭제, 검색, 상태 필터, 정렬 | tasks |
| DO | 서버가 실제 시작·종료 시각과 초 단위 소요 시간 기록 | executions |
| 중복 종료 방지 | 같은 실행 종료를 다시 요청해도 기존 행 재사용; finish_token UNIQUE | executions |
| SEE | 예상 분을 초로 변환한 뒤 실제 완료 시간 합과 편차 계산, 회고 | retrospectives |
| 다음 계획 | 저장한 회고의 우선 개선점과 다음 행동을 새 계획에 복사 | plans, plan_revisions |
| 기록 내보내기 | JSON 다운로드 및 새로고침 후 데이터 유지 | Cloudflare D1 |

정렬 조건이 같을 때는 **작은 task ID부터** 보여줍니다. 모든 데이터는 서버의 D1에 보관되며, 웹 브라우저 LocalStorage를 데이터베이스 대신 사용하지 않습니다.

## 파일 안내

- `index.html`: Plan / Task / Do / See / 수정 이력 대시보드
- `styles.css`: 반응형 사용자 인터페이스
- `app.js`: 입력 처리, 서버 API 통신, 정렬 및 화면 렌더링
- `functions/api.js`: Pages Functions API. 주소는 **`/api`**, D1 바인딩은 **`DB`**
- `schema.sql`: 이미 만든 D1 테이블 5개의 재현 가능한 정의 (파괴적 SQL 없음)
- `tests/contracts.test.cjs`: 오프라인 계약 및 입력 검사 18개

## Cloudflare Pages 연결 방법

1. Cloudflare > Workers & Pages > Create application > Pages > **Connect to Git**로 새 Pages 프로젝트를 만듭니다. (화면의 메뉴 이름은 달라질 수 있습니다.)
2. GitHub 저장소 **rladnjsals5-gif/aleph-t06-plan-do-see**, 브랜치 **main** 선택.
3. 프로젝트 이름은 **aleph-t06-plan-do-see** 권장.
4. Framework preset **None**, Build command **비움**, Build output directory **.**, Root directory **기본값**.
5. Deploy가 완료되면 프로젝트 **Settings > Bindings > Add > D1 database bindings**로 이동합니다.
   - Variable name: **DB** (대문자)
   - D1 database: **aleph-t06-diary** (이미 생성된 DB)
6. Save 후 반드시 **Redeploy** 하세요. Preview 환경에서 사용할 경우 별도 바인딩도 확인하세요.
7. 배포 URL 뒤에 `/api?view=health`를 붙여 연결 여부를 확인하세요.

성공 응답 예시: `{"ok":true,"database":"D1","plans":0,"checked_at":"..."}`
실제 `plans` 값은 저장된 기록 수에 따라 달라집니다.

503 상태와 'D1 데이터베이스 연결이 필요합니다' 메시지는 바인딩 누락입니다. 500 상태는 D1에 5개 테이블이 존재하는지와 서버 로그를 확인하세요.

관련 공식 문서:
- https://developers.cloudflare.com/pages/functions/bindings/
- https://developers.cloudflare.com/pages/functions/routing/

## 실습 순서와 증빙

1. 계획 1개 생성: 예) 리눅스 실습, 60분, 완료 기준 작성.
2. 같은 계획을 5번 수정하고 각 수정 이유를 입력합니다. 총 0차+1~5차 **6개 이력**을 확인합니다.
3. 할 일을 여러 개 만들어 조회·수정·삭제·검색·필터·정렬을 시험합니다.
4. 실행 시작과 종료를 최소 3회 수행합니다. 실제 시각은 서버에서 기록하며 시간 차이를 초 단위로 산출합니다.
5. 회고를 저장합니다. 계획 예상 시간과 실제 실행의 합, 편차를 확인하고 최우선 개선점을 작성합니다.
6. '회고 반영해 다음 계획 생성' 버튼으로 이전 회고를 DB에서 읽어 후속 계획에 적용합니다.
7. 웹사이트를 새로고침하고 같은 데이터가 남아 있는지 확인합니다.
8. 'DB 기록 JSON 내보내기'로 저장된 데이터 파일을 내려받습니다.
9. XSS 입력 검증: 제목에 `<script>alert(1)</script>` 같은 텍스트를 넣어도 실제 스크립트가 실행되지 않아야 합니다.

시간 단위: 계획 예상 시간은 **분**, 실행 실제 시간은 **초**입니다. 회고에서는 예상도 초 단위로 바꿔 차이를 계산합니다.

## 오프라인 검사

Node.js 20 이상이 설치되어 있다면:

```bash
node --test tests/contracts.test.cjs
```

18개 검사는 코드·입력·스키마 계약을 확인합니다. **실제 D1/브라우저 연동은 배포 후 수동으로 검증해야 합니다.**

## 공개 데모 보안

**로그인 없는 공개 실습 사이트입니다. 누구나 저장된 실습 내용을 조회하거나 수정할 수 있습니다. 실명, 비밀번호, 연락처, 회사 내부 정보 등 민감한 내용을 입력하지 마세요.**

- 서버가 필수값, 문자열 길이, 시간, 상태값을 검증합니다.
- SQL은 문자열 조합 대신 prepared statement와 bind를 사용합니다.
- 사용자가 입력한 문장은 textContent로 출력합니다.
- 서버는 JSON 요청의 출처, 유형, 크기를 확인하지만 무인증 공개 쓰기 API의 남용을 완전히 막지는 못합니다.

## 배포 상태

- [x] 코드 및 DB 스키마 작성
- [x] 코드 계약 검사 18개
- [ ] Cloudflare Pages 배포 및 D1 DB 바인딩 확인
- [ ] 실제 웹사이트 실습 1계획·수정 5회·완료 실행 3건·회고·새로고침·JSON 증빙
