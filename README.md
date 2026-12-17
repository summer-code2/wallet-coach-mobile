# 지갑 닫을 시간

**카드 내역을 넣으면 AI 코치 네 명(분석가·전략가·검토관·코치)이 토론해서, 이번 달에 줄일 곳 한 가지와 실천 계획을 정해 주는 소비 코칭 앱입니다.** 다음 달 내역으로 그 약속을 지켰는지도 확인합니다. 남은 재료로 만들 수 있는 레시피와 장보기를 돕는 냉장고 탭도 있습니다.

- **써 보기:** https://wallet-coach-mobile.expo.app (로그인·초대 코드 없이 열립니다. "예시로 먼저 둘러보기"를 누르면 바로 체험할 수 있어요)
- **누구를 위한 앱인가:** 매달 카드값을 보고 놀라지만 가계부를 꾸준히 쓰지는 못하는 사회초년생·1인 가구
- **기술:** React Native · Expo(SDK 58) · TypeScript · Expo Router. 웹과 iOS·Android를 한 코드로 만듭니다.
- **문의·협업 제안:** 최현이 · [chlgusdl712@gmail.com](mailto:chlgusdl712@gmail.com)

## 빠른 시작 (Quick Start)

준비물: Node.js 20 이상, npm. OpenAI API 키는 **선택**입니다(없으면 AI 대신 규칙 기반으로 동작합니다).

```bash
git clone https://github.com/summer-code2/wallet-coach-mobile.git
cd wallet-coach-mobile
npm install
npm test                       # 단위 테스트 (유료 호출 없음)
cp .env.example server/.env    # AI를 쓰려면 OPENAI_API_KEY를 넣고 AI_ENABLED=true
```

터미널 두 개에서 각각 실행합니다.

```bash
npm run server                 # 코칭 서버 http://localhost:4300
```

```bash
EXPO_PUBLIC_API_BASE_URL=http://localhost:4300 npm run console   # 웹 앱 http://localhost:8099
```

브라우저에서 http://localhost:8099 를 열고 **예시로 먼저 둘러보기 → 코치와 상담 시작하기**를 누르면 됩니다.

### 처음 써 보기 예시

1. 첫 화면에서 **3가지만 답하고 시작하기**를 누르고 배달·카페를 얼마나 자주 하는지, 많이 나가는 항목이 있는지 고릅니다. (카드 내역이 없어도 됩니다)
2. 아래 **코치** 탭에서 함께 사는 사람 수를 고르면 국가데이터처 가계동향조사의 같은 가구 월평균 식비와 비교해 줍니다. 1인과 4인을 바꿔 가며 눌러 보세요.
3. **코치와 상담하기**를 누르면 네 코치가 차례로 의견을 내고, 검토관이 통과시킨 계획 하나가 남습니다. 절감액은 AI가 아니라 코드(`src/domain/plan.ts`의 `calculateSavings`)가 계산합니다.

### 알려진 제한

- 카드사와 직접 연결되지 않습니다. 카드사 웹에서 받은 내역 파일(CSV·엑셀)이나 간단한 답변으로 시작합니다.
- 공개 서버는 주소당 AI 요청을 한 시간에 60번(상담 약 12번)까지 받습니다. 프로젝트 전체 지출 상한은 $5입니다.
- 공식 통계 비교는 식비(식사비, 식료품)만 합니다. 카드 내역에 월세·공과금이 없어서입니다.

### 에이전트 작업 기록

이 앱은 AI 코딩 에이전트와 함께 만들었습니다. 시킨 것, 사람이 확인하고 고친 것, 막힌 곳과 복구는 [`PROJECT_TECHNICAL_REPORT.md`](PROJECT_TECHNICAL_REPORT.md)와 [`PARITY.md`](PARITY.md)에 있습니다. 앱 안의 에이전트 네 명이 어떻게 일하는지는 아래 3-5절에 있습니다.

라이선스: [MIT](LICENSE)

---

## 1. 실행

### 1-1. 코칭 서버 (OpenAI 키를 쥐고 있는 쪽)

```bash
cd /root/wallet-coach-mobile
npm install
npm run server          # http://0.0.0.0:4300
```

