# 지갑 닫을 시간 — 모바일 기술 명세서

**AI 멀티에이전트 소비습관 코칭 모바일 애플리케이션**

| 항목 | 내용 |
| --- | --- |
| 프로젝트 경로 | `/root/wallet-coach-mobile` |
| 작성 기준 | 2026-11-07, 커밋 `068401a` (브랜치 `feat/coaching-quality`) |
| 작성 근거 | 실제 소스코드 조사 · 테스트 실행 결과 · 서버 트레이스 로그 · Git 이력 |
| 소스 규모 | TypeScript/TSX **16,899줄** (앱 2,433 · 서버 1,825 · 도메인 3,266 · UI 2,041 · 테스트 4,768 등) |
| 자동 테스트 | **360건 전부 통과** (2026-11-07 실행) |

> **이 문서의 원칙**
> 모든 기술적 주장에 소스 경로를 붙였습니다. 코드로 확인되지 않은 것은 **미구현** 또는 **확인 필요**로 명시했고, 과거 계획과 현재 구현을 섞지 않았습니다. 수치는 측정값이며, 추정일 때는 추정이라고 적었습니다.

---

## 1. 프로젝트 개요

### 1-1. 목적

카드 이용내역 파일 하나로 **"어디에 얼마를 썼는지"를 계산하고, 네 명의 AI 코치가 협업해 줄일 곳 한 가지를 수치와 함께 제안**하는 모바일 앱입니다.

### 1-2. 해결하려는 소비 문제

| 문제 | 이 앱의 대응 |
| --- | --- |
| 카드 명세서를 봐도 "많이 썼다"는 느낌만 남고 어디를 줄일지 모른다 | 카테고리별 집계·점유율·1회 평균을 코드로 계산해 한 화면에 (`src/domain/summary.ts`) |
| 가계부 앱은 분류를 사용자에게 떠넘긴다 | 가맹점명 키워드 자동 분류 + 모르는 곳만 물음 (`src/domain/categorize.ts`, `app/cleanup.tsx`) |
| "커피를 줄이세요" 같은 조언은 실행이 안 된다 | 행동·횟수·단가·대체비용을 구조화하고 **절감액은 코드가 계산** (`src/domain/plan.ts`) |
| 업무비·정산받은 돈이 내 소비로 잡힌다 | 업무·출장비 전액 제외 / 정산은 1인분만 남김 (`src/domain/profile.ts`) |
| 할부 원거래일이 섞여 월 단위 수치가 망가진다 | 거래가 몰린 달을 명세서 기간으로 판정 (`src/domain/period.ts`) |
| AI가 그럴듯한 금액을 지어낸다 | 모델은 금액을 만지지 못하고, 수치는 관측 범위로 강제 검증 (`src/domain/agents/bounds.ts`) |

### 1-3. 핵심 사용자 시나리오

```
① 카드사에서 이용내역 엑셀/CSV를 내려받아 앱에서 선택
② 폰 안에서 파싱 → 총액·카테고리·일별·요일별 분석 (서버 전송 없음)
③ (선택) 모르는 가맹점·업무비를 정리
④ 외부 AI 전송에 동의 → 네 코치와 대화 (2~3번 답하면 끝)
⑤ 진단 리포트: 오늘 할 일 + 실천 플랜 + 절감액 계산 근거
⑥ 다음 달 파일을 올려 '실제로 줄었는지' 확인
```

### 1-4. 기존 금융 소비 분석 서비스와의 차별점

| 축 | 일반 가계부·카드사 앱 | 이 앱 |
| --- | --- | --- |
| 데이터 수집 | 계좌·카드 연동(스크래핑) | **파일 업로드. 연동 없음, 서버 저장 없음** (`src/state/session.tsx`) |
| 분석 결과 | 카테고리 원형 차트와 총액 | 총액 + 일별 패턴 + 1회 금액 분포 + **데이터 신뢰도 경고** |
| 조언 | 규칙 기반 문구 또는 단일 LLM 응답 | **4역할 협업 + 코드 판정 + 반려/재제안** (`src/domain/agents/`) |
| 금액 산출 | 서비스가 계산 | 코드가 계산하고 **모델이 쓴 금액은 문장에서 삭제** (`server/agents/run.ts` `withoutMoney`) |
| 검증 가능성 | 블랙박스 | 검토관의 대조 항목 4개를 사용자에게 그대로 표시 (`src/domain/agents/verdict.ts` `buildChecks`) |
| 실패 처리 | 조용히 일반 조언 | 규칙 기반 전환 시 **"AI 미사용" 배지와 사유 표시** (`src/domain/agents/fallback.ts`) |

> **차별점이라고 주장하지 않는 것**: 계좌 연동, 실시간 알림, 예산 설정, 자산 관리. 모두 미구현입니다.

---

## 2. 기술 스택

모두 `package.json`과 실제 `import` 문으로 확인했습니다.

### 2-1. 프론트엔드

| 기술 | 버전 | 사용 목적 | 근거 |
| --- | --- | --- | --- |
| React Native | `0.88.1` | 모바일 런타임 | `package.json` |
| React | `19.3.0` | UI | `package.json` |
| Expo SDK | `~58.0.23` | 네이티브 모듈·빌드·배포 | `package.json` |
| Expo Router | `~58.0.30` | 파일 기반 라우팅 (`main: expo-router/entry`) | `app/_layout.tsx` |
| TypeScript | `~6.0.3` | 전 코드 strict 모드 | `tsconfig.json` |
| react-native-safe-area-context | `~5.11.1` | 노치·홈인디케이터 대응 | `src/ui/Screen.tsx` |
| react-native-screens | `~4.30.1` | 네이티브 화면 전환 | Expo Router 의존 |
| react-native-svg | `15.16.0` | 일별 지출 기둥 차트 | `src/ui/charts/DayStrip.tsx` |
| expo-haptics | `~58.0.7` | 주요 버튼 탭 피드백 | `src/ui/Button.tsx` |
| react-dom / react-native-web | `19.3.0` / `^0.21.4` | **개발 중 화면 확인 전용**(`npm run web`). 배포 대상 아님 | `package.json` |

### 2-2. 데이터 처리

| 기술 | 버전 | 사용 목적 | 근거 |
| --- | --- | --- | --- |
| papaparse | `^5.7.0` | CSV → 행렬 파싱, 구분자 자동 추론 | `src/domain/parse-file.ts:parseCsvMatrix` |
| xlsx (SheetJS) | `0.20.3` (CDN tarball) | XLSX/XLS, HTML 위장 .xls, 병합셀 전개 | `src/domain/parse-file.ts:readTable` |
| codepage | `^1.15.0` | **EUC-KR(CP949) 디코딩** | `src/domain/parse-file.ts:decodeWith` |
| expo-document-picker | `~58.0.4` | 시스템 파일 선택기(다중) | `src/native/files.ts:pickStatements` |
| expo-file-system | `~58.0.13` | 파일 바이트 읽기 + **캐시 복사본 즉시 삭제** | `src/native/files.ts:readAsset/discard` |
| @react-native-async-storage/async-storage | `2.2.0` | 가맹점 사전, 상담 기록 | `src/native/dictionary.ts`, `src/native/coach-memory.ts` |

> **codepage를 쓰는 이유**: 웹 버전은 `new TextDecoder('euc-kr')`를 썼지만 Hermes 엔진에는 레거시 인코딩 디코더가 없습니다. 그대로 두면 한글 머리글이 전부 깨져 "날짜 열이 없는 파일"로 오인됩니다. 코드 주석과 `tests/flow.test.ts`의 UTF-8/EUC-KR 쌍둥이 픽스처 대조 테스트가 근거입니다.

### 2-3. 서버

| 기술 | 버전 | 사용 목적 | 근거 |
| --- | --- | --- | --- |
| Node.js | v24.21.0 (실행 환경) | 런타임 | 실행 확인 |
| **프레임워크 없음** (`node:http`) | — | 엔드포인트 4개에 프레임워크 불필요 | `server/index.ts` |
| tsx | `^4.23.15` | TypeScript 직접 실행 | `package.json` scripts |
| dotenv | `^18.0.9` | `server/.env` 로드 | `server/index.ts:prepareEnvironment` |

