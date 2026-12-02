$base = 'E:\percho-main\packages\desktop\dist\local'
Write-Output '=== dist\local top-level files ==='
Get-ChildItem $base -File | Sort-Object Name | ForEach-Object {
	'  {0,-32} {1,8:N1} MB  {2}' -f $_.Name, ($_.Length / 1MB), $_.LastWriteTime
}

Write-Output '=== win-unpacked\resources ==='
$res = "$base\win-unpacked\resources"
Get-ChildItem $res | ForEach-Object {
	$size = if ($_.PSIsContainer) { '<dir>' } else { ('{0:N1} MB' -f ($_.Length / 1MB)) }
	'  {0,-28} {1}' -f $_.Name, $size
}

Write-Output '=== packed agent-bootstrap (inside product) ==='
$ab = "$res\agent-bootstrap"
if (Test-Path $ab) {
	Get-ChildItem $ab -Recurse -File | ForEach-Object {
		$rel = $_.FullName.Substring($ab.Length + 1)
		'  {0,-24} {1}' -f $rel, $_.Length
	}
} else {
	'  MISSING'
}

Write-Output '=== Percho.exe ==='
$exe = Get-Item "$base\win-unpacked\Percho.exe"
'  {0} bytes ({1:N1} MB)' -f $exe.Length, ($exe.Length / 1MB)

Write-Output '=== SYSTEM.md head inside packed product ==='
$sy = "$ab\SYSTEM.md"
if (Test-Path $sy) {
	Get-Content $sy -TotalCount 3
} else {
	'  MISSING'
}

Write-Output '=== marker file present? ==='
'Test-Path .percho-agent-seed.json: ' + (Test-Path "$ab\.percho-agent-seed.json")