뜨면 폰이 쓸 주소를 직접 찍어줍니다.

```
지갑 닫을 시간 — 모바일 코칭 서버
  listening      http://0.0.0.0:4300
  phone can use  http://172.26.33.80:4300
  model          gpt-5.4
  budget         $0.0000 / $5.00
```

서버 설정은 `server/.env`에 있습니다(git·백업 제외, 권한 600).

| 키 | 의미 |
| --- | --- |
| `OPENAI_API_KEY` | 모델 호출용. **앱 번들에는 들어가지 않습니다.** |
| `AI_ENABLED` | `false`면 앱은 정상 동작하되 규칙 기반 경로만 씁니다(그 사실을 화면에 표시). |
| `AI_SPEND_LIMIT_USD` | 상한을 **내릴 때만** 유효. 코드에 박힌 $5.00를 넘길 수 없습니다. |
| `PORT` / `HOST` | 기본 4300 / 0.0.0.0 |

누적 지출은 `server/.data/ai-budget.json`에 기록됩니다. **원본 프로젝트의 원장과는 완전히
별개 파일**이고, 서버가 시작할 때 절대 경로로 고정하므로 작업 디렉터리를 잘못 잡아도 원본을
건드리지 않습니다.

### 1-2. 앱

```bash
npm start               # Expo 개발 서버 + QR
```

아이폰에서 **Expo Go**로 QR을 찍으면 실행됩니다. 앱은 번들을 내려받은 그 호스트에서 코칭
서버를 찾으므로(`Constants.expoConfig.hostUri`), 보통 추가 설정 없이 붙습니다. 다른 주소를
쓰려면:

```bash
EXPO_PUBLIC_API_BASE_URL=http://192.168.0.14:4300 npm start
```

#### WSL에서 돌릴 때

WSL2의 `0.0.0.0`은 Windows의 LAN에 그대로 열리지 않습니다. 폰에서 붙으려면 Windows(관리자
PowerShell)에서 포트를 넘겨주세요. `<WSL_IP>`는 서버가 시작할 때 찍어주는 주소입니다.

```powershell
netsh interface portproxy add v4tov4 listenport=4300 listenaddress=0.0.0.0 connectport=4300 connectaddress=<WSL_IP>
netsh interface portproxy add v4tov4 listenport=8081 listenaddress=0.0.0.0 connectport=8081 connectaddress=<WSL_IP>
New-NetFirewallRule -DisplayName "expo+coach" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 4300,8081
```

되돌릴 때는 `netsh interface portproxy delete v4tov4 listenport=4300 listenaddress=0.0.0.0`
(8081도 같은 식), 그리고 `Remove-NetFirewallRule -DisplayName "expo+coach"`.

그 다음 Expo를 터널 모드로 띄우면 포트포워딩 없이도 붙습니다.

```bash
npx expo start --tunnel
```

이때는 폰이 Metro를 터널로 받으므로 코칭 서버 주소를 직접 알려줘야 합니다
(`EXPO_PUBLIC_API_BASE_URL`).

---

## 2. 화면 흐름

```
① 올리기 ─▶ ② 분석 ─▶ ③ 상담 ─▶ ④ 리포트
              └ 정리하기 (선택, ②에서 들어가고 ②로 돌아옴)
           ↘ 열 직접 고르기 (자동 인식 실패 시에만)
   내 데이터 · 파일 받는 곳 (시트, 흐름 밖)
```

- **올리기** — 시스템 파일 선택기로 CSV·XLSX·XLS를 여러 개 한 번에. 읽는 동안은 같은
  화면이 파일별 진행을 보여줍니다(실제 콜백 기준, 꾸며낸 애니메이션 없음).
- **분석** — 총액 → 어디에 → 언제 → 월급 대비 → 믿어도 되는지 → 원본 거래 순서. 폰은 한
  화면씩 읽으므로 순서가 곧 설계입니다.
- **정리하기** — 데이터가 알 수 없는 것만. 전부 선택 사항.
- **상담** — 코치 네 명과의 한 줄 대화. 협업 기계장치는 「진행 자세히」 시트 뒤에 있습니다.
- **리포트** — 결론 · 오늘 할 일 · 플랜 · 절감액 계산 근거 · 검토 결과 · 다음 달 비교.

