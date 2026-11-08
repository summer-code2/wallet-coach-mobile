<#
  Lets the phone reach the dev machine.

  Metro and the coaching server both run inside WSL, and WSL2 sits behind a NAT: the phone can
  see Windows on the Wi-Fi, but not the Linux VM behind it. So Expo has to fall back to a tunnel
  (slow to start), and the coaching server on 4300 — which nothing tunnels — is simply
  unreachable. That is what "코칭 서버에 연결하지 못했어요" is.

  This forwards both ports from Windows to WSL and opens them to the local subnet.

  The opening is scoped two ways rather than one. It applies on every network profile, because
  Windows files most home Wi-Fi under "Public" — this machine's own router included — and a
  Private-only rule is then silently never consulted: the phone's request is dropped with no
  log, and Expo Go reports only "There was a problem running the requested project". And it is
  limited to LocalSubnet, so the two ports answer devices on the same Wi-Fi and nothing else;
  on a cafe network the laptop stays as closed as it was. The alternative — relabelling the
  network Private — would open whatever else that profile permits, a much larger change than
  letting one phone reach one dev server.

  Run it in PowerShell *as administrator*; portproxy and firewall rules need elevation.

  Undo everything with:  .\tools\windows-lan.ps1 -Remove
#>
param([switch]$Remove)

$ports = @(8081, 4300)

if ($Remove) {
  foreach ($port in $ports) {
    netsh interface portproxy delete v4tov4 listenport=$port listenaddress=0.0.0.0 | Out-Null
    Remove-NetFirewallRule -DisplayName "wallet-coach $port" -ErrorAction SilentlyContinue
  }
  Write-Host "제거했습니다." -ForegroundColor Green
  netsh interface portproxy show v4tov4
  return
}

# The WSL address changes on every reboot, so it is read now rather than hard-coded.
$wslIp = (wsl.exe -d Ubuntu hostname -I).Trim().Split(' ')[0]
if (-not $wslIp) { throw "WSL 주소를 읽지 못했습니다. WSL이 실행 중인지 확인하세요." }

foreach ($port in $ports) {
  netsh interface portproxy delete v4tov4 listenport=$port listenaddress=0.0.0.0 2>$null | Out-Null
  netsh interface portproxy add v4tov4 listenport=$port listenaddress=0.0.0.0 connectport=$port connectaddress=$wslIp | Out-Null
  Remove-NetFirewallRule -DisplayName "wallet-coach $port" -ErrorAction SilentlyContinue
  New-NetFirewallRule -DisplayName "wallet-coach $port" -Direction Inbound -Action Allow `
    -Protocol TCP -LocalPort $port -Profile Any -RemoteAddress LocalSubnet | Out-Null
}

# The adapter with a default gateway is the one facing the Wi-Fi; picking by name would catch
# "vEthernet (WSL)", which is the address the phone cannot reach.
$lan = (Get-NetIPConfiguration |
  Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
  Select-Object -First 1).IPv4Address.IPAddress

# Printed rather than assumed: the profile is what decides whether the rules above are consulted
# at all, and it is the one setting here the script deliberately leaves alone.
$profiles = Get-NetConnectionProfile | Where-Object { $_.IPv4Connectivity -ne 'Disconnected' }

Write-Host ""
foreach ($item in $profiles) {
  Write-Host ("네트워크 {0} ({1}) · {2}" -f $item.Name, $item.InterfaceAlias, $item.NetworkCategory) -ForegroundColor DarkGray
}
Write-Host "WSL $wslIp -> Windows 0.0.0.0 (8081, 4300) 연결했습니다." -ForegroundColor Green
Write-Host "폰에서 쓸 주소: http://$lan" -ForegroundColor Cyan
Write-Host ""
Write-Host "이제 WSL에서 터널 없이 실행하세요:" -ForegroundColor Yellow
Write-Host "  npm run server"
Write-Host "  npm run start:phone"
Write-Host ""
netsh interface portproxy show v4tov4