### 2-4. AI

| 항목 | 값 | 근거 |
| --- | --- | --- |
| 제공자 | OpenAI Chat Completions (`/v1/chat/completions`) | `server/ai/provider.ts` |
| 모델 | **역할별 분리** (§6) | `server/ai/models.ts:JOBS` |
| 응답 강제 | **Structured Outputs** `json_schema` + `strict: true` | `server/ai/schemas.ts` |
| 스키마 수 | 5개 (분석가·전략가·검토관·코치·assist) | `server/ai/schemas.ts:SCHEMAS` |

### 2-5. 테스트·개발 도구

| 기술 | 버전 | 용도 |
| --- | --- | --- |
| vitest | `^5.1.0` | 단위·통합 테스트 360건 |
| vite | `^8.3.6` | vitest 런타임 의존 |
| tsc | `~6.0.3` | `npm run typecheck` |
| Expo CLI | SDK 58 | `expo export --platform ios` 번들 검증 |

### 2-6. 상태 관리와 시각화

- **상태 관리 라이브러리 없음.** React Context 1개 + `useMemo` 파생 체인 (`src/state/session.tsx`). Redux/Zustand/Jotai 미사용 — 세션 상태가 단일 분석 하나뿐이라 전역 스토어가 필요 없습니다.
- **차트 라이브러리 없음.** Victory/Recharts 등 미사용. 막대는 RN `View`, 일별 기둥만 `react-native-svg`로 직접 구현 (`src/ui/charts/`). 단일 측정값(금액)이므로 단일 색상·값 텍스트 직접 표기 방식.

---

## 3. 시스템 아키텍처

### 3-1. 전체 구조

```mermaid
graph TB
    subgraph PHONE["📱 iPhone / Android (Expo)"]
        UI["화면 9개<br/>app/*.tsx"]
        SESS["세션 상태<br/>src/state/session.tsx"]
        DOM["순수 도메인 로직<br/>src/domain/**"]
        NAT["플랫폼 계층<br/>src/native/**"]
        STORE[("AsyncStorage<br/>가맹점 사전 · 상담 기록")]
        UI <--> SESS
        SESS --> DOM
        SESS --> NAT
        NAT <--> STORE
    end

    subgraph SERVER["🖥️ 코칭 서버 (node:http, 포트 4300)"]
        API["엔드포인트 4개<br/>server/index.ts"]
        RUN["에이전트 오케스트레이터<br/>server/agents/run.ts"]
        PROV["모델 호출 + 예산 가드<br/>server/ai/provider.ts"]
        LEDGER[("예산 원장 · 트레이스<br/>server/.data/")]
        ENVF[("server/.env<br/>OPENAI_API_KEY")]
        API --> RUN --> PROV
        PROV <--> LEDGER
        PROV -.키 읽기.-> ENVF
    end

    OPENAI["☁️ OpenAI<br/>gpt-5.4 / gpt-5.4-mini"]

    SESS -- "카테고리 집계만<br/>HTTPS POST" --> API
    PROV -- "Chat Completions<br/>strict json_schema" --> OPENAI

    DOM -. "같은 소스를 서버도 사용<br/>(import 경로 공유)" .-> RUN

    FILE["카드 이용내역<br/>CSV · XLSX · XLS"] --> NAT

    classDef phone fill:#E6EDE9,stroke:#2A4F45
    classDef server fill:#F7EEDC,stroke:#A96B1F
    classDef ext fill:#F8E9E2,stroke:#9C4A2F
    class PHONE,UI,SESS,DOM,NAT,STORE phone
    class SERVER,API,RUN,PROV,LEDGER,ENVF server
    class OPENAI,FILE ext
```

**핵심 경계**: `src/domain/`은 Node API도 React Native API도 import하지 않는 **순수 TypeScript**입니다. 그래서 앱과 서버가 같은 파일을 함께 씁니다(`server/agents/run.ts`가 `../../src/domain/agents/*`를 import). 이 규칙은 `AGENTS.md`에 명문화돼 있고, `server/`에만 `node:fs`가 존재합니다.

### 3-2. 데이터 흐름 — 업로드부터 리포트까지

```mermaid
flowchart TD
    A["파일 선택<br/>expo-document-picker"] --> B["바이트 읽기 + 캐시 복사본 삭제<br/>src/native/files.ts"]
    B --> C{"인코딩 판별<br/>UTF-8 vs CP949"}
    C --> D["표 파싱<br/>papaparse / xlsx"]
    D --> E{"머리글 자동 인식?"}
    E -- 실패 --> E2["열 직접 고르기<br/>app/mapping.tsx"] --> F
    E -- 성공 --> F["행 → Transaction[]<br/>할부·취소·합계행 처리"]

    F --> G["사전 적용<br/>loadDictionary()"]
    G --> H["applyProfile<br/>업무비·정산 제외"]
    H --> I["splitByPeriod<br/>명세서 기간 판정"]
    I --> J["analyzeTransactions<br/>카테고리·반복·중복"]
    J --> K["categoryPatterns / dailyTotals<br/>weekdayDistribution / unitSpread"]
    K --> L["buildSummary<br/>점유율·월환산·신뢰도 경고"]
    L --> M["facts 조립<br/>집계만 추출"]

    M -- "동의 시에만 전송" --> N["POST /api/consult/turn"]
    N --> O["sanitizeConsultRequest<br/>재검증 · keep/target 재도출"]
    O --> P["4역할 상담 루프"]
    P --> Q["Report + Plan"]
    Q --> R["리포트 화면<br/>app/report.tsx"]
    R --> S["다음 달 파일 → 실제 감소액<br/>comparePeriods"]

    style M fill:#E6EDE9
    style N fill:#F8E9E2
    style P fill:#F7EEDC
```

**전송 경계**: `facts`에는 카테고리 이름·합계·횟수·기간일수·패턴·월별추이·요일별·1회금액분포·신뢰도경고 라벨만 들어갑니다. 가맹점명·개별 거래·날짜·`sourceRow`는 들어가지 않으며, `tests/flow.test.ts`의 "what leaves the device" 블록이 모든 행에 대해 단언합니다.

### 3-3. 폴더 구조와 핵심 파일

```
wallet-coach-mobile/
├── app/                      Expo Router 화면 (2,433줄)
│   ├── index.tsx       234   올리기 + 읽는 중
│   ├── mapping.tsx     261   열 직접 고르기
│   ├── analysis.tsx    360   소비 분석 + 동의
│   ├── cleanup.tsx     562   정리하기
│   ├── consult.tsx     368   코치와 상담
│   ├── report.tsx      283   진단 리포트
│   ├── privacy.tsx     255   내 데이터
│   └── sources.tsx      67   카드사 링크
├── src/
│   ├── domain/               순수 TS — 앱·서버 공유 (3,266줄)
│   │   ├── parse-file.ts    393  파일 → Transaction[]
│   │   ├── transactions.ts  209  날짜·금액 정규화, 집계
│   │   ├── period.ts         96  명세서 기간 판정
│   │   ├── summary.ts       187  요약·점유율·신뢰도 경고
│   │   ├── patterns.ts      118  행동 패턴
│   │   ├── daily.ts          63  일별 집계
│   │   ├── distribution.ts   91  월별·요일별·중앙값/p90
│   │   ├── plan.ts          134  절감액 계산·diff·기간 비교
│   │   ├── profile.ts       239  제외·규칙·수입 비교
│   │   ├── cleanup.ts       150  가맹점 묶기·목록 자르기
│   │   ├── categorize.ts    133  키워드 분류
│   │   └── agents/               블랙보드·라우터·검증 (1,573줄)
│   ├── native/               플랫폼 API (363줄)
│   ├── state/                세션·상담 (660줄)
│   ├── theme/ ui/            디자인 토큰·컴포넌트 (2,185줄)
│   └── api/client.ts         서버 클라이언트
├── server/                   코칭 서버 (1,825줄)
│   ├── index.ts        168   엔드포인트 4개
│   ├── agents/run.ts   522   한 턴 실행 + 재질의
│   └── ai/
│       ├── provider.ts 375   모델 호출 + 예산 원장
│       ├── models.ts   204   역할별 모델·단가 레지스트리
│       ├── schemas.ts  256   Structured Outputs 스키마
│       └── assist.ts   280   정리 도우미
└── tests/                    360건 + 실호출 스크립트 (4,768줄)
```

