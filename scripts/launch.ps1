# For a desktop shortcut on Windows: starts Paper Editor (if it isn't already
# running) and opens it in the browser. Runs the one-step launcher
# (scripts/start.mjs) on port 5173, the address the app has always used here,
# so papers saved in the browser stay where they are. The app runs in a
# minimized window titled "Paper Editor"; close that window to stop it.
#
# Shortcut target:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "<folder>\scripts\launch.ps1"

$port = 5173
$project = Split-Path -Parent $PSScriptRoot

# A developer copy (npm run dev) of this project holding the port is stopped
# first: if its server half has died, the page loads but nothing works.
$listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
foreach ($l in $listeners) {
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)" -ErrorAction SilentlyContinue
  if ($p -and $p.CommandLine -like "*paper-editor*vite*") {
    # Stop the whole "npm run dev" window it came from.
    $top = $p
    while ($true) {
      $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($top.ParentProcessId)" -ErrorAction SilentlyContinue
      if (-not $parent -or $parent.Name -notin @("node.exe", "cmd.exe")) { break }
      $top = $parent
    }
    taskkill.exe /PID $top.ProcessId /T /F | Out-Null
    Start-Sleep -Milliseconds 500
  }
}

# start.mjs opens the browser itself, or just opens it if the app is already
# running and up to date (an out-of-date copy is restarted with the new code).
Start-Process cmd.exe -ArgumentList "/c title Paper Editor && set PORT=$port&& set STRICT_PORT=1&& node scripts\start.mjs || pause" -WorkingDirectory $project -WindowStyle Minimized
