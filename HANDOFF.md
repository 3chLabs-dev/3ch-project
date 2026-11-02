# 우리리그 HANDOFF (초안)

## 대상과 구조
- 클라우드 대상은 `3ch-project-github`만이다. `3ch-project`는 예전 dev 작업본으로 원본 보존 및 로컬 백업만 수행한다. 예전 작업본의 미커밋 코드를 최신본에 자동 병합하지 않는다.
- 저장소: 3chLabs-dev/3ch-project, 조사 기준 main.
- `3ch-api`: Express 5, PostgreSQL, Prisma/pg, OAuth/JWT, WebSocket, Python OMR. `3ch-web`: React 19/TypeScript/Vite 7. `3ch-mobile`: Expo React Native.
- 클럽·회원·리그/대회·조편성/대진표·점수/순위·OMR·추첨·결제/구독·관리자·상담 기능. README와 소스 구조 기준이며 기능 전체를 재검증하지 않았다.

## 최근 작업·미완료·주의
- 최근 main 커밋: 배포 실패 대응 개선(2026-11-02), OFFICE 일회용 코드 관리자 로그인 수신, 참석자 구분 텍스트 수정(2026-10-25).
- 루트 AGENTS.md의 운영 데이터 보호 규칙이 우선한다. 완료 경기/참가자/점수/수동 배치 보존, 누락 데이터 동기화는 원자적으로 실패해야 한다.
- `3ch-api`의 기본 `npm test`는 의도적으로 실패하는 placeholder다. 개별 테스트를 선택한다. 테스트 파일 중 DB 연동 테스트는 격리 DB 확인 후 실행한다.
- `.env.example`은 코드의 모든 환경변수를 설명하지 않을 수 있으므로 생성된 변수 목록 및 OAuth/메일/결제/Push 설정을 추가 점검한다.
- 과거 dev의 조편성/알고리즘/OCR 변경은 클라우드 대상이 아니며 이식 필요성은 미판정이다.
- 과거 서버 비용 대화에는 우리리그·OFFICE·PostgreSQL 연결을 조사한 뒤 이전을 검토하자는 계획이 있다. 이전 완료 기록으로 해석하지 않으며 현재 EC2/IP/DB를 변경하지 않는다. 과거 비용 숫자는 현재 가격으로 재사용하지 않는다.

## 설치·실행·검증 명령 (저장소 상대 경로)
```sh
cd 3ch-web
npm ci
npm run build
npm run lint
# 개발 서버: npm run dev
cd ../3ch-mobile
npm ci
npm run typecheck
# 개발 서버: npm start
cd ../3ch-api
npm ci
# DB/환경 격리 후: npm run dev
# 개별 테스트 예: node --test test/matchOutcome.test.js
# DB 의존성 검토 후: npm run test:point-ranking
```
- Vite 7과 호환되는 Node 22.12 이상을 우선 검토하고 기존 workflow의 Node 설정을 따른다. API의 Prisma 생성물은 필요 시 설치 후 재생성한다.
- `db:migrate`, `db:dev`는 데이터 변경 명령이다. setup에 넣지 않는다.

## CI/CD·설정
- 업로드 전 차단 항목: `3ch-web/.env.production`이 이미 Git에 추적되어 있다. 값은 출력하지 않았다. 사용자의 `.env` 업로드 금지 조건에 맞춰 생성/주입 방식과 Git 이력 노출 범위를 별도 승인 후 검토해야 한다. 이번에는 파일·이력을 변경하지 않았다.
- `.github/workflows/deploy-web.yml`, `deploy-api.yml`: main Push 및 수동 실행을 통한 EC2 웹/API 배포. `office-report.yml`: 결과 보고. 이번 작업에서 실행하지 않았다.
- 웹: `VITE_API_BASE_URL`, `VITE_TOSS_CLIENT_KEY`. Expo: `EXPO_PUBLIC_API_BASE_URL`. 공개 클라이언트 변수에 비밀키를 넣지 않는다.
- API 예시: `PORT`, `DATABASE_URL`, `TOSS_SECRET_KEY`, `BILLING_ENCRYPTION_KEY`, `BILLING_CRON_SECRET`. OAuth/JWT/메일 등 코드 참조 이름도 별도 목록에서 확인한다.
- CI: `EC2_HOST`, `EC2_USER`, `EC2_PEM_KEY`, `DISCORD_WEBHOOK`, `VITE_TOSS_CLIENT_KEY`, `OFFICE_GITHUB_SECRET`; 변수 `OFFICE_GITHUB_INGEST_URL`. 개발 환경에 배포 키는 불필요하다.
- `.env`, `.env.local`, `uploads`는 민감/사용자 자료로 제외 유지. node_modules/dist/generated는 재생성. Expo EAS Android 스크립트가 있으며 계정·프로젝트·기존 서명 설정은 별도 확인 필요.