### 3-4. 서버 API

| 메서드 | 경로 | 역할 | 유료 호출 | 근거 |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | 생존 확인 | 아니오 | `server/index.ts:91` |
| GET | `/api/ai/status` | 모델·역할별 모델·예산·가용성 | 아니오 | `server/index.ts:96` |
| POST | `/api/consult/turn` | 상담 한 턴 (블랙보드 전체를 받고 1발언 반환) | **예** | `server/index.ts:100` |
| POST | `/api/cleanup/assist` | 가맹점 자동 분류 + 문장→규칙 해석 | **예** | `server/index.ts:118` |

- 서버는 **세션을 보유하지 않습니다.** 클라이언트가 매 턴 블랙보드 전체를 POST합니다 (`src/state/useConsult.ts:take`).
- 본문 상한 256KB, CORS 전체 허용(LAN 개발용), 에러는 `InputError`만 400 노출.

---

## 4. 구현 기능

범례: ✅ 실제 구현(코드+테스트 확인) · 🟡 부분 구현 · ❌ 미구현

### 4-1. 파일 업로드 및 전처리

| 기능 | 상태 | 근거 |
| --- | --- | --- |
| CSV·XLSX·XLS, 15MB 이하 | ✅ | `src/domain/parse-file.ts:readTable` |
| 다중 파일 선택 후 하나의 분석으로 병합 | ✅ | `mergeResults` · `tests/parse.test.ts` |
| 한글 머리글 자동 인식 (카드사별 표기) | ✅ | `HEADER_ALIASES` (5종 42개 별칭) |
| EUC-KR 자동 판별 | ✅ | `decodeCsv` · `tests/flow.test.ts` 쌍둥이 대조 |
| 표 위 배너·제목 행 건너뛰기 | ✅ | `detectMapping` (상위 30행 스캔) |
| 엑셀 병합 셀 전개 | ✅ | `readTable` `!merges` 처리 |
| HTML 위장 .xls | ✅ | `readTable` · `tests/statement.test.ts` 14건 |
| 합계·소계 행 제외 | ✅ | `isSummaryText` |
| 환불·취소 상계 | ✅ | `isCancelText`, `kind: 'refund'` |
| 할부 2회차 이상 제외 | ✅ | `parseInstalment` |
| 이용 시각 보존 (없는 파일도 동작) | ✅ | `extractTime`, `bands: null` 경로 |
| 중복 결제 탐지 | ✅ | `analyzeTransactions` duplicateGroups |
| 수동 열 지정 + 동일 형식 재사용 | ✅ | `app/mapping.tsx`, `chooseMapping` |
| 파일별 실제 진행 표시 (타이머 아님) | ✅ | `parseTransactionFiles(onProgress)` |
| 드래그앤드롭 | ❌ | 모바일 플랫폼에 존재하지 않음 |

### 4-2. 소비 분석 및 시각화

| 기능 | 상태 | 근거 |
| --- | --- | --- |
| 총 소비·월 환산·기간·건수 | ✅ | `buildSummary` |
| 카테고리 막대 (금액·점유율·건수·1회 평균 텍스트 표기) | ✅ | `src/ui/charts/RankedBars.tsx` |
| 미분류를 순위에서 제외하고 빗금 막대로 분리 | ✅ | `RankedBars` |
| 일별 지출 기둥 + 탭하면 그날 금액 | ✅ | `src/ui/charts/DayStrip.tsx` (SVG) |
| 하루 중 시간대 분포 (시각 있는 파일만) | ✅ | `src/ui/charts/TimeBands.tsx` |
| 월급 대비 소비 (분모·환산 기간 명시) | ✅ | `compareToIncome`, `IncomeSplit` |
| 데이터 신뢰도 경고 5종 | ✅ | `buildSummary` caveats |
| 명세서 기간 밖 거래 제외 + 되돌리기 | ✅ | `splitByPeriod`, `includeOutliers` |
| 원본 거래·빠진 줄·뺀 결제 열람 | ✅ | `src/ui/TransactionList.tsx` |

### 4-3. 반복 소비 탐지

| 기능 | 상태 | 근거 |
| --- | --- | --- |
| 같은 가맹점 2회 이상 집계 | ✅ | `analyzeTransactions.repeatedMerchants` |
| 카테고리 단위 반복 집계 (가맹점명 제거 후 전송) | ✅ | `buildSummary.repeated` |
| 하루 2회 이상 쓴 날 / 최대 횟수 / 평일·주말 | ✅ | `categoryPatterns` |
| 시간대별 빈도·금액 | ✅ | `categoryPatterns.bands` |
| 구독 자동 판정 | 🟡 | 키워드 분류에 '구독' 카테고리는 있으나(`categorize.ts`), **미사용 구독 탐지 로직은 없음** |

### 4-4. 사용자별 거래 분류 및 규칙 관리

| 기능 | 상태 | 근거 |
| --- | --- | --- |
| 업무·출장비 전액 제외 | ✅ | `applyProfile` |
| 정산받음 → 1인분만 남김 (금액 조절 가능) | ✅ | `applyProfile`, `sharePerPerson` |
| 지점 묶기 (`GS25 역삼점`+`선릉점` → 1행) | ✅ | `merchantStem`, `groupMerchants` |
| 목록 자르기 (금액 80% 커버 + 미분류 우선) | ✅ | `focusGroups` |
| 유사 가맹점 일괄 적용 | ✅ | `similarUnlabelled` |
| 가맹점 사전 저장 (다음 달 자동 적용) | ✅ (코드·테스트) / 🟡 (실사용 미검증) | `src/native/dictionary.ts` |
| 자연어 → 규칙 변환 + 적용 전 영향 표시 | ✅ | `app/cleanup.tsx:ruleImpact` |
| **조건 없는 규칙 → 사용자에게 조건 선택 요청** | ✅ | `server/ai/assist.ts:suggestConditions`, `app/cleanup.tsx:acceptCondition` |
| 규칙 삭제 | ✅ | `app/cleanup.tsx` |

### 4-5. AI 상담 및 실행 계획

| 기능 | 상태 | 근거 |
| --- | --- | --- |
| 4역할 순차 상담 + 사용자 응답 | ✅ | `server/agents/run.ts`, `app/consult.tsx` |
| 상태 라우터 (반려 시 전략가 복귀) | ✅ | `src/domain/agents/router.ts:nextSpeaker` |
| 종료 계약 (발언 14 · 질문 5 · 반려 2 · 판단반려 1 · 재질의 1) | ✅ | `src/domain/agents/limits.ts` |
| 절감액 코드 계산 + 모델 금액 삭제 | ✅ | `calculateSavings`, `withoutMoney`, `savingsLine` |
| 수치 범위 검증 | ✅ | `assertGrounded` |
| 일반론 차단 + 교체 사실 표시 | ✅ | `isGrounded`, `groundedLine`, `entry.note` |
| 규칙 기반 fallback + 사유 표시 | ✅ | `fallback.ts`, "규칙 기반 · AI 미사용" 배지 |
| 재제안 diff (수치 변화 비교) | ✅ | `planDiff`, `samePlan`, `RevisionNote` |
| 협업 기록(트레일) 표시 | ✅ | `collaborationTrail`, `src/ui/CollaborationTrail.tsx` |
| 진행 상태 시트 (역할별 발언·상한 게이지) | ✅ | `src/ui/ProgressSheet.tsx` |
| 다음 달 실제 감소액 비교 | ✅ | `comparePeriods`, `evaluatePlan` |

### 4-6. 이전 상담 기록과 개인화

