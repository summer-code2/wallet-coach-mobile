# 제품 전면 재설계 · 설계안 및 구현 로드맵

**줄줄 새는 내 지갑, 이제 그만 닫을 시간**

| 항목 | 내용 |
| --- | --- |
| 대상 | `/root/wallet-coach-mobile` |
| 작성일 | 2026-11-07 |
| 상태 | **설계안 — 승인 대기. 코드 변경 없음** |
| 체크포인트 | 태그 `checkpoint-before-redesign` · 브랜치 `backup/before-redesign` (둘 다 `fd3ffcb`) |
| 원본 웹 | `/root/wallet-coach` — 이번 조사에서 **읽지도 않았고 변경 없음** |

> **이 문서의 규칙**: 확인된 사실에는 출처(소스 경로 또는 공식 문서 URL)를 붙였습니다. 확인하지 못한 것은 **⚠️ 확인 필요**로 표시했고, 추정은 추정이라고 적었습니다. 승인 전까지 코드는 건드리지 않습니다.

---

## 0. 요약 — 승인이 필요한 결정 4가지

| # | 결정 | 선택지 | 권장 | 이유 |
| --- | --- | --- | --- | --- |
| **D1** | OCR 방식 | (a) 클라우드 비전 (b) 기기 내 OCR (c) 2단계 | **(c)** | (b)는 **Expo Go에서 불가**(개발 빌드 필요). (a)는 즉시 되지만 **금융 이미지가 외부로 나감**. 먼저 (a)로 완성하고 (b)로 전환 |
| **D2** | 실행 환경 | (a) Expo Go 유지 (b) 개발 빌드 전환 | **단계적 (b)** | 실제 출시·Apple 로그인·기기 내 OCR 모두 개발 빌드 필요. Apple Developer Program **$99/년** |
| **D3** | 인증 백엔드 | (a) Supabase (b) Firebase (c) 자체 구축 | **(a)** | Kakao를 **기본 제공**하는 유일한 선택지 (§5-1) |
| **D4** | AI 예산 | 현행 $0.25 유지 / 증액 | **증액 논의 필요** | 이미지 1회 가져오기에 **약 $0.03~0.08 추정** → 현 상한으로 3~8회 (§4-4) |

**작업 규모 추정**: 신규·재설계 화면 **22개**, 신규 서브시스템 3개(인증·OCR·목표추적). 단계 7개로 나눴습니다(§7).

---

## 1. 현재 자산 조사 결과

### 1-1. 재사용 가능 (그대로)

검증된 자산입니다. **한 줄도 고치지 않고 재사용**합니다.

| 영역 | 파일 | 줄수 | 검증 상태 |
| --- | --- | --- | --- |
| 파싱 엔진 | `src/domain/parse-file.ts` `transactions.ts` `period.ts` | 698 | 단위 테스트 56건 |
| 분석 엔진 | `summary.ts` `patterns.ts` `daily.ts` `distribution.ts` `cleanup.ts` `categorize.ts` | 742 | 단위 테스트 100건 |
| 계산·프로필 | `plan.ts` `profile.ts` | 373 | 단위 테스트 17건 |
| **4에이전트** | `src/domain/agents/**` (9파일) | 1,573 | 단위 테스트 128건 + 실호출 검증 |
| 코칭 서버 | `server/**` (6파일) | 1,825 | 엔드포인트 28건 + 실호출 3/3 |
| 상담 진행 | `src/state/useConsult.ts` | 138 | — |
| 개인화 저장 | `src/native/coach-memory.ts` | 172 | 단위 테스트 |
| 테스트 | `tests/**` | 4,768 | **360건 전부 통과** |

**합계 약 10,300줄을 재사용합니다.** 재설계는 UI·네비게이션·입력 경로에 국한됩니다.

### 1-2. 확장 (하위 호환 유지)

| 파일 | 확장 내용 | 이유 |
| --- | --- | --- |
| `src/domain/transactions.ts` | `Transaction.issuerCategory?: string` 추가 | 요구사항 D — 카드사 분류와 앱 분류를 **구분해 보존** |
| `src/domain/agents/types.ts` | `Facts.caveats`에 "일부 거래만 캡처됨" 추가 | 요구사항 B — 전체 월 소비로 오인 방지 |
| `src/state/session.tsx` | 이미지 입력 경로 연결 | **`ingest(SourceFile[])`가 이미 분리돼 있어 그대로 사용** (`session.tsx:370`) |
| `src/native/coach-memory.ts` | 목표(goal) 추적 필드 | 요구사항 D — 목표 설정 및 추적 |

> `ingest`는 지난 작업에서 파일 선택기와 분리해 둔 함수입니다. 이미지 OCR 결과를 `SourceFile`이 아닌 `Transaction[]`로 바로 넣는 경로가 하나 더 필요하지만, 그 뒤의 파생 체인(`applyProfile → splitByPeriod → analyzeTransactions → buildSummary → facts`)은 **완전히 동일하게 재사용**됩니다.

### 1-3. 교체

| 영역 | 현재 | 조치 |
| --- | --- | --- |
| 디자인 토큰 | `src/theme/tokens.ts` (144줄, 라이트 전용) | **v2로 교체** — 다크모드, iOS 타입스케일 |
| UI 컴포넌트 | `src/ui/**` (19파일 2,041줄) | 재설계 (차트 3종은 로직 유지하고 스타일만) |
| 화면 | `app/**` (9파일 2,433줄) | 재구성 — 스택 단일 → **탭 + 모달 플로우** |

### 1-4. 삭제하지 않는 것

요구사항 7에 따라 **기존 기능을 하나도 제거하지 않습니다.** 특히 CSV/XLSX 입력, 수동 열 지정, 정리하기, 다음 달 비교는 전부 유지합니다. 이미지 입력은 **추가**이지 대체가 아닙니다.

---

## 2. 제품 설계

### 2-1. 핵심 문제 재정의

기존 앱의 실제 문제는 디자인만이 아닙니다.