---

## 3. 구현된 기능

원본(3200)에 실제로 동작하던 기능을 전부 옮겼습니다. 대조표는 `PARITY.md`.

### 3-0. 코치 탭과 냉장고 탭 (모바일에서 새로 만든 것)

| 기능 | 내용 |
| --- | --- |
| 코치 | 예산 대비 지출 페이스, 절약 챌린지, 구독 점검, 전월 대비. 전부 규칙 계산이고 AI 문장이 아닙니다 (`src/domain/coach.ts`) |
| 공식 통계 비교 | 가구원 수를 고르면 가계동향조사 2025년 평균과 식비를 비교합니다. 카드 내역에는 월세·현금이 없으므로 총액은 비교하지 않습니다. 통계 항목과 앱 카테고리의 짝은 이 앱의 기준입니다 (`src/domain/household.ts`) |
| 상담 플랜 챌린지 | 리포트의 플랜을 챌린지로 시작하고, 플랜이 나온 내역 이후의 거래로만 지켰는지 판정합니다 (`planToChallenge`, `planProgress`) |
| 냉장고 · 재료 | 이름만 넣으면 보관 장소와 예상 기한을 채우고, 기한이 가까운 순으로 보여줍니다 (`src/domain/foods.ts`, `pantry.ts`) |
| 냉장고 · 레시피 | 가진 재료로 만들 수 있는 요리를 기한 임박 재료 우선으로 추천합니다. 레시피 34개 (`src/domain/recipes.ts`) |
| 냉장고 · 장바구니 | 떨어진 재료와 레시피에 없는 재료를 담고, 산 것은 냉장고로 옮깁니다 |
| AI (유료) | 영수증 사진으로 재료 추가, 이번 주 장보기 추천 (`server/ai/pantry.ts`) |

기획 근거와 계산 규칙은 `docs/coach-benchmark.md`에 있습니다.

### 3-1. 업로드와 파싱 (`src/domain/parse-file.ts`, `src/domain/transactions.ts`)

| 기능 | 내용 |
| --- | --- |
| 파일 형식 | CSV · XLSX · XLS, 15MB 이하 |
| 여러 파일 | 한 번에 여러 개 골라 하나의 분석으로 합침 |
| 한글 머리글 | 이용일시·가맹점명·이용금액 등 카드사별 표기 자동 인식 |
| 인코딩 | EUC-KR(CP949) 자동 판별 — 폰에는 레거시 디코더가 없어 `codepage` 테이블을 JS로 들고 감 |
| 배너 행 | 표 위의 제목·조회기간 행을 건너뛰고 진짜 머리글 탐색 |
| 병합 셀 | 엑셀 병합 범위를 펼쳐서 읽음 |
| HTML 위장 .xls | 현대카드 명세서처럼 내용이 HTML인 파일 처리 |
| 합계 행 | 합계·소계·총계 행 제외 |
| 환불·취소 | 음수 금액과 취소 표기를 상계 처리 |
| 할부 | 2회차 이상은 이전 달에 이미 센 소비이므로 제외 |
| 이용 시각 | 있으면 보존, 없는 파일도 정상 동작 |
| 중복 탐지 | 날짜·시각·사용처·금액이 모두 같을 때만 중복으로 신고 |
| 수동 열 지정 | 자동 인식 실패 시 머리글 행과 열을 직접 고르는 화면, 같은 형식 파일에 재사용 |

### 3-2. 기간 판정 (`src/domain/period.ts`)

갚는 중인 할부는 **원거래일**로 찍히므로, 모든 이용일의 min/max를 기간으로 쓰면 7~8월
명세서가 3~8월이 되고 월 단위 수치가 전부 틀어집니다. 거래가 몰린 달을 명세서 기간으로 보고,
동떨어진 달은 사유와 함께 제외합니다(체크 한 번으로 되돌릴 수 있음).

### 3-3. 정리하기 (`app/cleanup.tsx`, `src/domain/cleanup.ts`)