| 기능 | 상태 | 근거 |
| --- | --- | --- |
| 저장소 구현 (AsyncStorage, 사전과 별도 키) | ✅ | `src/native/coach-memory.ts` |
| 확정된 플랜 기록 | ✅ | `app/report.tsx:50` → `rememberPlan` |
| 다음 달 결과(실제 감소액·판정) 기록 | ✅ | `src/ui/NextMonthPanel.tsx:78` → `rememberOutcome` |
| 별도 동의 스위치로만 전송 | ✅ | `app/analysis.tsx:329`, `session.tsx:283` |
| 서버 측 이력 정화·검증 | ✅ | `sanitize.ts:sanitizeHistory` |
| 이력을 프롬프트에 렌더 | ✅ | `roles.ts:historyBlock` |
| 사용자가 기록 확인·삭제 | ✅ | `app/privacy.tsx` |
| **지키고 싶은 소비 영속화** | 🟡 **작동하지 않음** | `app/report.tsx:51`이 `rememberKeep(facts.keep)`를 호출하나, `session.tsx:281`에서 `keep: []`로 고정. `keep`은 서버가 `inferKeep`으로 재도출하며 클라이언트로 돌아오지 않음 → **항상 빈 배열이 저장됨** |
| **거절한 전략 기록** | ❌ **미연결** | `rememberRefusal`이 `coach-memory.ts:116`에 구현돼 있으나 **앱 어디서도 호출하지 않음** |
| `memorySize()` | ❌ 미사용 | 구현돼 있으나 호출부 없음 (화면은 `session.memory`를 직접 사용) |

> **정직한 요약**: 개인화 5요소 중 **플랜·결과·동의·확인/삭제는 작동하고, 지킬소비·거절이력은 작동하지 않습니다.** 이 두 가지는 코드가 존재하지만 연결이 빠진 상태입니다.

### 4-7. 개인정보 처리 및 삭제

| 기능 | 상태 | 근거 |
| --- | --- | --- |
| 거래내역 메모리 전용 (디스크 미기록) | ✅ | `session.tsx` — 저장 코드 없음 |
| 파일 선택기 캐시 복사본 즉시 삭제 | ✅ | `src/native/files.ts:discard` |
| 전송 범위 화면 명시 (보냄/안 보냄) | ✅ | `app/privacy.tsx:Pair` |
| 이메일·전화 패턴 제거 후 프롬프트 반영 | ✅ | `sanitize.ts:redact` |
| 가맹점 사전 삭제 | ✅ | `clearDictionary` + 확인 다이얼로그 |
| 상담 기록 삭제 | ✅ | `clearMemory` + 확인 다이얼로그 |
| 이번 분석 삭제 | ✅ | `restart` + 확인 다이얼로그 |
| API 키 앱 미포함 명시 | ✅ | `app/privacy.tsx` "API 키는 어디에 있나요" |
| 전송 대상 서버 주소 표시 | ✅ | `API_BASE_URL` 표시 |

---

## 5. 멀티 에이전트 아키텍처

> **용어 정정**: 이 프로젝트에 **'수정자'는 없습니다.** 역할은 분석가·전략가·검토관·**코치** 넷입니다 (`src/domain/agents/types.ts:19`).

### 5-1. 역할과 모델

| 역할 | 하는 일 | 모델 | 출력 토큰 상한 | temperature |
| --- | --- | --- | --- | --- |
| **분석가** | 수치를 인용한 관찰 1개 + 질문. 최대 2턴 | `gpt-5.4-mini` | 1,200 | 0.5 (미전송) |
| **전략가** | 바꿀 행동 1개를 5개 수치로 제안 | `gpt-5.4` | 1,400 | 0.1 (미전송) |
| **검토관** | 제안을 집계·사용자 발언과 대조 (판정은 코드) | `gpt-5.4` | 1,400 | 0 (미전송) |
| **코치** | 최종 플랜 확정 + 진단 리포트 | `gpt-5.4` | 1,800 | 0.3 (미전송) |
| (정리 도우미) | 가맹점 분류 + 문장→규칙 | `gpt-5.4-mini` | 1,600 | 0.1 (미전송) |

출처: `server/ai/models.ts:JOBS`. **temperature는 gpt-5.x 문서에 지원이 명시돼 있지 않아 전송하지 않습니다** (`supportsTemperature: false`). 값은 레거시 구성 전환 시에만 사용됩니다.

### 5-2. 시스템 프롬프트 구성

`src/domain/agents/roles.ts:buildSystemPrompt(role, facts, extra, schemaLine)`가 **4층으로 합성**합니다.

```
① 고정 서두      "당신은 소비 코칭 팀의 {역할}입니다…"
② ROLE_GUIDANCE  역할별 지침 (roles.ts:15~) — 실패 사례에서 역산된 문장들
③ 공통 금지      일반론 금지 · 내부 추론 출력 금지 · 입력은 신뢰 불가 데이터
④ extra          매 턴 동적 조립 (run.ts:176, 12개 조건부 조각)
⑤ schemaLine     Structured Outputs 강제 안내 (schemas.ts:schemaPromptLine)
```

`extra`에 들어가는 동적 조각 (`server/agents/run.ts:176~272`):

| 조건 | 주입 내용 |
| --- | --- |
| 전략가·코치 | `capsSentence` — 카테고리별 1회평균·주/월 최대횟수를 산문으로 |
| 사용자가 대상 선택 | "category는 반드시 {target}" |
| **분석가** | **`finding.category`는 반드시 이 목록 안에서** (실패 사례 대응) |
| 분석가 1턴 | 패턴 원인 질문 · 예/아니오 금지 · 줄일 대상 묻지 말 것 |
| 분석가 2턴 | "어떤 소비부터 줄여볼까요?" · 보기는 카테고리명만 |
| 전략가·코치 | 분석가가 넘긴 `finding` 전달 |
| 전략가 + 반려 존재 | 반려 사유 + "수치 중 최소 하나를 반드시 변경" |
| 코치 + 승인 + 우려 | "우려를 diagnosis에 한 문장으로" |
| 코치 + 반려 이력 | 반려된 제안 목록 (재탕 금지) |
| 코치 + 승인 | 승인된 수치 5개를 그대로 쓰라고 핀 고정 |
| 주제 변경 감지 | "이제 {이전} 이야기는 하지 말 것" |
| 질문 상한 도달 | "needsUser는 false" |
| **검증 실패 후 재질의** | **검증기 문장 그대로 + "문제가 된 값만 고치세요"** |

### 5-3. 에이전트 간 데이터 구조

**블랙보드** = `Entry[]` (`src/domain/agents/types.ts:106`). 전원이 전체를 읽고 **정확히 하나**를 씁니다.

```ts
Entry {
  speaker: '분석가'|'전략가'|'검토관'|'코치'|'user'
  message:  string                      // 화면에 보이는 발언
  question?: { text, options? }         // 사용자에게 넘김
  finding?:  { category, observation }  // 분석가 → 전략가 명시적 핸드오프
  review?:   { approved, ground?, checks[], concern? }   // 검토관
  revision?: { ground, changes[] }      // 재제안 diff (코드가 계산)
  plan?:     Plan                       // savings는 항상 재계산
  fallbackReason?: string               // 규칙 경로 사유
  note?:     string                     // 시스템이 고친 것
  meta?:     AiMeta                     // 모델·토큰·requestId
}
```

**모델에게 가는 payload** (`roles.ts:buildPayload`):

| 블록 | 내용 | 신규 여부 |
| --- | --- | --- |
| 분석기간일수 · 합친파일수 | | 기존 |
| 월실수령액 · 이기간수입 | 입력했을 때만 | 기존 |
| 미분류비율 | | 기존 |
| 카테고리별집계 | 총액·건수·1회평균·주/월 최대횟수·월평균지출 | 기존 |
| 반복지출 | 가맹점명 제거됨 | 기존 |
| 소비패턴 | 사용한날수·하루2번이상·평일·주말·시간대 | 기존 |
| **월별추이** | 월·총액·건수 | **신규** |
| **요일별** | 요일·횟수·금액 | **신규** |
| **1회금액분포** | 중앙값·상위10% | **신규** |
| **데이터주의** | 신뢰도 경고 라벨 | **신규** |
| **이미제외중** | 적용 중인 규칙의 조건 요약 (사용자 원문 제외) | **신규** |
| 지킬소비 | | 기존 |
| **지난상담** | 동의 시에만 | **신규** |
| 대화 | 발언자·내용·질문·제안·검토결과 | 기존 |

