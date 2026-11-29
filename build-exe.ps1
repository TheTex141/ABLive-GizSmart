# AB Live GizSmart - Windows build script (called by build-exe.bat)
$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath $PSScriptRoot
$log = Join-Path $PSScriptRoot 'build-log.txt'
"AB Live GizSmart build  $(Get-Date)" | Out-File $log -Encoding utf8

function Step($text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan; "== $text" | Out-File $log -Append -Encoding utf8 }
function Run($cmd) {
  Write-Host "> $cmd" -ForegroundColor DarkGray
  cmd /c "$cmd 2>&1" | Tee-Object -FilePath $log -Append | Out-Host
  return $LASTEXITCODE
}
function Fail($why) {
  Write-Host ''; Write-Host "BUILD FAILED: $why" -ForegroundColor Red
  Write-Host "Send build-log.txt (in this folder) to Claude and it can see exactly what went wrong." -ForegroundColor Yellow
  "BUILD FAILED: $why" | Out-File $log -Append -Encoding utf8
  Read-Host 'Press Enter to close'; exit 1
}

# 1. Checks
Step 'Checking this PC'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'Node.js is not installed. Install the LTS version from nodejs.org, then run this again.' -ForegroundColor Yellow
  Start-Process 'https://nodejs.org'; Read-Host 'Press Enter to close'; exit 1
}
$nodeV = (node -v); Write-Host "Node $nodeV, npm $(npm -v)"; "Node $nodeV" | Out-File $log -Append
if ($PSScriptRoot -match 'OneDrive') {
  Write-Host 'This folder is inside OneDrive, which often blocks the build.' -ForegroundColor Yellow
  Write-Host 'If it fails, move the folder to C:\GizSmart and run this again.' -ForegroundColor Yellow
}
if ($PSScriptRoot.Length -gt 120) { Write-Host 'This folder path is very long. If it fails, move the folder to C:\GizSmart.' -ForegroundColor Yellow }

# 2. Install
Step 'Installing build tools (first time takes a few minutes)'
$env:npm_config_audit = 'false'; $env:npm_config_fund = 'false'; $env:npm_config_update_notifier = 'false'
if ((Run 'npm install --no-audit --no-fund --loglevel=error') -ne 0) {
  Step 'Install failed - clearing the download cache and trying once more'
  Run 'npm cache clean --force' | Out-Null
  if (Test-Path node_modules) { Remove-Item node_modules -Recurse -Force -ErrorAction SilentlyContinue }
  if ((Run 'npm install --no-audit --no-fund --loglevel=error') -ne 0) { Fail 'npm install did not finish (check the internet connection, or antivirus blocking node.exe).' }
}

# 3. Build
if (Test-Path dist) { Remove-Item dist -Recurse -Force -ErrorAction SilentlyContinue }
Step 'Building the .exe'
$code = Run 'npx --no-install electron-builder --win nsis portable --publish never'
if ($code -ne 0) {
  # Usually a half-finished download of Electron or the installer tools: clear it and try again.
  Step 'First attempt failed - clearing the download cache and trying again'
  foreach ($c in @('electron-builder\Cache', 'electron\Cache')) { $p = Join-Path $env:LOCALAPPDATA $c; if (Test-Path $p) { Remove-Item $p -Recurse -Force -ErrorAction SilentlyContinue } }
  $code = Run 'npx --no-install electron-builder --win nsis portable --publish never'
}
if ($code -ne 0) {
  Step 'Second attempt failed - building a plain folder version instead'
  $code = Run 'npx --no-install electron-builder --win dir -c.win.signAndEditExecutable=false --publish never'
  if ($code -ne 0) { Fail 'electron-builder could not build the app.' }
  Write-Host ''; Write-Host 'Built a folder version: dist\win-unpacked\AB Live GizSmart.exe' -ForegroundColor Green
  Write-Host 'Run it from there, or copy the whole win-unpacked folder anywhere (e.g. C:\GizSmart).' -ForegroundColor Green
} else {
  Write-Host ''; Write-Host 'DONE. The installer and the portable .exe are in the dist folder.' -ForegroundColor Green
}
'DONE' | Out-File $log -Append
Start-Process explorer.exe (Join-Path $PSScriptRoot 'dist')
Read-Host 'Press Enter to close'
