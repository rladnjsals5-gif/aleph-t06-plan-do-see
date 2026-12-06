# T07 하루공부
T06 승인 소스 dba36ae7990b0ae2bb9f54ef60b11cc4eef1a286에서 분기한 계정별 Plan–Do–See 다이어리입니다.

공개 첫 화면은 로그인입니다. /guide.html 에 인증 설명서가 있습니다. 교사용 계정 비밀번호는 제공하지 않습니다. 계정마다 SQL로 조회 범위를 제한하며, 쿠키가 없으면 개인 자료 화면은 로그인으로 이동합니다.

Pages 빌드 명령은 sh scripts/build.sh, 출력 폴더는 dist입니다. 전용 D1을 DB로 연결하고 schema.sql을 적용합니다. T06 원본 DB에 적용하지 않습니다.

Node.js 24에서 node --test tests/contracts.test.cjs 및 node tests/diary-auth.mjs 실행. SQLite의 독립 테스트 기록은 실제 관찰 일수로 집계하지 않습니다.

이전 계획은 개인적으로 전달한 일회용 코드를 입력한 계정에만 연결합니다. 최초 가입 계정에 기존 자료를 자동 배정하지 않습니다. 앱과 교육 플랫폼은 별도 시스템입니다. 관찰 시작·2일차 이후 규칙 변경·날짜별 기록은 플랫폼에도 남겨야 합니다.