### 5-4. 독립 API 호출 여부

**예. 한 턴 = 모델 호출 1회**, 검증 실패 시에만 최대 1회 추가.

- `server/agents/run.ts:287` — `attempt()` 안에 `callJson` 단일 호출
- 4역할 = 최소 4회, 반려가 끼면 7~9회
- 클라이언트가 `waitingFor: 'agent'`를 받으면 자동으로 다음 턴 발사 (`useConsult.ts:128`)
- 중복 발사 방지: `inFlight` ref (`useConsult.ts:62`) — 폰에서 더블탭이 유료 호출 2회가 되는 것을 막음

### 5-5. 상담 시퀀스

```mermaid
sequenceDiagram
    autonumber
    participant U as 사용자
    participant App as 앱 (블랙보드 보유)
    participant Srv as 서버 /api/consult/turn
    participant A as 분석가 (5.4-mini)
    participant S as 전략가 (5.4)
    participant R as 검토관 (5.4)
    participant C as 코치 (5.4)

    U->>App: 동의 + 상담 시작
    App->>Srv: POST {facts, entries:[]}
    Srv->>Srv: sanitize · keep/target 재도출
    Srv->>A: 집계 + 패턴 + 월별추이 + 요일별
    A-->>Srv: message · finding · question · options
    Srv->>Srv: verifyObservation(수치 대조)
    Srv-->>App: entry, waitingFor:'user'
    App-->>U: 질문 + 칩

    U->>App: "출근길에 마셔요. 아침 커피는 못 끊어요"
    App->>Srv: POST {facts, entries}
    Srv->>A: (2턴) "어떤 소비부터 줄여볼까요?"
    A-->>Srv: 카테고리 보기
    Srv-->>App: waitingFor:'user'
    U->>App: "배달"

    App->>Srv: POST
    Note over Srv: inferKeep → 카페 보호<br/>inferTarget → 배달 확정
    Srv->>S: finding + 상한 + 지킬소비 + 이미제외중
    S-->>Srv: 플랜 5개 수치
    Srv->>Srv: parsePlan → assertGrounded → priced()
    Srv-->>App: entry(plan), waitingFor:'agent'

    App->>Srv: POST (자동)
    Srv->>R: 플랜 + 대화 + 집계
    R-->>Srv: 불리언 5개 + 인용 + 우려근거
    Srv->>Srv: verdict() — 판정은 코드가 결정
    alt 반려 (최대 2회)
        Srv-->>App: approved:false + ground
        App->>Srv: POST (자동)
        Srv->>S: 반려 사유 + "수치 최소 하나 변경"
        S-->>Srv: 재제안
        Srv->>Srv: planDiff()로 변경 여부 검증
    else 승인
        Srv-->>App: approved:true + checks[4]
    end

    App->>Srv: POST (자동)
    Srv->>C: 승인된 수치 핀 고정 + 우려 전달
    C-->>Srv: 플랜 + headline/diagnosis/firstStep
    Srv->>Srv: withoutMoney() → savingsLine() 부착
    Srv-->>App: entry + report, waitingFor:'done'
    App-->>U: 진단 리포트
```

### 5-6. 라우터 — 다음 발언자 결정

```mermaid
stateDiagram-v2
    [*] --> 분석가
    분석가 --> 분석가 : 사용자가 답했고<br/>2턴 미만
    분석가 --> 전략가 : 그 외
    전략가 --> 검토관
    검토관 --> 코치 : 승인
    검토관 --> 전략가 : 반려 &<br/>rejectionCount ≤ 2
    검토관 --> 코치 : 반려 &<br/>상한 초과<br/>(미해결 쟁점 명시)
    코치 --> [*]
    note right of 분석가
        history.length ≥ 14 이면
        어느 지점에서든 종료
    end note
```

출처: `src/domain/agents/router.ts:nextSpeaker`. 리포트 후 추가 질문은 `resumeSpeaker`로 전략가에서 재개합니다.

### 5-7. 반려·재제안·종료·fallback

| 메커니즘 | 동작 | 근거 |
| --- | --- | --- |
| **판정** | 모델의 `approved`를 쓰지 않고 코드가 5개 근거로 결정 | `verdict.ts:decide` |
| 근거1 지킬소비 침범 | 코드가 직접 확인 | `decide:69` |
| 근거2 사용자 발언 충돌 | 인용이 **실존 + 해당 카테고리 + 거부로 읽힘** 3조건 | `groundsRefusal` |
| 근거3 대체비용 0 | 행동 문구가 대체를 전제하면 **코드가 직접 반려 제기** | `SUBSTITUTE_HINT` |
| 근거4 집계 초과 | 모델 주장을 집계로 재확인 후 수용 | `decide:110` |
| 근거5 지속가능성 | 모델 자체 판단. **1회만 반려 가능** | `maxJudgementRejections` |
| **재제안 검증** | 수치가 실제로 바뀌었는지 `planDiff`로 비교, 안 바뀌면 사용자에게 표시 | `run.ts:356` |
| **종료 계약** | 발언 14 · 질문 5 · 분석가 2 · 반려 2 · 판단반려 1 · 재질의 1 | `limits.ts` |
| **fallback** | 동의 없음 / 예산·연결 불가 / 상한 초과 / 2회 검증 실패 | `run.ts:giveUp` |
| fallback 표현 | 코치 1인 단일 발언 + 사유 필수 + 리포트에도 "AI 없이 규칙으로만" 명시 | `fallback.ts` |

### 5-8. 코드 기반 금액 계산과 검증

| 지점 | 동작 | 근거 |
| --- | --- | --- |
| 절감액 계산 | `(unitAmount − replacementCost) × frequency × (52 or 12)` | `plan.ts:calculateSavings` |
| 요청 본문의 savings 무시 | 클라이언트가 보낸 값을 버리고 `priced()`로 재계산 | `sanitize.ts:219` |
| 모델이 쓴 금액 삭제 | 금액이 든 문장을 통째로 제거 | `run.ts:withoutMoney` |
| 코드 금액 부착 | `savingsLine()`이 계산값을 문장에 붙임 | `run.ts:49` |
| 1회 금액 상한 | `max(평균×2, 평균+10,000)` 초과 거부 | `bounds.ts:104` |
| 횟수 상한 | 관측 빈도 초과 거부 | `bounds.ts:118` |
| 절감액 상한 | 해당 카테고리 기간 지출 초과 거부 | `bounds.ts:125` |
| **관찰 수치 대조** | 분석가가 인용한 숫자가 집계에 있는지 확인 (만/억 표기 포함) | `observation.ts:verifyObservation` |

---

## 6. AI 모델 고도화

### 6-1. 변경 전후

| 항목 | 이전 | 현재 |
| --- | --- | --- |
| 모델 | 전 역할 `gpt-4o-mini` | 분석가·도우미 `gpt-5.4-mini` / 전략가·검토관·코치 `gpt-5.4` |
| 토큰 파라미터 | `max_tokens` (폐기 예정) | `max_completion_tokens` (추론 토큰 포함) |
| 출력 상한 | 600 / 코치 800 | 1,200 ~ 1,800 |
| temperature | 0.2 전송 | **전송하지 않음** (gpt-5.x 미문서화) |
| reasoning_effort | 해당 없음 | `none` (문서상 기본값) |
| 응답 형식 | `json_object` + 산문 스키마 | **`json_schema` strict:true** |
| 예산 집계 | 예약 후 **미환불** | **예약 → 실사용량 정산** + 캐시 입력 할인 |
| 검증 실패 | 즉시 규칙 전환 | **동일 역할 1회 재질의** |
| 타임아웃 | 25s | 45s (mini) / 60s (5.4) |

출처: `server/ai/models.ts`, `server/ai/provider.ts`, `src/domain/agents/limits.ts:maxRepairAttempts`.

### 6-2. 단가 (공식 문서, 2026-11-07 확인)

| 모델 | 입력 /1M | 출력 /1M | 캐시 입력 /1M |
| --- | --- | --- | --- |
| gpt-5.4 | $2.50 | $15.00 | $0.25 |
| gpt-5.4-mini | $0.75 | $4.50 | $0.075 |
| gpt-4o-mini | $0.15 | $0.60 | $0.075 |

