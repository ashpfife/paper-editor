# Starts Paper Editor (if it isn't already running) and opens it in the browser.
# Used by the desktop shortcut. The server runs in a minimized window titled
# "Paper Editor server"; close that window to stop it.

$url = "http://localhost:5173"
$project = Split-Path -Parent $PSScriptRoot

function Test-Up {
  try { (Invoke-WebRequest -UseBasicParsing "$url/api/health" -TimeoutSec 2).StatusCode -eq 200 } catch { $false }
}

if (-not (Test-Up)) {
  Start-Process cmd.exe -ArgumentList "/k title Paper Editor server && npm run dev" -WorkingDirectory $project -WindowStyle Minimized
  $deadline = (Get-Date).AddSeconds(60)
  while (-not (Test-Up) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
}

Start-Process $url
