# 이 저장소에서 작업할 때

## 먼저 읽을 것

`README.md` → `PARITY.md`. 특히 **`PARITY.md` §8 "확인하지 못한 것"** 이 다음에 할 일의
목록입니다.

이 프로젝트는 `/root/wallet-coach`(포트 3200)의 기능을 모바일로 옮긴 것입니다. 무엇이 왜
그렇게 되어 있는지는 대부분 그쪽의 주석에 남아 있고, 이쪽 주석은 **달라진 지점**을 설명합니다.

## 절대 하지 말 것

- `/root/wallet-coach/**` 를 수정·삭제하지 않습니다. 읽기 전용입니다. 포트 3200 서버도
  건드리지 않습니다.
- 두 프로젝트가 파일을 공유하게 만들지 않습니다. 특히 `.data/ai-budget.json`(예산 원장)과
  `.env`/`.env.local`. 서버는 시작할 때 자기 경로를 절대 경로로 고정합니다 — 그 코드를
  지우지 마세요.
- API 키를 출력하지 않습니다. 파일에서 파일로 복사하고 길이·권한만 보고합니다.
- API 키를 앱 코드(`app/`, `src/`)에서 읽지 않습니다. 번들은 내려받을 수 있는 파일입니다.
- 가짜 진행률이나 인위적 지연을 넣지 않습니다. 진행 표시는 실제 콜백으로만 움직입니다.
- 금액을 모델에게 계산시키지 않습니다. 전부 `calculateSavings`를 거칩니다.
- 규칙 기반(fallback) 출력을 실제 AI 결과처럼 보이게 하지 않습니다. 반드시 사유와 함께
  표시합니다.
- 검증하지 않은 기능을 "완료"로 보고하지 않습니다. 번들이 빌드된 것과 화면이 동작하는 것은
  다른 이야기입니다.
- 샘플·더미 데이터 화면을 제품에 남기지 않습니다.

## 코드 경계

| 어디 | 무엇 | 규칙 |
| --- | --- | --- |
| `src/domain/` | 순수 TypeScript | Node API(`node:fs` 등)도 React Native API도 import 하지 않습니다. 앱과 서버가 **함께** 씁니다 |
| `src/native/` | 파일 선택·읽기, 사전 | Expo 모듈을 쓰는 유일한 곳 |
| `server/` | OpenAI 호출, 예산 원장, 트레이스 | 앱이 import 하지 않습니다. `node:fs`는 여기에만 |
| `app/` | 화면 | 서버 모듈을 import 하면 Metro 번들이 깨집니다 |

## 유료 호출

`gpt-4o-mini`만 사용합니다. 실제 호출 전에 사용자 승인을 받고, 끝난 뒤
`server/.data/ai-budget.json` 기준 실제 지출을 **$0.25 상한** 대비로 보고합니다. 이 상한은
`server/ai/provider.ts`에 박혀 있고 환경변수로 올릴 수 없습니다 — 원본과 같은 OpenAI 계정을
쓰기 때문입니다.

## 검증 기준

```
npm run typecheck && npm test            # 273건, 유료 호출 없음
node tests/server.endpoints.mjs          # 서버 20건, 유료 호출 없음
npx expo export --platform ios           # 번들이 실제로 만들어지는지
```

화면을 바꿨으면 `npm run web`으로 브라우저에서 실제로 눌러보고 확인합니다. 웹은 배포 대상이
아니라 확인 수단입니다.

## 명령 실행

프로젝트는 WSL 안의 `/root/wallet-coach-mobile`에 있습니다. Windows UNC 경로에서는 명령이
실행되지 않으므로 다음 형태로 실행합니다.

```
wsl.exe -d Ubuntu bash -c "cd /root/wallet-coach-mobile && <command>"
```