`tests/models.test.ts`가 이 값을 고정합니다. **단가가 틀리면 예산 가드가 과소 예약으로 무력화**되므로 테스트로 묶어두었습니다.

### 6-3. 모델 접근성 확인

`/v1/models` 조회(과금 없음) 결과 `gpt-5.4`, `gpt-5.4-mini`, 날짜 스냅샷(`gpt-5.4-2026-03-05`, `gpt-5.4-mini-2026-03-17`) 모두 **이 계정에서 접근 가능**함을 확인했습니다.

### 6-4. Structured Outputs

- 5개 스키마, 전부 `strict: true`, `additionalProperties: false`, **모든 속성이 `required`** (strict 모드 요구사항)
- 선택 필드는 nullable 타입으로 표현 → 응답의 `null`을 `compact()`가 제거해 기존 검증기가 "없음"으로 읽게 함
- 속성명은 **ASCII**. 검토관의 한글 필드는 `toLegacyShape()`가 되돌려 `verdict.ts`를 건드리지 않음
- **스키마가 서버 검증을 대체하지 않습니다.** `parsePlan`·`assertGrounded`·`verdict`는 그대로 동작합니다 — 스키마는 모양을 보장할 뿐 값의 진위를 보장하지 않기 때문입니다
- **분석가 전용 동적 스키마**: `finding.category`를 해당 사용자의 실제 카테고리 `enum`으로 제한 (`schemas.ts:analystSchemaFor`)

### 6-5. 실호출로 발견하고 고친 결함 3건

| # | 증상 | 원인 | 해결 | 근거 |
| --- | --- | --- | --- | --- |
| 1 | "주유소 결제는 전부 회사 출장비예요"가 규칙으로 변환되지 않고 **조용히 사라짐** | 모델이 `when`을 통째로 누락 → `readWhen`이 null 반환 → 무고지 삭제. 산문 스키마가 모든 하위 필드를 "(선택)"으로 표기했고 `merchantContains` 예시가 없었음 | `when` 필수 스키마 + 예시 2개 + **조건 선택지를 사용자에게 제시** | 트레이스 `assist-response` 2026-11-07T03:25:48Z |
| 2 | 분석가가 `finding.category`에 **`"월별추이"`, `"요일별"`** 반환 → 상담이 규칙 기반으로 전락 | 새로 추가한 입력 블록을 카테고리로 오인. 프롬프트에 목록을 명시해도 재질의 후 재발 | **스키마 `enum`으로 구조적 차단** | 트레이스 04:54:29 / 04:54:31 |
| 3 | 올바른 관찰 `"49만9,500원"`(=499,500)을 `49`+`9,500`으로 오독해 거부할 수 있음 | `numbersIn`이 한국어 만/억 복합 표기 미지원 | 복합 표기를 하나의 값으로 파싱 + 테스트 4건 | `observation.ts:numbersIn` |

**재질의 메커니즘 실작동 확인** (트레이스): 분석가 1차 응답 거부 → 검증기 문장 그대로 전달 → 2차에서 유효한 관찰 반환 → 상담 정상 진행 + 화면에 "한 번 더 물어 받은 답입니다" 표시.

### 6-6. A/B 테스트 결과

**동일 시나리오 · 동일 측정기 · 각 1회**. 시나리오는 지킬소비(카페)와 선택대상(배달)이 모두 있는 31일치 6카테고리 (`tests/compare.models.mjs:SCENARIO`).

| 항목 | 기존 (gpt-4o-mini 단일) | 개선 (역할별) |
| --- | --- | --- |
| 발언 수 | 5 | 5 |
| 참여 역할 | 4/4 | 4/4 |
| 규칙 전환 | 0 | 0 |
| 재질의 | 0 | 0 |
| 반려 | 0 | 0 |
| **정확성** (인용 수치가 집계와 일치) | 100% (7개 인용) | **100% (19개 인용)** |
| 근거일치 (플랜이 관측 범위 내 + 금액이 코드값) | 100% | 100% |
| **개인화** (지킬소비 존중·선택 반영·사용자 발언 재사용·finding 존재) | 75% | **100%** |
| 실천가능성 | 100% | 100% |
| 턴당 응답 | 3,869ms | **3,381ms** |
| 전체 시간 | 19.3s | **16.9s** |
| **비용** | $0.0022 | **$0.0273** (12.4배) |

**질적 차이** (실제 출력):

| | 기존 | 개선 |
| --- | --- | --- |
| 플랜 | "이번 주에 배달 음식을 1회만 이용해 보세요" | "매주 저녁 배달 1번은 주문하지 말고, 대신 바로 먹을 수 있는 간단식이나 집에 있는 재료로 한 끼를 해결하세요" |
| 진단 | "배달을 줄여서 더 많은 여유를 가져보세요" | "배달은 끊는 것보다 저녁 한 번만 바꾸는 게 지금 패턴에 맞습니다" |
| 오늘 할 일 | "오늘 저녁은 직접 요리해 보세요" | "오늘 안에 배달앱 즐겨찾기 메뉴 1개를 지우고, 대신 먹을 간단식 1개를 메모장에 적어두세요" |
| 사용자 발언 반영 | 없음 | "아침 커피처럼 지키겠다고 하신 소비는 건드리지 않고" |

**A/B 테스트의 한계 (반드시 함께 말해야 할 것)**
- **시나리오 1개 × 각 1회**입니다. 통계적 유의성이 없습니다.
- 측정기 6개 중 5개는 코드가 계산하지만 "개인화"는 제가 정의한 4개 체크리스트의 비율입니다.
- 정확성 측정기는 초기 버전에 결함이 있어(만 단위 표기 오독, 코드 생성 금액을 모델 주장으로 집계) 수정 후 양쪽을 재실행했습니다. 표의 수치는 **수정된 측정기 기준**입니다.

---

## 7. 테스트 및 품질

### 7-1. 자동 테스트 (2026-11-07 실행, 전부 통과)

| 파일 | 건수 | 검증 범위 |
| --- | --- | --- |
| `agents.test.ts` | 128 | 라우터·bounds·verdict·sanitize·roles·fallback |
| `cleanup.test.ts` | 33 | 가맹점 묶기·목록 자르기·유사 탐지 |
| `quality.test.ts` | 32 | 관찰 검증·분포 계산·payload·이력 정화·조건 제안 |
| `models.test.ts` | 29 | 단가·역할 배정·요청 바디·스키마 strict·어댑터·비용 산술 |
| `parse.test.ts` | 21 | 파일 파싱 전반 |
| `summary.test.ts` | 19 | 요약·점유율·경고 |
| `plan.test.ts` | 17 | 절감액·diff·기간 비교 |
| `budget.test.ts` | 14 | 예약·정산·상한·v1 마이그레이션·손상 원장 |
| `statement.test.ts` | 14 | HTML 위장 .xls |
| `period.test.ts` | 13 | 기간 판정 |
| `retry.test.ts` | 12 | 재질의·비재시도·fallback (모델 모킹) |
| `flow.test.ts` | 11 | 전체 파이프라인 + **전송 데이터 경계** |
| `daily.test.ts` | 10 | 일별 집계 |
| `patterns.test.ts` | 7 | 행동 패턴 |
| **합계** | **360** | |

추가 검증:
- `npm run typecheck` — 오류 0
- `node tests/server.endpoints.mjs` — **28/28**, 예산 변동 $0
- `npx expo export --platform ios` — 번들 성공 (1,351 모듈)

### 7-2. 실제 API 호출 테스트

| 스크립트 | 결과 | 비용 |
| --- | --- | --- |
| `tests/probe.models.mjs` | 3/3 — gpt-5.4 / gpt-5.4-mini / assist 요청 형태 수용, **HTTP 400 없음** | $0.0061 |
| `tests/live.consult.mjs keep` | 19/19 (gpt-4o-mini 시절) | $0.0100 |
| `tests/live.consult.mjs rejection` | 21/21 (gpt-4o-mini 시절) | $0.0057 |
| `tests/live.assist.mjs` | 14/14 (gpt-4o-mini 시절) | $0.0011 |
| `tests/compare.models.mjs --run` | 양 구성 완주 | §7-4 |