| 관찰된 문제 | 원인 | 재설계 방향 |
| --- | --- | --- |
| 카드사 엑셀 다운로드가 어렵다 | PC 웹 메뉴를 거쳐야 함 | **이미지 가져오기를 1순위로**, 엑셀은 2순위 |
| 정보가 많고 직관적이지 않다 | 분석 화면 1개에 11개 블록 | **홈에 3개 숫자만**, 나머지는 눌러서 |
| 재방문 이유가 없다 | 세션 종료 시 전부 소멸 | **계정 + 목표 추적 + 기록 보관** |
| 에이전트 개념이 노출된다 | "블랙보드", "검토관 반려" | **대화형으로 숨기되 근거는 열람 가능** |
| 첫 실행이 업로드 화면 | 온보딩 없음 | **스플래시 → 온보딩 → 가입 → 개인화** |

### 2-2. 새 정보 구조

```mermaid
graph TB
    S["스플래시"] --> O{"최초 실행?"}
    O -- 예 --> ON["온보딩 3장"] --> AU["로그인·가입"]
    O -- 아니오 --> SESS{"세션 유효?"}
    SESS -- 예 --> HOME
    SESS -- 아니오 --> AU
    AU --> PERS["개인화 설정<br/>절약 목표·지킬 소비"] --> HOME

    HOME["🏠 홈"] -.탭.- HIST["📄 기록"]
    HIST -.탭.- ME["👤 내 정보"]

    HOME --> ADD["＋ 내역 추가"]

    subgraph FLOW["내역 추가 (모달 풀스크린)"]
        ADD --> C1["카드사 선택"]
        C1 --> C2["가져오기 안내"]
        C2 --> C3a["사진 선택"]
        C2 --> C3b["파일 선택"]
        C3a --> C4["인식 중"]
        C4 --> C5["인식 결과 확인·수정"]
        C3b --> C6["열 직접 고르기<br/>(필요시)"]
        C5 --> DONE["확정"]
        C6 --> DONE
    end

    DONE --> AN["소비 분석"]
    AN --> CL["정리하기"]
    CL --> AN
    AN --> CO["코치와 상담"]
    CO --> RP["진단 리포트"]
    RP --> HOME

    classDef entry fill:#EEF2F6,stroke:#44617A
    classDef tab fill:#E6EDE9,stroke:#2A4F45
    classDef flow fill:#F7EEDC,stroke:#A96B1F
    class S,O,ON,AU,PERS,SESS entry
    class HOME,HIST,ME tab
    class ADD,C1,C2,C3a,C3b,C4,C5,C6,DONE,AN,CL,CO,RP flow
```

**탭 3개**로 정한 이유: 홈/기록/내정보는 "상태"이고, 업로드·분석·상담은 "작업"입니다. 작업을 탭에 넣으면 중간에 탭을 눌러 빠져나가 흐름이 깨집니다. 작업은 **모달 풀스크린 스택**으로 띄우고 끝나면 홈으로 복귀합니다 — iOS 금융앱의 표준 패턴입니다.

### 2-3. 화면 목록 (22개)

| # | 화면 | 주요 행동 1개 | 상태 |
| --- | --- | --- | --- |
| 1 | 스플래시 | — | 신규 |
| 2–4 | 온보딩 1–3 | 다음 / 시작하기 | 신규 |
| 5 | 로그인·가입 | 소셜 로그인 1탭 | 신규 |
| 6 | 개인화 설정 | 목표 정하기 | 신규 |
| 7 | **홈** | 내역 추가 | 신규 |
| 8 | 카드사 선택 | 카드사 고르기 | 신규 |
| 9 | 가져오기 안내 | 사진 선택 / 파일 선택 | 신규 |
| 10 | 사진 선택 | (시스템 사진앱) | 신규 |
| 11 | 인식 중 | — | 신규 |
| 12 | **인식 결과 확인** | 확정하기 | **신규·핵심** |
| 13 | 열 직접 고르기 | 이 설정으로 읽기 | 기존 재설계 |
| 14 | 소비 분석 | 코치와 상담 | 기존 재설계 |
| 15 | 정리하기 | 저장하고 돌아가기 | 기존 재설계 |
| 16 | 코치와 상담 | 답하기 | 기존 재설계 |
| 17 | 진단 리포트 | 목표로 삼기 | 기존 재설계 |
| 18 | 기록 목록 | 리포트 열기 | 신규 |
| 19 | 목표 상세·추적 | 다음 달 내역 올리기 | 신규 |
| 20 | 내 정보 | — | 신규 |
| 21 | 내 데이터(개인정보) | 삭제 | 기존 재설계 |
| 22 | 계정·탈퇴 | 로그아웃 / 탈퇴 | 신규 |
| (별도) | 관리자 대시보드 | — | 신규 · **웹, 앱 아님** |

### 2-4. 홈 화면 설계 (가장 중요)

```
┌──────────────────────────────────┐
│  11월                     ⚙︎     │   ← 큰 제목 (iOS Large Title)
│                                  │
│  이번 달 쓴 돈                     │
│  499,500원                       │   ← 숫자 하나. 가장 큼
│  지난달보다 97,500원 더            │   ← 변화만. 퍼센트 아님
│                                  │
│  ┌────────────────────────────┐  │
│  │ 목표  배달 월 4회로 줄이기    │  │
│  │ ●●●○○  4번 중 3번 남음      │  │   ← 진행. 금액 아님
│  └────────────────────────────┘  │
│                                  │
│  어디에 썼나                       │
│  배달   ████████░░  110,000원     │   ← 최대 4줄
│  외식   ██████░░░░   80,000원     │
│  장보기 █████░░░░░   67,400원     │
│  카페   ████░░░░░░   64,100원     │
│  전체 보기 →                      │
│                                  │
│  지난 리포트                       │
│  11/07 배달 저녁 1번 바꾸기 →      │
├──────────────────────────────────┤
│       ＋ 이번 달 내역 추가          │   ← 고정 CTA
├──────────────────────────────────┤
│   🏠 홈      📄 기록     👤 내 정보  │
└──────────────────────────────────┘
```