- **업무·출장비 / 정산받음** — 전자는 전액 제외, 후자는 내 몫 1인분(기본 11,000원)만 남김
- **지점 묶기** — `GS25 역삼점`·`GS25 선릉점`을 한 줄로 합쳐 한 번에 결정
- **목록 자르기** — 금액의 80%를 덮는 만큼만 먼저, 미분류는 금액과 무관하게 항상 앞
- **자연어 입력** — 문장을 조건으로 바꾸고 **코드가 거래에 적용**. 적용 전에 몇 건·얼마가
  해당되는지 보여줌
- **사전 학습** (`src/native/dictionary.ts`) — 한 번 알려준 분류를 폰에 저장해 다음 달 파일에
  자동 적용하고, 이름이 비슷한 가맹점에 함께 적용
- **AI 자동 분류** — 모르는 가맹점 **이름만** 전송(별도 동의 체크)

### 3-4. 분석 (`app/analysis.tsx`)

- 총 소비·월 환산·기간·건수, 가장 많이 쓴 곳, 월급 대비
- **카테고리 막대** — 단일 색, 금액·점유율·건수·1회 평균을 전부 텍스트로. 미분류는 순위에서
  빼고 맨 아래 빗금 막대로 따로
- **일별 기둥** — 하루 단위 지출, 빈 날도 포함, 두드리면 그날 금액을 읽어줌 (신규)
- **하루 중 시간대** — 명세서에 이용 시각이 있을 때만 (신규 시각화)
- **월급 대비 소비** — 분모·분자·환산 기간을 모두 화면에 밝힘
- **데이터 신뢰도 경고** — 미분류 비중, 읽지 못한 행, 중복 의심, 기간 밖 거래, 짧은 기간
- 원본 거래내역·빠진 줄·뺀 결제는 접힌 영역 안

### 3-5. 코치 협업 (`src/domain/agents/*`, `server/agents/run.ts`)

| 역할 | 하는 일 |
| --- | --- |
| 분석가 | 패턴을 수치와 함께 짚고, 데이터로 알 수 없는 것을 물음 (2턴) |
| 전략가 | 바꿀 행동 하나를 수치로 제안 |
| 검토관 | 제안을 집계·사용자 발언과 대조해 승인/반려 |
| 코치 | 최종 플랜 확정과 진단 리포트 작성 |

- **상태 라우터** — 다음 발언자는 고정 순서가 아니라 직전 발언의 내용이 정함. 반려하면 전략가가
  실제로 숫자를 바꿔 다시 제안
- **종료 계약** — 최대 발언 14, 질문 5, 반려 2(그중 검토관 자체 판단 1)
- **판정은 코드가** — 인용이 실제로 존재하고, 해당 카테고리에 관한 것이며, 거부로 읽힐 때만
  반려 근거가 됨
- **수치 검증** — 1회 금액·횟수·절감액이 관측 범위를 넘으면 거부
- **금액은 코드가** — 모델은 금액을 만지지 않고, `calculateSavings` 결과를 코드가 문장에 붙임
- **일반론 차단** — 발언에 카테고리 이름도 숫자도 없으면 집계 기반 문장으로 교체하고 **교체
  사실을 화면에 표시**
- **하지 않은 말 인용 차단** — "그대로 두고 싶다고 하셨으니"처럼 사용자가 하지 않은 말을 쓰면 한 번
  되돌려 보내고, 반복되면 그 문장을 빼고 표시 (`src/domain/agents/quotes.ts`)
- **조회 도구 8종** — 역할마다 쓸 수 있는 도구가 다르고, 조회한 것은 화면에 남음. 가구원 수를 골랐을 때의
  공식 통계 조회만은 코드가 먼저 하게 함 (`server/ai/tools.ts`)
- **규칙 기반 대체 경로** — 동의하지 않으면 요청을 보내지 않고 기기에서 계산. 초대 코드가 없거나 연결이
  안 되면 「AI 없이 계산한 제안 보기」로 이어 감. AI 결과가 아니라는 표시와 사유를 항상 보여줌

### 3-6. 리포트 (`app/report.tsx`)

진단 · 오늘 할 일 · 플랜 · **예상 절감액 계산 근거(한 줄씩)** · 검토 결과 · **다음 달 실제
감소액 비교** · 이 진단의 한계 · 상담 전체 기록(협업 트레일).