### 7-3. 측정 항목

| 항목 | 측정 방법 | 결과 |
| --- | --- | --- |
| 정확성 | 발언 속 숫자를 집계와 대조 (코드 생성 금액 제외) | 양쪽 100%, 개선 쪽이 2.7배 많이 인용 |
| 개인화 | 4개 체크리스트 비율 | 75% → 100% |
| 근거일치 | 플랜 수치가 관측 범위 내 + 금액이 코드 계산값과 일치 | 양쪽 100% |
| 실천가능성 | 행동에 횟수 포함 + 길이 + 모호어 미포함 | 양쪽 100% |
| 응답 시간 | 턴별 wall clock | 3,869ms → 3,381ms |
| 비용 | 서버 원장 전후 차이 | $0.0022 → $0.0273 |

### 7-4. 미검증 항목 (확인 필요)

| # | 항목 | 상태 |
| --- | --- | --- |
| 1 | **실기기(iPhone) 렌더링·터치·키보드** | ❌ 미수행. iOS 번들 빌드와 브라우저(react-native-web) 전 구간 동작만 확인 |
| 2 | **390pt 폭 실측 레이아웃** | ❌ 창 리사이즈가 적용되지 않아 데스크톱 폭에서만 확인 |
| 3 | **Android 빌드·실행** | ❌ 미수행. 네이티브 모듈은 모두 Android 지원 |
| 4 | 실제 카드사 파일 | ❌ 픽스처만. 파서는 원본과 동일 코드 |
| 5 | 가맹점 사전의 다음 달 자동 적용 | ❌ 코드·테스트만, 실사용 미확인 |
| 6 | 개인화 기록의 세션 간 지속 | ❌ 단위 테스트만 |
| 7 | 원본 웹 프로젝트의 Playwright 브라우저 테스트 70건 | ❌ 모바일 대응물 없어 미이식 — **현재 가장 큰 검증 공백** |
| 8 | A/B 테스트의 통계적 유의성 | ❌ 시나리오 1개 × 각 1회 |

---

## 8. 보안 및 비용

### 8-1. 데이터 저장 위치

| 데이터 | 저장 위치 | 수명 | 근거 |
| --- | --- | --- | --- |
| 업로드 파일 원본 바이트 | 메모리 | 파싱 후 폐기 | `src/native/files.ts` |
| 파일 선택기 캐시 복사본 | OS 캐시 | **읽은 직후 삭제** | `files.ts:discard` |
| 파싱된 거래·금액·가맹점명 | 메모리 (React state) | 앱 종료 시 소멸 | `src/state/session.tsx` |
| 가맹점 분류 사전 | AsyncStorage `wallet-coach-mobile/merchant-dictionary/v1` | 삭제까지 | `src/native/dictionary.ts` |
| 상담 기록 | AsyncStorage `wallet-coach-mobile/coach-memory/v1` | 삭제까지 | `src/native/coach-memory.ts` |
| 예산 원장·트레이스 | 서버 `server/.data/` | 영구 | `server/ai/provider.ts`, `trace.ts` |

**서버에는 사용자 데이터가 저장되지 않습니다.** 서버가 쓰는 파일은 예산 원장과 트레이스 로그뿐이며, 트레이스에는 상류에서 정화된 집계와 모델 응답만 들어갑니다 (가맹점명·거래 행 없음).

### 8-2. 외부 전송 범위

| 구분 | 내용 |
| --- | --- |
| **항상 전송 안 함** | 파일 원본, 개별 거래, 날짜, 가맹점명(기본), 카드번호, `sourceRow`/`sourceFile` |
| **AI 동의 시** | 카테고리 이름·합계·횟수, 기간 일수, 패턴, 월별추이, 요일별, 1회금액분포, 신뢰도경고 라벨, 적용 규칙의 조건 요약, 대화 내용 |
| **별도 동의 ①** | 모르는 가맹점 **이름만** (정리하기 체크박스) |
| **별도 동의 ②** | 지난 상담 기록 (소비 분석 화면 스위치, 기본 꺼짐) |

전송 전 `redact()`가 이메일·전화 패턴을 제거합니다 (`sanitize.ts:27`). 전송 경계는 `tests/flow.test.ts`가 모든 행에 대해 단언합니다.

### 8-3. API 키 관리

| 항목 | 내용 |
| --- | --- |
| 저장 위치 | `server/.env` (권한 600, `.gitignore` 등재) |
| 앱 번들 포함 | **없음.** `app/`·`src/` 어디에서도 키를 읽지 않음 |
| Git 추적 | 없음 (`git ls-files | grep .env` → 결과 없음) |
| 원본 프로젝트와 공유 | 파일은 별개. 키 **값**은 동일(같은 OpenAI 계정) |

### 8-4. 예산 가드

```mermaid
flowchart LR
    A["worstCaseUsd()<br/>입력 바이트 + 출력 상한"] --> B{"committed + 예약<br/>≤ $0.25?"}
    B -- 아니오 --> X["거부<br/>예산 한도 도달"]
    B -- 예 --> C["원장에 예약 기록<br/>(lock + 원자적 rename)"]
    C --> D["OpenAI 호출"]
    D --> E["usage로 실비용 계산<br/>캐시 입력은 캐시 단가"]
    E --> F["settle(): 예약 해제<br/>+ 실비용 반영"]
    D -. 실패(미과금) .-> G["settle(예약, 0)"]
    D -. 응답 거부(과금됨) .-> H["settle(예약, 실비용)"]
```

| 항목 | 값 | 근거 |
| --- | --- | --- |
| 하드 상한 | **$0.25** (코드 고정, 환경변수로 **낮출 수만** 있음) | `provider.ts:HARD_LIMIT_USD` |
| 원장 형식 | v2 `{committedUsd, spentUsd, calls}` | `provider.ts:Ledger` |
| v1 마이그레이션 | 기존 `reservedUsd`를 양쪽 카운터로 승계 | `readLedger` |
| 동시성 | `.lock` 파일 + temp→rename | `withLedger` |
| 손상 원장 | 리셋이 아니라 **차단** | `readLedger` catch |

### 8-5. 비용 수치 대조 (집계 범위가 다른 이유)

세 가지 수치가 서로 다릅니다. **원장이 권위 있는 집계**입니다.

| 출처 | 수치 | 집계 범위 |
| --- | --- | --- |
| **서버 원장 (권위)** | **$0.1088 / $0.25, 28콜** | v2 정산 기준 |
| 트레이스 로그 추정 | $0.0911, 44콜 | 토큰 × 단가, **캐시 할인 미반영** |
| v1 시절 구간 실측 추정 | $0.0100, 26콜 | 같은 구간을 토큰 기준으로 재계산 |

**차이의 원인 3가지:**

1. **원장의 $0.0291은 v1 시절 "예약 후 미환불" 기록입니다.** 같은 구간의 토큰 기준 실제 비용은 약 $0.0100으로, v1 집계는 실지출보다 **약 2.9배 큽니다.** v2로 넘어오며 이 값을 그대로 승계했으므로(손실 방지) 누적 수치에 보수적 오차가 포함돼 있습니다.
2. **트레이스는 `callJson`이 아니라 오케스트레이션(`run.ts`)과 정리 도우미에서만 기록합니다.** `callJson`을 직접 쓰는 검증 스크립트(`probe.models.mjs`)의 호출은 트레이스에 없습니다. 반대로 트레이스에는 v2 원장 카운터가 시작되기 전(마이그레이션 시 `calls: 0`)의 호출이 남아 있습니다. 그래서 44콜 ≠ 28콜입니다.
3. **트레이스 추정은 캐시 입력 할인을 반영하지 않습니다.** 상담은 매 턴 블랙보드 전체를 재전송하므로 2턴부터는 상당 부분이 캐시 히트입니다. 원장의 v2 구간 정산($0.0797)이 트레이스 추정($0.0811)보다 작은 이유가 이것입니다.

> **이전 보고에서 "A/B $0.0966"이라고 적은 수치는 잘못되었습니다.** 실제 A/B 5회 실행 합계는 $0.0734이고, 요청 형태 검증 $0.0061을 더하면 $0.0795로, 원장 증가분 $0.0797과 일치합니다.

