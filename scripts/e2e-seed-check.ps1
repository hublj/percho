$ErrorActionPreference = 'Continue'
$run = Join-Path $env:TEMP 'percho-e2e'
if (Test-Path $run) { Remove-Item $run -Recurse -Force }
New-Item -ItemType Directory -Path $run | Out-Null
$agent = Join-Path $run 'agent'
New-Item -ItemType Directory -Path $agent | Out-Null
$ud = Join-Path $run 'userdata'
$exe = 'E:\percho-main\packages\desktop\dist\local\win-unpacked\Percho.exe'

# Start-Process 继承当前进程环境，所以在这里设，用完立刻删
$env:PERCHO_AGENT_DIR = $agent
$env:PERCHO_RELEASE_CHANNEL = 'stable'

$p = Start-Process -FilePath $exe -ArgumentList @('--user-data-dir', $ud) -WorkingDirectory (Split-Path $exe) -PassThru -WindowStyle Hidden
Remove-Item Env:\PERCHO_AGENT_DIR -ErrorAction SilentlyContinue
Remove-Item Env:\PERCHO_RELEASE_CHANNEL -ErrorAction SilentlyContinue
"started PID=$($p.Id)  agent=$agent"

$deadline = (Get-Date).AddSeconds(100); $done = $false
while ((Get-Date) -lt $deadline) {
	Start-Sleep -Seconds 3
	if (Test-Path "$agent\.percho-agent-seed.json") { $done = $true; break }
	if ($p.HasExited) { "exited early code=$($p.ExitCode)"; break }
}
"marker appeared: $done"

Write-Output "=== temp agent dir after run ==="
if (Test-Path $agent) {
	Get-ChildItem $agent -Recurse -Force -File | ForEach-Object {
		$rel = $_.FullName.Substring($agent.Length + 1)
		'  {0,-44} {1}' -f $rel, ('{0:N0} B' -f $_.Length)
	}
}
Write-Output "=== marker content ==="
if (Test-Path "$agent\.percho-agent-seed.json") { Get-Content "$agent\.percho-agent-seed.json" -Raw }

Write-Output "=== SYSTEM.md hash compare (seed vs injected) ==="
$s = Get-FileHash 'E:\percho-main\packages\desktop\resources\agent-bootstrap\SYSTEM.md' -Algorithm SHA256
if (Test-Path "$agent\SYSTEM.md") {
	$t = Get-FileHash "$agent\SYSTEM.md" -Algorithm SHA256
	'  seed: ' + $s.Hash
	'  injd: ' + $t.Hash
	'  match: ' + ($s.Hash -eq $t.Hash)
} else { '  injected SYSTEM.md MISSING' }

Write-Output "=== first 2 lines of injected SYSTEM.md ==="
if (Test-Path "$agent\SYSTEM.md") { Get-Content "$agent\SYSTEM.md" -TotalCount 2 }

Write-Output "=== agents/ subdir ==="
if (Test-Path "$agent\agents") {
	Get-ChildItem "$agent\agents" -Force | ForEach-Object { '  {0}  {1:N0} B' -f $_.Name, $_.Length }
} else { '  agents/ MISSING' }

Write-Output "=== cleanup ==="
Get-Process -Name 'Percho' -ErrorAction SilentlyContinue | Where-Object { $_.Path -like 'E:\percho-main*' } | ForEach-Object {
	"  killing PID=$($_.Id)"; $_ | Stop-Process -Force
}
if ($p -and -not $p.HasExited) { $p | Stop-Process -Force -ErrorAction SilentlyContinue }
Start-Sleep 3
Get-Process -Name 'Percho' -ErrorAction SilentlyContinue | Where-Object { $_.Path -like 'E:\percho-main*' } | ForEach-Object {
	"  killing straggler PID=$($_.Id)"; $_ | Stop-Process -Force
}
"done"