---

## 4. 개인정보

| 무엇 | 어디에 |
| --- | --- |
| 올린 파일의 원본 바이트 | 메모리에서 파싱하고 버림. 앱이 디스크에 쓰지 않음. 파일 선택기가 만든 캐시 복사본은 읽자마자 삭제 |
| 파싱된 거래·금액·가맹점명 | 메모리에만. 앱을 닫으면 사라짐 |
| 가맹점 분류 사전 | 이 폰의 앱 저장소. 가게 이름과 카테고리뿐 — 금액·날짜·카드번호 없음. 「내 데이터」에서 한 번에 삭제 |
| 외부로 나가는 것 | 카테고리 이름·합계·횟수·기간 일수·대화 내용, 입력했다면 월 실수령액과 가구원 수. **동의했을 때만** |
| 예외 | 「정리하기」에서 따로 체크하면 모르는 가맹점 **이름만** 전송 |
| API 키 | 서버의 `server/.env`에만. 앱 번들에 없음 |

새로고침하면 분석이 사라집니다. 서버에 저장하지 않기로 한 결과이고, 「내 데이터」 화면에
그대로 적어두었습니다.

---

## 5. 검증

```bash
npm test                              # 단위·통합 549건 (vitest)
npm run typecheck                     # tsc --noEmit
npx expo export --platform ios        # Metro 번들 (iOS)
node tests/server.endpoints.mjs       # 서버 엔드포인트 28건 — 유료 호출 없음
```

유료 호출이 일어나는 검증 (실행 전 비용 확인):

```bash
node tests/live.consult.mjs           # 4역할 실제 호출, 정상 경로
node tests/live.consult.mjs rejection # 반려 → 재제안 경로 강제
node tests/live.assist.mjs            # 정리 도우미 1회
```

`npm run console`로 브라우저에서 화면을 확인할 수 있습니다. 개발 중 화면을 들여다보는
용도이고, 사람에게 보여줄 웹은 6장의 배포를 거칩니다.

---

## 6. 배포 — 웹으로 몇 명에게 보여주기

몇 명에게 "써봐" 하고 건넬 때의 경로입니다. EAS Hosting에 웹 화면과 API 라우트를 함께
올립니다. 폰 앱 배포(TestFlight·스토어)와는 별개입니다.

현재 주소는 https://wallet-coach-mobile.expo.app 입니다. 분석·코치·냉장고는 코드 없이 쓰고, AI 기능은
초대 코드가 있어야 합니다.

### 6-1. 왜 서버가 같이 올라가는가

라우트는 `server/routes.ts`에 Web 표준 `Request → Response` 핸들러로 한 번만 쓰여 있고,
두 전송 방식이 같은 함수를 씁니다.

- `server/index.ts` — 로컬 `npm run server`. `node:http`를 그 핸들러에 붙이는 어댑터입니다.
  지출 원장은 `server/.data/ai-budget.json`(파일 락), 트레이스는 로그 파일.
- `app/api/**+api.ts` — EAS Hosting, 즉 Cloudflare Workers. 파일시스템이 없으므로 원장은
  Upstash Redis의 `INCRBYFLOAT` 카운터이고, 트레이스 싱크는 설치되지 않습니다(기록 안 함).

관리자 콘솔 라우트(`/api/admin/*`)는 일부러 배포하지 않습니다. 읽을 로그 파일이 없고,
운영자용 화면을 인터넷에 둘 이유도 없습니다. 배포된 서버는 그 경로에 404로 답합니다.

어느 모듈도 스스로 파일시스템을 찾지 않습니다. 백엔드는 띄우는 쪽이 꽂아 줍니다
(`setLedgerBackend`, `setTraceSink`) — 그래서 `node:fs`가 Worker 번들의 의존 그래프에
아예 들어가지 않습니다.

### 6-2. 초대 코드

배포된 서버는 코드 없이 한 푼도 쓰지 않습니다(`server/access.ts`).