---

## 9. 개발 이력

### 9-1. 단계

| 단계 | 산출물 | 상태 |
| --- | --- | --- |
| ① 웹 MVP (V1~V3) | `/root/wallet-coach` — Next.js 16.4.4, 포트 3200 | **읽기 전용 보존.** 이 프로젝트에서 한 줄도 수정하지 않았음 (HEAD `5599c04`, 소스 md5 `798a8e77…` 불변 확인) |
| ② 웹 UI 변형 포크 | `/root/wallet-coach-improved`, 포트 3201 | 사용자 승인 후 삭제. 소스·Git은 `/root/backups/2026-11-07-wallet-coach-improved/`에 보관 |
| ③ 모바일 전면 재개발 | `wallet-coach-mobile` — React Native/Expo | 커밋 `e35a438`. 원본 단위 테스트 252건 이식 전부 통과 |
| ④ AI 에이전트 고도화 | 역할별 모델·Structured Outputs·재질의·개인화 | 커밋 `6a6f0a9` |
| ⑤ 실호출 검증 후 수정 | 스키마 enum 고정, 만 단위 표기 파싱 | 커밋 `068401a` |

### 9-2. Git 상태와 복구 지점

| 항목 | 값 |
| --- | --- |
| 현재 브랜치 | `feat/coaching-quality` |
| 현재 커밋 | `068401a` |
| **복구 태그** | `checkpoint-before-quality-upgrade` → `e35a438` |
| **복구 브랜치** | `backup/before-quality-upgrade` → `e35a438` |
| 되돌리기 | `git checkout master` (고도화 이전 상태) |
| 추적되는 비밀 | 없음 |

### 9-3. 남은 과제

**즉시 처리 가능 (코드 결함)**

1. `rememberKeep(facts.keep)`가 항상 빈 배열 저장 — 클라이언트 `keep`은 `[]`이고 서버가 재도출하므로 되돌아오지 않음. `TurnResult`에 서버가 도출한 `keep`을 포함시키거나 클라이언트에서 `inferKeep`을 호출해야 함
2. `rememberRefusal`이 구현돼 있으나 호출부 없음 — 사용자가 "다른 제안 주세요"를 눌렀을 때 호출 연결 필요
3. `memorySize()` 미사용 (사소)

**검증 필요**

4. 실기기 iOS 1회 실행 — 레이아웃·터치·키보드
5. Android 빌드
6. 모바일 E2E 테스트 (원본의 Playwright 70건에 대응하는 Maestro/Detox 등)

**설계 결정 필요**

7. **비용**: 상담 1회 $0.027이면 $0.25 상한으로 약 8회. 실사용에는 (a) 상한 증액 (b) 검토관을 mini로 (c) 전략가만 5.4 유지 중 선택 필요
8. `reasoning_effort`를 `none`보다 올릴지 — 품질 상승 가능하나 출력 토큰이 배수로 증가
9. 분석 결과의 세션 간 보존 여부 (현재 앱 종료 시 소멸)

---

## 10. 발표용 1페이지 요약

### 10-1. 1분 소개

> 카드 이용내역 파일 하나를 올리면, 폰 안에서 한 달 소비를 전부 계산합니다. 어디에 얼마를 썼는지, 어느 요일에 몰렸는지, 한 번에 보통 얼마를 쓰는지까지요. 그다음 **네 명의 AI 코치가 서로 다른 모델로 협업**합니다. 분석가가 수치를 짚고, 전략가가 바꿀 행동 하나를 제안하고, **검토관이 그 제안을 실제 집계와 사용자가 한 말에 대조해 반려하면 전략가가 숫자를 바꿔 다시 제안**하며, 코치가 최종 리포트를 씁니다.
>
> 핵심 설계는 **"계산은 코드로, 판단은 AI로"** 입니다. 모델은 금액을 단 한 번도 계산하지 않습니다. 모델이 쓴 금액은 문장에서 삭제되고, 코드가 계산한 값만 붙습니다. 모델이 제시한 횟수와 단가는 관측 범위를 벗어나면 코드가 거부합니다. 승인/반려 판정도 모델이 아니라 코드가 내립니다.
>
> 거래내역은 폰을 떠나지 않습니다. 외부로 나가는 것은 동의했을 때의 **카테고리 합계뿐**이고, API 키는 앱이 아니라 서버에만 있습니다.

### 10-2. 기술적 차별점 5개

| # | 차별점 | 근거 |
| --- | --- | --- |
| 1 | **판정을 모델에게 맡기지 않음.** 검토관의 승인/반려는 5개 근거로 코드가 결정하며, 인용은 실존·해당 카테고리·거부 의미 3조건을 모두 통과해야 반려 근거가 됨 | `verdict.ts:decide` |
| 2 | **금액을 모델이 만지지 못함.** `withoutMoney()`가 모델이 쓴 금액 문장을 삭제하고 `calculateSavings()` 값만 부착. 클라이언트가 보낸 절감액도 재계산 | `run.ts`, `sanitize.ts:219` |
| 3 | **반려가 실제로 라우팅을 바꿈 + 변경 여부를 코드가 검증.** `planDiff`로 수치가 실제로 달라졌는지 비교하고, 안 바뀌면 사용자에게 그대로 표시 | `router.ts`, `plan.ts:planDiff` |
| 4 | **역할별 모델 + Structured Outputs + 수치 대조 + 1회 재질의.** 분석가의 `finding.category`는 스키마 enum으로 구조적 제한, 인용 숫자는 집계와 대조 | `models.ts`, `schemas.ts`, `observation.ts` |
| 5 | **예약→실사용 정산 예산 가드.** 캐시 입력 할인까지 반영해 $0.25 상한을 코드로 강제하고, 환경변수로 올릴 수 없음 | `provider.ts:reserve/settle` |

### 10-3. 강조할 핵심 성과

| 성과 | 수치 |
| --- | --- |
| 웹 MVP → 모바일 전면 재개발, **기능 동등성 입증** | 원본 단위 테스트 252건 이식 **전부 통과** |
| 자동 테스트 | **360건 전부 통과**, typecheck 오류 0, iOS 번들 성공 |
| 실호출 요청 형태 검증 | gpt-5.4 / gpt-5.4-mini **3/3, HTTP 400 없음** |
| 모델 고도화 A/B | 개인화 75%→**100%**, 인용 수치 7개→**19개**(정확성 100% 유지), 전체 시간 19.3s→**16.9s** |
| 실호출이 잡아낸 결함 | **3건 발견·수정** (조건 누락 규칙 삭제, 카테고리 오인, 만 단위 표기 오독) |
| 개인정보 경계 | 전송 payload에 가맹점명·날짜·거래행이 **하나도 없음**을 테스트가 단언 |

### 10-4. 과장 없이 말해야 할 한계

1. **실기기에서 돌려본 적이 없습니다.** iOS 번들 빌드와 브라우저 동작만 확인했습니다. 레이아웃·터치·키보드는 미검증입니다.
2. **A/B는 시나리오 1개를 각 1회 돌린 결과입니다.** 통계가 아니라 한 번의 대조입니다.
3. **개인화 5요소 중 2개가 연결되지 않았습니다.** 지킬소비와 거절 이력은 코드가 있어도 실제로 저장되지 않습니다.
4. **비용이 12.4배입니다.** 상담 1회 $0.027로, 현재 상한으로는 약 8회만 가능합니다.
5. **AI 출력의 '유용성'은 측정하지 않았습니다.** 형식·범위·근거 일치는 코드가 검증하지만, 조언이 사람에게 쓸모 있는지는 판단하지 않습니다.
6. **E2E 테스트가 없습니다.** 원본 웹의 Playwright 70건에 대응하는 모바일 테스트가 현재 가장 큰 검증 공백입니다.
7. **계좌 연동·실시간 알림·예산 설정·자산 관리는 미구현입니다.**

---

*본 문서는 2026-11-07 기준 `/root/wallet-coach-mobile` 소스코드 실제 조사 결과입니다. 원본 웹 프로젝트(`/root/wallet-coach`)는 조사 과정에서 읽기만 했으며 변경하지 않았습니다.*