**빈 상태(최초)**는 완전히 다른 화면입니다:
```
      [일러스트]
  아직 올린 내역이 없어요

  카드 앱에서 이용내역을
  캡처만 해두면 됩니다.

  ┌──────────────────────┐
  │  내역 가져오기        │
  └──────────────────────┘
      어떻게 하나요?
```

### 2-5. 인식 결과 확인 화면 (신규·핵심)

OCR은 반드시 틀립니다. **이 화면의 품질이 제품의 신뢰를 결정합니다.**

```
┌──────────────────────────────────┐
│ ‹   인식 결과 확인                 │
│     이미지 3장 · 거래 42건         │
│                                  │
│ ⚠️ 카드사 합계와 23,000원 차이    │  ← 대조 결과
│    일부 거래가 안 찍혔을 수 있어요  │
│    [그래도 진행]  [이미지 더 추가]  │
│                                  │
│ ✓ 확인 필요 3건을 먼저 봐주세요     │  ← 불확실한 것부터
│                                  │
│ ┌──────────────────────────────┐ │
│ │ 10/15  스타벅스역삼점    ⚠️   │ │  ← 낮은 신뢰도 표시
│ │ 5,500원 · 카페               │ │
│ │ [수정] [삭제]                 │ │
│ └──────────────────────────────┘ │
│ ...                              │
│ 나머지 39건 보기 ▾                │  ← 확실한 건 접어둠
├──────────────────────────────────┤
│        42건으로 분석하기           │
└──────────────────────────────────┘
```

**설계 원칙**
1. **불확실한 것만 앞에.** 신뢰도 낮은 행을 위로 올리고 나머지는 접습니다. 42건을 전부 검토하라고 하면 아무도 안 합니다.
2. **합계 대조를 먼저.** 카드사 화면에 보이는 월 합계와 추출된 개별 거래 합계를 비교해 차이를 알립니다.
3. **중복 집계 방지.** 카테고리 합계 행은 거래로 세지 않고 **대조용으로만** 씁니다 (§4-3).
4. **확정 전에는 아무것도 분석하지 않습니다.**

### 2-6. 에이전트를 숨기는 방식

요구사항 5·D — 사용자가 에이전트 개념을 몰라도 쓸 수 있어야 합니다.

| 현재 (노출) | 재설계 (숨김) |
| --- | --- |
| "분석가 / 전략가 / 검토관 / 코치" 역할명 상단 노출 | 하나의 "코치"와 대화하는 것처럼. 역할명은 말풍선 옆 작은 라벨로만 |
| "진행 자세히" 시트에 블랙보드·종료 계약 | **"어떻게 나온 결론인가요?"** 버튼 하나로 통합 |
| "검토관이 반려했습니다" | "다른 방법을 다시 찾아봤어요" |
| 발언 7개가 순차 노출 | **진행 중에는 1개씩, 완료 후 접힘** |
| 리포트의 "상담 전체 기록" | 유지 — 근거는 언제나 열람 가능해야 함 |

**버리지 않는 것**: 반려·재제안·시스템 메모·"AI 미사용" 배지는 전부 유지합니다. 표현만 바꾸고 **정보는 줄이지 않습니다.**

---

## 3. 디자인 시스템 v2

### 3-1. 현재 시스템 평가

현행(`src/theme/tokens.ts`)은 "따뜻한 종이 + 파인 그린 + 클레이" 3색에 그라데이션·그림자 없음. 방향은 좋지만 다음이 부족합니다.

| 부족한 점 | 영향 |
| --- | --- |
| 다크모드 없음 (`userInterfaceStyle: "light"` 고정) | iOS 사용자 다수가 다크모드. 금융앱에서 밝은 화면만은 이질적 |
| 타입 스케일 최대 27pt | iOS Large Title(34pt) 부재 → 위계가 평평 |
| `#F4F1EB` 종이색 | OLED에서 노랗게 뜸. "고급"보다 "따뜻함"에 치우침 |
| 아이콘 체계 없음 | 텍스트와 이모지 혼용 |
| 리스트 패턴 없음 | iOS Grouped Inset List 미사용 → 설정 화면이 네이티브처럼 안 보임 |

### 3-2. v2 방향

| 토큰 | 현재 | v2 (제안) | 근거 |
| --- | --- | --- | --- |
| 배경 | `#F4F1EB` | 라이트 `#FAF9F7` / 다크 `#121212` | 중립에 가깝게. OLED 대응 |
| 표면 | `#FFFFFF` | 라이트 `#FFFFFF` / 다크 `#1C1C1E` | iOS 시스템 그레이 계열 |
| 잉크 | `#1B1A17` | 라이트 `#111110` / 다크 `#F2F2F0` | 대비 상향 |
| 데이터 색 | 파인 `#2A4F45` | 유지 + 다크용 `#4E9B86` | 단일 측정값 = 단일 색조 원칙 유지 |
| 경고 | 클레이 `#9C4A2F` | 유지 + 다크용 조정 | |
| 타입 | 최대 27pt | **Large Title 34 / Title 28 / Figure 40** | 핵심 숫자를 압도적으로 |
| 리스트 | 없음 | **Grouped Inset List** 컴포넌트 | 설정·기록 화면 |
| 아이콘 | 없음 | ⚠️ `expo-symbols`(SF Symbols) 검토 — **Expo Go 지원 여부 확인 필요** | 미지원 시 SVG 자체 세트 |
| 모션 | 거의 없음 | 숫자 카운트업, 시트 디텐트, 리스트 입장 | "고급스러움"의 실체는 대부분 모션 |

> **유지하는 것**: 그라데이션 금지, 그림자 최소, 단일 데이터 색조, 값은 항상 텍스트로 표기, 에이전트 4색은 검증기 통과 팔레트(`tokens.ts` 주석 참조) 그대로.

