# Exercise the Windows launchers in a fresh process. Leave daily browser profiles untouched.
param(
    [ValidateSet('windows','lite','source')] [string]$Variant = 'windows',
    [ValidateRange(1024,65535)][int]$Port=5258
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$previousPort=$env:HIYORI_PORT
$previousOpen=$env:HIYORI_NO_OPEN
$previousPath=$env:Path
$bundled=$Variant -eq 'windows'
$expected=(Get-Command node.exe).Source
$startName='Start.cmd'
if ($Variant -eq 'source') {
    $cwd=$repo
    $startName='启动日和日语.cmd'
} else {
    $archive=if($bundled){'Hiyori-Windows-x64.zip'}else{'Hiyori.zip'}
    $file = Join-Path $repo "release\$archive"
    $hash=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    if($hash -ne (Get-Content -LiteralPath "$file.sha256").Split(' ')[0]){ throw 'Archive checksum mismatch' }
    $output=Join-Path $repo ('.scratch\启动试走 '+[Guid]::NewGuid().ToString('N'))
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($file,$output)
    $cwd=Join-Path $output 'Hiyori'
    if($bundled){$expected=Join-Path $cwd 'runtime\node.exe'}
}
$launcher=Join-Path $cwd $startName
if(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue){throw 'Test port in use'}
$start=$null
$server=$null
$origin="http://127.0.0.1:$Port"
$env:HIYORI_PORT=[string]$Port
$env:HIYORI_NO_OPEN='1'
$report=[ordered]@{ time=[DateTimeOffset]::UtcNow.ToString('o');variant=$Variant;port=$Port;file=$startName;noSystemNode=$false;browserSuppressed=$true;passed=$false }
if($hash){$report.sha256=$hash}
function Start-HiyoriLauncher {
    try {
        if($bundled){
            $env:Path="$env:SystemRoot\System32;$env:SystemRoot"
            if(Get-Command node.exe -ErrorAction SilentlyContinue){throw 'Node is still on the test path'}
            $report.noSystemNode=$true
        }
        Start-Process -FilePath $launcher -WorkingDirectory $cwd -PassThru -WindowStyle Hidden
    }finally{$env:Path=$previousPath}
}
try {
    $start=Start-HiyoriLauncher
    $timer=[Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt 40) {
        if ($start.HasExited){throw 'Launcher stopped before serving'}
        try{ $response=Invoke-WebRequest -Uri "$origin/" -Method Head -UseBasicParsing -TimeoutSec 2;break }
        catch{ Start-Sleep -Milliseconds 150 }
    }
    $elapsed=$timer.ElapsedMilliseconds
    if ($response.StatusCode -ne 200 -or $response.Headers['X-Hiyori'] -notcontains '1') {throw 'Unexpected app response'}
    $listener=Get-NetTCPConnection -LocalPort $Port -State Listen -LocalAddress '127.0.0.1'
    $candidate=Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
    if ($candidate.ExecutablePath -ne $expected -or $candidate.ParentProcessId -ne $start.Id -or $candidate.CommandLine -notmatch '(serve|launcher)\.mjs') {
        throw 'Unexpected process identity'
    }
    $server=Get-Process -Id $candidate.ProcessId
    $report.httpStatus=[int]$response.StatusCode
    $report.readyMs=$elapsed
    $report.runtime=(Get-Item -LiteralPath $expected).VersionInfo.ProductVersion
    $report.loopback=$listener.LocalAddress
    $report.audioType=[string](Invoke-WebRequest "$origin/voice/n1-listening.mp3" -Method Head -UseBasicParsing).Headers['Content-Type']
    if ($report.audioType -notlike 'audio/mpeg*'){throw 'Audio MIME type mismatch'}
    $again=Start-HiyoriLauncher
    if(!$again.WaitForExit(9000) -or $again.ExitCode -ne 0){throw 'Second invocation failed'}
    $report.reused=(!$server.HasExited -and ((Invoke-WebRequest -Uri "$origin/" -UseBasicParsing -Method Head).StatusCode -eq 200))
    if(!$report.reused){throw 'Failed to reuse server'}
    $report.passed=$true
} finally {
    $env:HIYORI_PORT=$previousPort
    $env:HIYORI_NO_OPEN=$previousOpen
    $env:Path=$previousPath
    if($server -and !$server.HasExited){ Stop-Process -InputObject $server -ErrorAction Stop;[void]$server.WaitForExit(6000) }
    if($start -and !$start.HasExited){[void]$start.WaitForExit(1200)}
    $report.stopped=($null -ne $server -and $server.HasExited)
    $report | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath (Join-Path $repo "docs\evidence\launcher-$Variant.json")
    $report | ConvertTo-Json
}
