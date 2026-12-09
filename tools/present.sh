#!/usr/bin/env bash
# 발표용: 빌드된 웹 앱(8099)과 코칭 서버(4300)를 한 번에 켭니다. Ctrl+C 로 둘 다 꺼집니다.
#
# 개발 서버 대신 빌드본을 쓰는 이유: 화면을 처음 열 때 "Bundling…"으로 멈추지 않고, 개발용 경고
# 창이 발표 화면 위에 뜨지 않습니다.
set -e
cd "$(dirname "$0")/.."

for port in 4300 8099; do
  if ss -ltn | grep -q ":$port "; then
    echo "포트 $port 가 이미 쓰이고 있습니다. 켜 둔 서버를 먼저 꺼 주세요." >&2
    exit 1
  fi
done

echo "빌드하는 중…"
EXPO_PUBLIC_API_BASE_URL=http://localhost:4300 npx expo export --platform web --output-dir dist/present --clear

npx tsx server/index.ts &
server=$!
trap 'kill $server 2>/dev/null' EXIT

echo
echo "발표 주소: http://localhost:8099/?demo=1   (열 때마다 첫 화면부터 시작)"
echo
npx expo serve dist/present --port 8099