### 3-3. 접근성

| 항목 | 기준 |
| --- | --- |
| 터치 영역 | 44×44pt 이상 (현행 `TOUCH = 44` 유지) |
| 대비 | 본문 4.5:1, 큰 텍스트 3:1 |
| 동적 타입 | `maxFontSizeMultiplier={1.4}` 유지, 주요 숫자는 축소 허용 |
| 색 단독 의존 금지 | 승인/반려에 글리프 병기 (현행 유지) |
| VoiceOver | 차트에 `accessibilityValue`, 진행률에 `progressbar` (현행 유지) |

---

## 4. 이미지 기반 소비내역 가져오기

### 4-1. 카드사별 안내 — 확인된 것과 아닌 것

**⚠️ 중요**: 현재 코드(`src/domain/card-links.ts`)의 카드사 메뉴 경로는 원본 웹 프로젝트에서 가져온 것으로, **제가 검증한 바 없습니다.** 요구사항("실제 확인된 경로만 안내하고 미확인 사항은 표시")에 따라 다음과 같이 분류합니다.

| 카드사 | 경로 | 출처 | 앱 표시 |
| --- | --- | --- | --- |
| **현대카드** | 최근이용내역 → 소비분류 → 상세내역 포함 → 이미지/엑셀 다운로드 | **사용자 제공** | 안내 표시 |
| 신한·KB국민·삼성·롯데·NH농협·우리·하나 | 기존 코드의 힌트 문자열 | **⚠️ 미검증** | **"경로가 다를 수 있어요"** 경고와 함께 표시, 또는 일반 안내로 대체 |

**설계**: 카드사 데이터에 `verified: boolean` 필드를 추가하고, 미검증이면 화면에 그대로 표시합니다.

```ts
type CardIssuer = {
  name: string;
  url: string;
  imagePath?: string;      // 이미지 저장 경로 (확인된 경우만)
  excelPath?: string;      // 엑셀 경로
  verified: boolean;       // false면 UI에 "경로가 다를 수 있어요"
  screenshotFallback: true; // 이미지 저장이 없으면 스크린샷 안내
};
```

**딥링크 금지 준수**: 임의 딥링크(`shinhancard://...`)를 만들지 않습니다. 공식 웹 URL만 `Linking.openURL`로 열고, 앱 설치 여부 추정도 하지 않습니다.

### 4-2. 이미지 입력 기술