- `ACCESS_CODES` — 쉼표로 구분한 코드 목록. 추측을 막는 건 길이뿐이니(횟수 제한 없음)
  `node tools/make-codes.mjs`로 만드세요. 16바이트 난수입니다.
- `ACCESS_CODE_LIMIT_USD` — 1인당 상한, 기본 $0.60. 전체 $5 천장과 별개이고, 6-5의
  저장소가 있을 때만 적용됩니다.
- 코드는 `Authorization: Bearer <코드>`로도, `?code=<코드>`로도 받습니다. 후자가 있어서
  초대가 링크 한 장(= QR 한 장)으로 끝납니다. 웹 앱은 코드를 localStorage에 넣고 주소창에서
  지웁니다(`src/api/invite.ts`).
- 지출 기록 저장소가 없으면 서버는 503으로 닫힙니다. 재시작마다 잊는 한도는 한도가 아니라서.
  저장소 없이 띄우려면 6-5처럼 명시적으로 켜야 합니다.

사람마다 다른 코드를 주세요. 1인당 상한은 코드를 공유하지 않을 때만 의미가 있고, 누가 얼마나
썼는지도 그걸로 봅니다.

### 6-3. 절차

```bash
eas login

# 1) 지출 상한을 어디서 지킬지 — 6-5를 먼저 읽고 하나만 고르세요
eas env:set --environment production --name ALLOW_UNMETERED_SPEND --value true --visibility plaintext

# 2) OpenAI 키와 AI 활성화
eas env:set --environment production --name OPENAI_API_KEY --value sk-... --visibility sensitive
eas env:set --environment production --name AI_ENABLED     --value true   --visibility plaintext

# 3) 초대 코드
node tools/make-codes.mjs 4
eas env:set --environment production --name ACCESS_CODES --value <위 출력> --visibility sensitive

# (나) 방식일 때만 1인당 상한이 의미가 있습니다
eas env:set --environment production --name ACCESS_CODE_LIMIT_USD --value 0.60 --visibility plaintext

# 4) 내보내고 올리기 — --environment 를 빼면 변수가 하나도 실리지 않습니다
npx expo export -p web
eas deploy --prod --environment production
```

`app.json`의 `web.output`은 `server`입니다. API 라우트가 export에 포함되는 유일한 값입니다.

처음 배포할 때 두 번 걸려 넘어진 지점이 있습니다. 둘 다 증상이 같습니다 — 라우트가
`process.env`를 전부 `undefined`로 읽고 503으로 닫힙니다.

- `eas deploy`에 `--environment production`을 줘야 그 환경의 변수가 배포본에 실립니다.
  export 시점이 아니라 배포 시점에 올라갑니다.
- `--visibility secret`으로 만든 변수는 **Hosting 런타임에 실리지 않습니다**(빌더 전용).
  서버가 읽어야 하는 값은 `plaintext` 아니면 `sensitive`여야 합니다. 이미 secret으로
  만들었다면 가시성을 바꿀 수 없으니 `eas env:delete` 후 다시 만들어야 합니다.

### 6-5. 지출 상한을 어디서 지키는가

배포된 서버는 둘 중 한 방식이어야 뜹니다. 아무것도 설정하지 않으면 503으로 닫힙니다.

**(가) OpenAI 계정 쪽 한도에 맡기기** — `ALLOW_UNMETERED_SPEND=true`

platform.openai.com → Settings → Limits에서 이 프로젝트의 월 한도를 걸어 두고, 서버는 세지
않습니다. 가입할 서비스가 없는 대신 포기하는 것이 있습니다.

- 1인당 상한이 **적용되지 않습니다.** 한 사람이 전체를 다 쓸 수 있습니다.
- 앱이 보여주는 "남은 예산"은 그 인스턴스가 깨어 있는 동안의 숫자일 뿐, 재시작하면 0부터
  다시 셉니다. `/api/vision/quote`는 1인당 남은 금액을 아예 보고하지 않습니다.
- `ai/provider.ts`의 $5 천장도 같은 이유로 신뢰할 수 없습니다. 실제 정지선은 OpenAI 한도
  하나뿐이므로, 그 숫자를 낮게 잡아 두는 것이 이 방식의 유일한 안전장치입니다.