## 조사 기준
- HEAD: `d9735d56c2565ee5eac6d4d48dc8eee5f31e74af`
- Git 원격 추적 기준: `## main...origin/main`. 실제 원격 조회/fetch/Push는 하지 않았다.

## 보존·보안·UI 공통 규칙
- 이 문서는 2026-11-02 로컬 조사에 근거한 인수인계 초안이다. 배포 또는 운영 연결 성공을 보증하지 않는다.
- 기존 코드·파일·대화·사용자 데이터를 삭제/초기화/덮어쓰지 않는다. Force Push, 저장소 공개 전환, 운영 배포/DB 변경, 유료 서비스 신규 생성 금지.
- 커밋/Push 및 중요한 외부 전송 전에 포함 파일과 제외 파일을 보고하고 사용자 승인을 받는다. 새 작업 브랜치를 사용하고 main Push의 자동 배포 조건을 먼저 검토한다.
- .env, 인증서/개인키/서명키, 비밀번호, API 키, 서비스 계정 JSON, 운영 데이터, 대화 원본을 Git/Cloud에 올리지 않는다. 백업 폴더도 업로드 금지.
- 날짜·월·시간 선택 입력은 읽기 전용·비활성을 제외하고 입력칸 전체를 눌러 선택창이 열려야 한다. 공통 처리로 조회 월·입금일·팝업까지 적용한다.
- 설치 시 lockfile과 기존 SDK 버전을 유지한다. 아래 명령은 준비용이며 이번 조사에서는 의존성 설치·앱 빌드·배포를 실행하지 않았다.
- 운영 DB나 외부 유료 API 대신 격리된 로컬 테스트 DB·mock을 사용한다. migration, seed, 결제/메일/푸시/API 호출은 자동 실행하지 않는다.

## Cloud 환경 공통 준비
- 저장소 접근 권한과 계정의 Codex Cloud 사용 가능 여부를 직접 확인하고, 선택한 저장소/브랜치로 환경을 준비·테스트한다. 이번 작업은 Cloud 연결이나 설정을 변경하지 않았다.
- 일반 코드 수정·정적 분석·단위 테스트는 도구 설치 후 PC 없이 가능하다. 외부 서비스 통합 검증은 별도 개발용 권한/설정이 필요하다.
- Android 빌드는 Flutter/Expo 구성에 맞는 SDK, JDK, Android SDK/NDK와 라이선스 설정이 필요하다. 서명된 배포는 CI 보안 저장소의 기존 키로 처리한다.
- iOS archive/서명은 macOS/Xcode가 있는 기존 CI(예: Codemagic) 또는 Mac에서 수행한다. 일반 Linux 환경에서 iOS archive 완료를 가정하지 않는다.
- Secret은 이름과 용도만 문서화한다. 기존 운영 Secret을 복사해 Cloud에 넣지 않는다. 테스트에 꼭 필요한 별도 자격만 사용자 승인 후 보안 설정에 입력한다.
- 휴대폰에서 Codex 웹에 로그인 → GitHub 연결 및 승인된 환경/브랜치 선택 → 아래 안전 지시와 함께 작업 요청 → diff/테스트 결과 검토 → 승인 후 PR 생성 → GitHub 모바일/웹에서 Files changed와 Checks 검토. main merge는 배포 가능성이 있어 별도 승인한다.
- 권장 지시: “HANDOFF.md와 AGENTS.md를 읽고 새 작업 브랜치에서 작업해. 운영 서비스·DB·Secret은 건드리지 말고 변경 목록과 테스트 결과를 먼저 보고해. 승인 없이 Push·배포하지 마.”

## 공식 참고
- Codex Cloud 환경: https://learn.chatgpt.com/docs/environments/cloud-environments
- Flutter iOS 배포: https://docs.flutter.dev/deployment/ios
- Codemagic iOS 서명: https://docs.codemagic.io/flutter-code-signing/ios-code-signing/
