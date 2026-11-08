#!/usr/bin/env bash
# Starts Metro on the address the phone can actually reach.
#
# Metro, running inside WSL, advertises WSL's own address (172.x) — which no phone on the Wi-Fi
# can route to. REACT_NATIVE_PACKAGER_HOSTNAME overrides what it advertises, so the phone loads
# the bundle from Windows and Windows forwards it in (see tools/windows-lan.ps1).
#
# It matters for more than the bundle: the app derives the coaching server's address from the
# same hostUri, so getting this right is what makes 코치와 상담 work on the phone.
set -e

# The adapter with a default gateway is the one facing the Wi-Fi. Picking by name would catch
# "vEthernet (WSL)", which is the address we are trying to get away from.
host=$(powershell.exe -NoProfile -Command \
  "(Get-NetIPConfiguration | Where-Object { \$_.IPv4DefaultGateway -and \$_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress" \
  2>/dev/null | tr -d '\r\n ')

if [ -z "$host" ]; then
  echo "Windows LAN 주소를 찾지 못했습니다. 직접 지정하세요:" >&2
  echo "  REACT_NATIVE_PACKAGER_HOSTNAME=192.168.x.x npx expo start" >&2
  exit 1
fi

echo "폰이 접속할 주소: http://$host:8081  (코칭 서버는 $host:4300)"
echo "Windows에서 관리자 PowerShell로 tools/windows-lan.ps1 을 한 번 실행해 두셔야 합니다."
echo
exec env REACT_NATIVE_PACKAGER_HOSTNAME="$host" npx expo start "$@"