초대 코드는 그대로 동작합니다. 코드 목록은 환경변수라 저장소가 필요 없습니다.

**(나) 서버가 직접 세기** — Upstash Redis

upstash.com에서 Redis를 만들고 REST 자격증명을 넣으면, 1인당 상한과 $5 천장이 재시작을
넘어 정확히 적용됩니다.

```bash
eas env:set --environment production --name UPSTASH_REDIS_REST_URL   --value https://....upstash.io --visibility sensitive
eas env:set --environment production --name UPSTASH_REDIS_REST_TOKEN --value ...                    --visibility sensitive
```

둘 다 설정하면 (나)가 이깁니다 — 실제로 세는 쪽이 있으면 그쪽을 씁니다.

배포 주소가 나오면 나눠줄 링크를 만듭니다.

```bash
node tools/make-codes.mjs 4 https://<배포주소>
```

### 6-4. 배포하면 달라지는 것

- 앱은 코칭 서버를 같은 출처에서 찾습니다(`API_BASE_URL`이 빈 문자열). 사람에게 주소를
  보여줄 때는 `API_BASE_LABEL`을 씁니다 — 개인정보 화면의 "전송 대상 서버"가 비면 참인
  문장이 빈 문장이 되므로.
- (나)에서는 1인당 상한이 `/api/vision/quote`의 `remainingUsd`에도 반영됩니다. 전체
  예산이 남아도 본인 몫이 없으면 사진 읽기를 시작하지 않습니다. (가)에서는 해당 없음.
- 한 요청이 쓴 돈은 전역 원장의 증가분으로 재서 그 코드에 답니다. 동시에 들어온 두 요청은
  서로 섞일 수 있고(합계는 언제나 맞습니다), 계정을 지키는 정확한 정지선은 전역 $5입니다.
- 트레이스가 남지 않아 상담 내역을 나중에 들여다볼 수 없습니다. 그건 로컬에서.

---

## 7. 폴더 구조

```
app/                  Expo Router 화면
  index.tsx           올리기 (+ 읽는 중)
  mapping.tsx         열 직접 고르기
  analysis.tsx        소비 분석
  cleanup.tsx         정리하기
  consult.tsx         코치와 상담
  report.tsx          진단 리포트
  privacy.tsx         내 데이터 (시트)
  sources.tsx         파일 받는 곳 (시트)
src/
  domain/             순수 TypeScript — 앱과 서버가 함께 씁니다
    parse-file  transactions  categorize     파일 읽기와 집계
    period                                   명세서 기간 판정
    cleanup     daily                        정리 목록, 일별 집계
    summary     patterns                     요약과 행동 패턴
    plan        profile                      금액 계산과 사용자 입력
    agents/                                  블랙보드·라우터·판정·검증·프롬프트
  native/             파일 선택·읽기, 가맹점 사전 (플랫폼 API)
  api/                코칭 서버 클라이언트
  state/              세션(파생 체인)과 상담 진행
  theme/ ui/          디자인 토큰과 컴포넌트
server/               node:http 3개 엔드포인트 + OpenAI 호출 + 예산 원장
tests/                단위·통합 549건, 서버 28건, 유료 실호출 3종
```

---

## 8. 설계 원칙

1. **계산은 코드로, 판단은 AI.** 금액은 전부 `calculateSavings`가 계산합니다.
2. **협업은 상태 기반 라우팅.** 검토관의 반려가 실제로 다음 발언자를 바꿉니다.
3. **토론에는 종료 조건이 있다.** 상한을 넘으면 미해결 쟁점을 적은 채 마무리합니다.
4. **거래내역은 폰을 떠나지 않는다.** 모델에게는 카테고리 집계·횟수·대화만 보냅니다.
5. **예상 절감액과 실제 감소액은 끝까지 구분한다.**
6. **API 키는 앱에 넣지 않는다.** 번들은 내려받을 수 있는 파일이기 때문입니다.
7. **모델의 말이 이 사용자의 것인지 코드가 검사한다.** 교체했으면 교체했다고 표시합니다.
8. **엄지로 닿는 곳에 다음 행동이 있다.** 주요 동작은 화면 하단 고정 바에 둡니다.