| 항목 | 결론 | 근거 |
| --- | --- | --- |
| 사진앱 다중 선택 | **가능.** `expo-image-picker`의 `allowsMultipleSelection` + `selectionLimit` | [Expo 문서](https://docs.expo.dev/versions/latest/sdk/imagepicker/) |
| Expo Go 동작 | **됨** ("Included in Expo Go") | 동 문서 |
| iOS 권한 | `NSPhotoLibraryUsageDescription` 필요 | 동 문서 |
| 긴 이미지(스크롤 캡처) | **분할 처리 필요** — §4-4 참조 | |

### 4-3. 추출 파이프라인

```mermaid
flowchart TD
    A["이미지 N장<br/>expo-image-picker"] --> B["전처리<br/>리사이즈 · 긴 이미지 분할"]
    B --> C{"OCR 경로"}
    C -- "Phase 1" --> C1["클라우드 비전<br/>이미지 전송 · 명시 동의"]
    C -- "Phase 2" --> C2["기기 내 OCR<br/>Apple Vision / ML Kit"]
    C1 --> D["원시 추출 결과"]
    C2 --> D

    D --> E{"행 유형 판별"}
    E -- "날짜+가맹점+금액" --> F["거래 후보"]
    E -- "분류명+합계" --> G["카테고리 합계<br/>(거래로 세지 않음)"]
    E -- "월 합계·총액" --> H["월 합계<br/>(대조용)"]

    F --> I["이미지 간 중복 제거<br/>날짜·시각·가맹점·금액 키"]
    I --> J["합계 대조<br/>Σ거래 vs G/H"]
    J --> K{"차이 있음?"}
    K -- 예 --> L["partialCapture 플래그<br/>+ 사용자 경고"]
    K -- 아니오 --> M
    L --> M["인식 결과 확인 화면"]
    M --> N["사용자 수정·삭제·확정"]
    N --> O["Transaction[] 생성<br/>issuerCategory 보존"]
    O --> P["기존 분석 엔진<br/>(수정 없음)"]

    style G fill:#F8E9E2
    style L fill:#F7EEDC
    style P fill:#E6EDE9
```

**중복 집계 방지 (요구사항 B 핵심)**

현대카드 "소비분류" 화면은 **카테고리 합계와 개별 거래가 한 화면에** 있습니다. 둘 다 거래로 세면 금액이 2배가 됩니다. 해결:

1. 추출 행을 `transaction` / `categoryTotal` / `monthTotal` 세 종류로 분류
2. `categoryTotal`·`monthTotal`은 **대조용으로만** 사용 — 절대 `Transaction[]`에 넣지 않음
3. 화면에 대조 결과를 숫자로 표시: `카드사 합계 522,500원 ↔ 추출 거래 합계 499,500원 · 차이 23,000원`
4. 차이가 있으면 `Facts.caveats`에 **"일부 거래만 읽혔을 수 있습니다"** 추가 → 에이전트가 단정적으로 말하지 않게 함 (현행 `roles.ts`의 `데이터주의` 블록이 이미 이 역할을 합니다)

**이미지 간 중복**: 스크롤 캡처는 겹치는 행이 생깁니다. 기존 `analyzeTransactions`의 중복 키(`날짜|시각|가맹점|금액`)와 **같은 규칙**으로 제거합니다 — 이미 검증된 로직입니다 (`src/domain/transactions.ts`).

### 4-4. OCR 방식 비교 — D1 결정 근거

| 방식 | 한국어 정확도 | 비용 | Expo Go | **이미지 외부 전송** | 비고 |
| --- | --- | --- | --- | --- | --- |
| **Apple Vision** (기기 내) | 높음 (iOS 16+ 한국어 지원) | **$0** | ❌ 개발 빌드 | **없음** | iOS 전용 |
| **ML Kit** (기기 내) | 중~높음 | **$0** | ❌ 개발 빌드 | **없음** | Android |
| **OpenAI gpt-5.4-mini vision** | 높음 — **텍스트 + 구조화 동시** | 장당 추정 **$0.003~0.006** | ✅ | **있음** | 현 서버에 바로 연결 가능 |
| Google Cloud Vision | 높음 | ⚠️ 단가 확인 필요 | ✅ | **있음** | 별도 계정·키 |
| 네이버 CLOVA OCR | 한국어 특화, 영수증 템플릿 있음 | ⚠️ 단가 확인 필요 | ✅ | **있음** | 국내 리전 |

**기기 내 OCR은 모두 서드파티 네이티브 모듈**이며 Expo Go에서 동작하지 않습니다. Expo 공식 문서: *"Any library that is compatible with React Native is compatible with the Expo project when you create a development build. However, it may not be compatible with the Expo Go app."* ([출처](https://docs.expo.dev/workflow/using-libraries/))

**비용 추정 (OpenAI vision)**
공식 문서의 patch 공식 `ceil(width/32) × ceil(height/32)`을 iPhone 스크린샷에 적용 ([출처](https://developers.openai.com/api/docs/guides/images-vision)):

| 이미지 | patch 수 | 추정 입력 토큰 | 추정 비용(gpt-5.4-mini $0.75/1M) |
| --- | --- | --- | --- |
| 1170×2532 (일반 스크린샷) | 37×80 = 2,960 | 3,552~7,282 (배수 1.2~2.46) | $0.0027~0.0055 |
| 1170×4000 (긴 캡처) | 37×125 = 4,625 | 5,550~11,378 | $0.0042~0.0085 |

→ **10장 가져오기 = 약 $0.03~0.08 (추정)**. 현행 상한 **$0.25로는 3~8회**.
⚠️ 모델별 배수(1.2~2.46)의 정확한 값은 확인하지 못했습니다. 구현 시 첫 실호출로 `usage.prompt_tokens`를 측정해 확정해야 합니다.

**긴 이미지 제약**: 30,000 patch 초과 이미지는 **거부**되며 자동 리사이즈되지 않습니다. 1170px 폭 기준 약 25,900px 높이가 한계입니다. 실무적으로는 **2,000px 단위로 200px 겹치게 분할**하고 겹침 구간의 중복 행을 제거하는 방식을 제안합니다.

**권장 (D1 = 2단계)**

| | Phase 1 (즉시) | Phase 2 (개발 빌드 이후) |
| --- | --- | --- |
| 방식 | OpenAI vision | Apple Vision / ML Kit 기본, 클라우드는 선택 |
| 환경 | Expo Go | 개발 빌드 |
| 이미지 전송 | **있음 — 별도 명시 동의 화면 필수** | 없음 |
| UI 표시 | "이미지를 외부 AI로 보내 읽습니다" **항상 표시** | "이 폰에서만 읽습니다" |

이 단계 구분이 필요한 이유: 이 앱의 핵심 약속은 **"거래내역은 기기를 떠나지 않는다"**인데, 카드 명세서 **이미지**는 가맹점명·날짜·금액이 전부 들어 있어 지금까지 보내던 카테고리 합계와는 차원이 다른 정보입니다. 기존 동의에 묻어가게 해서는 안 되고, 별도 화면에서 명시적으로 받아야 합니다.

### 4-5. 파일 입력 개선 (요구사항 C)

| 항목 | 상태 | 조치 |
| --- | --- | --- |
| CSV/XLSX 유지 | ✅ 기존 코드 그대로 | 변경 없음 |
| 형식 자동 감지 | ✅ 기존 `readTable` | 변경 없음 |
| 카드사별 매핑 개선 | 🟡 | 카드사 선택값을 `detectMapping`에 힌트로 전달 (선택적 개선) |
| **ZIP 지원** | ⚠️ **권장하지 않음** | 의존성 추가(`jszip` 등) 대비 효용이 낮습니다. 카드사가 ZIP으로 주는 사례를 확인하지 못했고, 요구사항에도 "검토"로 되어 있습니다. **보류**를 제안합니다 |

---

## 5. 인증 · 회원 · 운영자 아키텍처

### 5-1. 인증 백엔드 비교 (D3)

| 항목 | **Supabase** | Firebase Auth | 자체 구축 |
| --- | --- | --- | --- |
| Google | ✅ | ✅ | 직접 구현 |
| **Kakao** | ✅ **기본 제공** | ❌ 커스텀 토큰 직접 구현 | 직접 구현 |
| Apple | ✅ | ✅ | 직접 구현 |
| DB | Postgres + RLS | Firestore | 직접 |
| 무료 한도 | **50,000 MAU, 500MB DB, 1GB 스토리지** | 넉넉함 | — |
| 유료 | **$25/월~** (100,000 MAU) | 종량 | 서버비 |
| ⚠️ 주의 | **무료 프로젝트는 1주 비활동 시 일시정지** | — | — |

출처: [Supabase 소셜 로그인 제공자 목록](https://supabase.com/docs/guides/auth/social-login) (Apple·Google·Kakao 포함 확인), [Supabase 요금제](https://supabase.com/pricing)

**권장: Supabase.** 결정적 이유는 **Kakao를 기본 제공하는 유일한 선택지**라는 점입니다. Firebase로 Kakao를 붙이려면 커스텀 토큰 서버를 직접 만들어야 합니다.

> ⚠️ **발표 당일 위험**: 무료 플랜은 1주 비활동 시 프로젝트가 일시정지됩니다. 발표 전날 반드시 접속해 깨워두거나, 발표 주간만 Pro($25)로 올리는 운영 계획이 필요합니다.

### 5-2. 인증 아키텍처

```mermaid
graph TB
    subgraph APP["📱 앱"]
        LOGIN["로그인 화면"]
        SDK["Supabase JS SDK<br/>세션 저장: SecureStore"]
        LOCAL[("기기 로컬<br/>거래내역 · 이미지 · 사전 · 상담기록")]
    end

    subgraph SB["☁️ Supabase (회원 영역)"]
        AUTH["Auth<br/>Google · Kakao · Apple"]
        DB[("Postgres + RLS<br/>profiles · app_events<br/>goals")]
        RPC["통계 RPC<br/>security definer"]
    end

    subgraph COACH["🖥️ 코칭 서버 (기존, 분리 유지)"]
        API["/api/consult/turn<br/>/api/cleanup/assist<br/>(+ /api/ocr/extract 신규)"]
    end

    ADMIN["🔒 운영자 대시보드<br/>별도 웹 · service role"]

    LOGIN --> SDK --> AUTH --> DB
    SDK --> DB
    APP -- "카테고리 집계만" --> API
    API --> OPENAI["OpenAI"]
    ADMIN --> RPC --> DB

    LOCAL -. "업로드하지 않음" .-x DB
    LOCAL -. "업로드하지 않음" .-x API

    classDef danger stroke:#9C4A2F,stroke-width:2px
    class LOCAL danger
```

**영역 분리 (요구사항 그대로)**

| 영역 | 저장 위치 | 외부 전송 |
| --- | --- | --- |
| 회원 인증·프로필·목표 | Supabase | 해당 |
| **원본 거래내역·이미지** | **기기 로컬만** | **없음** |
| 코칭 집계 | 전송만 (저장 안 함) | 동의 시 |
| 예산 원장·트레이스 | 코칭 서버 | — |

**서버 동기화는 이번 범위에서 제외합니다.** 요구사항대로 "별도 동의와 보안 설계 후 검토"로 남깁니다.

### 5-3. 회원 DB 스키마 (제안)

```sql
-- 회원. auth.users와 1:1
create table profiles (
  id          uuid primary key references auth.users on delete cascade,
  created_at  timestamptz not null default now(),
  provider    text not null,              -- 'google' | 'kakao' | 'apple'
  status      text not null default 'active',  -- 'active' | 'deleted'
  deleted_at  timestamptz,
  nickname    text
);

-- 통계용 이벤트. 금융 데이터 없음, 금액 없음.
create table app_events (
  id          bigserial primary key,
  user_id     uuid not null references profiles(id) on delete cascade,
  kind        text not null,   -- 'analysis_completed' | 'coaching_completed' | 'goal_set'
  created_at  timestamptz not null default now()
);

-- 목표. 카테고리명과 횟수만. 거래내역 아님.
create table goals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  category    text not null,
  cadence     text not null,          -- 'week' | 'month'
  frequency   int  not null,
  target_monthly int not null,        -- calculateSavings 결과
  created_at  timestamptz not null default now(),
  achieved_at timestamptz,
  verdict     text                    -- 'achieved' | 'improved' | 'missed'
);

alter table profiles   enable row level security;
alter table app_events enable row level security;
alter table goals      enable row level security;

create policy "자기 것만" on profiles   for all using (auth.uid() = id);
create policy "자기 것만" on app_events for all using (auth.uid() = user_id);
create policy "자기 것만" on goals      for all using (auth.uid() = user_id);
```

**운영자 통계 — 전부 실제 집계** (가짜 통계 금지):

```sql
create or replace function admin_stats()
returns json language sql security definer as $$
  select json_build_object(
    'total_users',    (select count(*) from profiles where status = 'active'),
    'new_7d',         (select count(*) from profiles
                        where status='active' and created_at > now() - interval '7 days'),
    'active_30d',     (select count(distinct user_id) from app_events
                        where created_at > now() - interval '30 days'),
    'analyses_total', (select count(*) from app_events where kind='analysis_completed'),
    'coachings_total',(select count(*) from app_events where kind='coaching_completed')
  );
$$;
revoke execute on function admin_stats() from anon, authenticated;
```

**관리자 화면은 앱에 넣지 않습니다.** 앱 안의 관리자 UI는 클라이언트가 권한을 판단하게 되어 위험합니다. 별도 웹에서 `service_role` 키(서버 전용)로 `admin_stats()`를 호출합니다.

### 5-4. Apple 로그인 필요 여부 (요구사항 4)

App Store 심사 지침 4.8 원문 ([출처](https://developer.apple.com/app-store/review/guidelines/)):

> *"Apps that use a third-party or social login service ... to set up or authenticate the user's primary account with the app must also offer as an equivalent option another login service with the following features: the login service limits data collection to the user's name and email address; the login service allows users to keep their email address private as part of setting up their account; and the login service does not collect interactions with your app for advertising purposes without consent."*

**정확한 해석**: 지침은 "Sign in with Apple"을 명시하지 않고 **위 세 조건을 만족하는 대안 로그인**을 요구합니다. Google·Kakao를 주 로그인으로 쓰면 **대안이 반드시 필요**하며, 세 조건을 모두 만족하는 현실적인 선택지는 Sign in with Apple입니다. 면제 조항(자체 계정 시스템만 사용 등)에는 해당하지 않습니다.

→ **결론: iOS 출시를 하려면 Apple 로그인 구현이 필요합니다.**

| 항목 | 내용 | 출처 |
| --- | --- | --- |
| 라이브러리 | `expo-apple-authentication` | [Expo 문서](https://docs.expo.dev/versions/latest/sdk/apple-authentication/) |
| Expo Go | ✅ 테스트 가능 ("Included in Expo Go") | 동 문서 |
| 프로덕션 | `ios.usesAppleSignIn: true` + Sign In with Apple capability | 동 문서 |
| **필수 비용** | **Apple Developer Program $99/년** | 동 문서 |

### 5-5. 외부 계정·키·비용 정리

| 항목 | 필요한 것 | 비용 | 담당 | 비고 |
| --- | --- | --- | --- | --- |
| Supabase | 프로젝트 생성, URL + anon key | **무료** (Pro $25/월) | 사용자 | 1주 비활동 시 정지 주의 |
| Google 로그인 | Google Cloud 프로젝트, OAuth 클라이언트 ID(웹/iOS), 동의 화면 | **무료** | 사용자 | Supabase에 Client ID/Secret 등록 |
| **Kakao 로그인** | Kakao Developers 앱 생성, REST API 키, Redirect URI 등록, 플랫폼 등록 | **무료** | 사용자 | ⚠️ **이메일 등 동의항목에 비즈앱 전환/사업자 등록이 필요한지 확인하지 못했습니다.** 공식 문서에서 확인 후 진행 필요 |
| Apple 로그인 | Apple Developer Program, App ID + Sign In with Apple capability, Service ID, 키 | **$99/년** | 사용자 | iOS 출시 필수 |
| OpenAI (기존) | 기존 키 재사용 | 현행 상한 $0.25 | — | 이미지 OCR 시 **증액 논의 필요** |
| 개발 빌드 | EAS Build (또는 로컬 Xcode) | EAS 무료 티어 있음 / Mac 필요 | 사용자 | Phase 2 |

> **⚠️ 모든 키 발급과 외부 계정 설정은 사용자가 직접 해야 합니다.** 제가 대신 계정을 만들거나 키를 발급할 수 없습니다. 발급된 키는 `server/.env`와 `.env.local`에 넣고 Git에서 제외합니다(현행 `.gitignore` 유지).

### 5-6. 계정 흐름

| 흐름 | 설계 |
| --- | --- |
| 로그인 유지 | Supabase 세션을 `expo-secure-store`에 저장, 앱 시작 시 복원 |
| 로그아웃 | 세션 삭제. **기기 로컬 금융 데이터는 선택적으로 유지/삭제를 물음** |
| 회원 탈퇴 | `profiles.status='deleted'` + `auth.users` 삭제 → cascade로 `app_events`·`goals` 삭제 |
| 개인정보 삭제 | 기존 "내 데이터" 화면 확장 — 가맹점 사전·상담 기록·분석 + **계정 데이터**까지 |
| 재방문 | 온보딩 생략, 홈에 목표·기록 표시 (요구사항 10) |

---

## 6. 데이터 흐름 — 이미지부터 코칭까지

```mermaid
sequenceDiagram
    autonumber
    participant U as 사용자
    participant App as 앱
    participant SB as Supabase
    participant OCR as OCR (Phase별)
    participant Srv as 코칭 서버
    participant AI as OpenAI

    U->>App: 앱 실행
    App->>SB: 세션 복원
    SB-->>App: 사용자 + 목표
    App-->>U: 홈 (목표 진행 · 지난 리포트)

    U->>App: 내역 추가 → 현대카드 선택
    App-->>U: 가져오기 안내
    U->>App: 사진 3장 선택
    App->>App: 전처리 (리사이즈 · 긴 이미지 분할)

    alt Phase 1 — 클라우드
        App-->>U: "이미지를 외부 AI로 보냅니다" 동의
        U->>App: 동의
        App->>Srv: POST /api/ocr/extract (이미지)
        Srv->>AI: vision 호출
        AI-->>Srv: 구조화된 거래 후보
        Srv-->>App: transactions + categoryTotals
    else Phase 2 — 기기 내
        App->>OCR: Apple Vision / ML Kit
        OCR-->>App: 텍스트 블록
        App->>App: 행 파싱 (로컬)
    end

    App->>App: 중복 제거 · 합계 대조
    App-->>U: 인식 결과 확인 화면
    U->>App: 수정 3건 · 확정

    App->>App: Transaction[] → 기존 파생 체인<br/>(applyProfile → splitByPeriod → buildSummary → facts)
    App-->>U: 소비 분석
    App->>SB: app_events('analysis_completed')

    U->>App: 코치와 상담 (+ 동의)
    loop 4역할 (기존 로직 그대로)
        App->>Srv: POST /api/consult/turn {facts, entries}
        Srv->>AI: 역할별 모델
        AI-->>Srv: 구조화 응답
        Srv-->>App: entry
    end
    App-->>U: 진단 리포트
    U->>App: "목표로 삼기"
    App->>SB: goals insert
    App->>SB: app_events('coaching_completed')
    App-->>U: 홈 (목표 진행 시작)
```

**신규 엔드포인트 1개**: `POST /api/ocr/extract` — Phase 1 전용. 이미지를 받아 구조화된 거래 후보를 반환합니다. **이미지는 저장하지 않고 메모리에서 처리 후 폐기**합니다. Phase 2에서는 호출되지 않습니다.

---

## 7. 구현 로드맵

각 단계는 **독립적으로 검증 가능**하고, 끝날 때마다 기존 360건 회귀 테스트를 돌립니다.

| 단계 | 내용 | 산출물 | 검증 기준 | 외부 의존 |
| --- | --- | --- | --- | --- |
| **S0** | 체크포인트·브랜치 | `feat/product-redesign` | 태그/브랜치 존재, 작업트리 clean | — |
| **S1** | 디자인 시스템 v2 | `tokens.ts` v2, 공통 컴포넌트, 탭 네비 | 360건 통과 · iOS 번들 성공 · 라이트/다크 스크린샷 | — |
| **S2** | 진입 플로우 | 스플래시·온보딩·로그인·개인화 | 로그인 왕복 성공 · 세션 복원 · 탈퇴 cascade 확인 | **Supabase + Google/Kakao/Apple 키** |
| **S3** | 카드사 가이드 + 이미지 입력 | 카드사 선택·안내·사진 선택·인식 결과 확인 | 중복 제거·합계 대조 단위 테스트 · 샘플 이미지 추출률 측정 | — (OCR은 모의) |
| **S4** | OCR 실연결 (Phase 1) | `/api/ocr/extract` | 실제 캡처 3종에서 추출 정확도·비용 측정 | **유료 호출 승인 + 예산 결정** |
| **S5** | 기존 화면 재설계 | 분석·정리·상담·리포트 | 기능 동등성 체크리스트 · 360건 통과 | — |
| **S6** | 홈·기록·목표 추적 | 홈·기록·목표 상세 | 재방문 시 목표 표시 · 다음 달 비교 연결 | — |
| **S7** | 운영자 대시보드 | 별도 웹 + RPC | 실제 집계 일치 · 일반 사용자 접근 차단 확인 | Supabase |
| **S8** *(선택)* | 기기 내 OCR 전환 | 개발 빌드 + OCR 모듈 | 이미지 외부 전송 0건 확인 | **Apple Developer Program** |

**순서 근거**: S1·S3·S5·S6은 외부 계정 없이 진행할 수 있습니다. S2·S4·S7은 사용자가 키를 발급해 주셔야 시작할 수 있으므로, **키가 준비되는 동안 S1·S3를 먼저 진행**하는 편이 효율적입니다.

---

## 8. 위험 요소

| # | 위험 | 영향 | 대응 |
| --- | --- | --- | --- |
| R1 | **OCR 정확도** — 한국어 가맹점명, 금액 콤마, 할부 표기 | 거래가 틀리면 분석 전체가 틀림 | 인식 결과 확인 화면을 **건너뛸 수 없게** 설계. 신뢰도 낮은 행 강조. S4에서 실측 |
| R2 | **비용** — 이미지 1회 $0.03~0.08 추정 | 현 상한 $0.25로 3~8회 | S4 전에 **예산 결정 필요**. 리사이즈·detail:low·분할 최적화 |
| R3 | **Expo Go vs 개발 빌드** | 기기 내 OCR·Apple 로그인 프로덕션 불가 | 단계 분리(S8). 앱에 현재 경로를 항상 표시 |
| R4 | ⚠️ **Kakao 비즈앱 요건 미확인** | 이메일 수집 불가 시 가입 흐름 변경 | 공식 문서 확인 후 진행. 최악의 경우 Kakao는 **닉네임만** 받고 이메일 미수집 |
| R5 | **Supabase 무료 플랜 1주 정지** | **발표 당일 로그인 불가** | 발표 전 접속해 깨우기 또는 해당 주 Pro 전환 |
| R6 | **카드사 경로 미검증** (현대 외 7곳) | 잘못된 안내 | `verified: false` 표시. 미검증은 일반 안내로 대체 |
| R7 | **금융 이미지 외부 전송** | 개인정보 리스크 + 기존 약속 위반 | 별도 동의 화면. 서버에 **저장 금지**. Phase 2로 해소 |
| R8 | **범위** — 화면 22개 + 서브시스템 3개 | 일정 초과 | 단계별 독립 머지. S1·S3·S5만으로도 "이미지로 분석되는 앱"은 완성 |
| R9 | **기존 기능 회귀** | 검증된 엔진 손상 | 도메인·서버 코드 **동결**. UI만 교체. 매 단계 360건 회귀 |
| R10 | **실기기 미검증 (기존 과제)** | 레이아웃·터치 문제 | S1 끝나면 **즉시 실기기 1회 확인** |

---

## 9. 테스트 계획

| 분류 | 대상 | 방법 | 기준 |
| --- | --- | --- | --- |
| 회귀 | 기존 360건 | `npm test` 매 단계 | **전부 통과** |
| 타입 | 전체 | `npm run typecheck` | 오류 0 |
| 번들 | iOS | `npx expo export --platform ios` | 성공 |
| 신규 단위 | 중복 제거·합계 대조·행 유형 판별 | vitest | 신규 ~40건 |
| 신규 단위 | 목표 추적·세션 복원 | vitest (모킹) | 신규 ~20건 |
| 통합 | 이미지 → 거래 → 분석 전체 | vitest + 고정 추출 결과 | 파이프라인 1건 |
| OCR 정확도 | 실제 캡처 3종 | 수동 대조 | **추출률·오류율 보고** (목표치 설정은 실측 후) |
| 인증 | 로그인·로그아웃·탈퇴·세션 복원 | 수동 + Supabase 콘솔 확인 | cascade 삭제 확인 |
| 권한 | 관리자 RPC | 일반 계정으로 호출 시도 | **거부되어야 함** |
| 접근성 | 주요 화면 | VoiceOver, 동적 타입 1.4× | 터치 44pt·대비 기준 충족 |
| 실기기 | iPhone | Expo Go 실행 | 레이아웃·키보드·터치 |

---

## 10. 승인 요청

다음 4가지를 결정해 주시면 S0부터 시작하겠습니다.

1. **D1 — OCR 방식**: 2단계(클라우드 먼저 → 기기 내 전환)로 진행할까요?
2. **D2 — 실행 환경**: 당분간 Expo Go 유지하고, 개발 빌드는 S8에서 결정할까요? (Apple Developer Program $99/년 필요)
3. **D3 — 인증**: Supabase로 진행할까요? 진행 시 **Supabase 프로젝트 + Google/Kakao/Apple 키 발급**을 부탁드립니다.
4. **D4 — AI 예산**: 이미지 OCR에 회당 $0.03~0.08이 들 것으로 추정됩니다. 현행 $0.25를 유지할지, 얼마로 올릴지 알려주세요. **증액 없이는 S4를 진행하지 않습니다.**

추가로, 외부 키가 준비되기 전에도 **S1(디자인 시스템) · S3(이미지 입력 UI, OCR은 모의)** 는 바로 시작할 수 있습니다. 먼저 착수할까요?

---

*본 문서는 설계안이며 코드 변경을 포함하지 않습니다. 작성 시점에 `/root/wallet-coach-mobile`의 작업 트리는 clean이고, 원본 웹 프로젝트 `/root/wallet-coach`는 열지 않았습니다.*
