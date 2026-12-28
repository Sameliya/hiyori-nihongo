# Optional packaging step. No installer, registry, path or machine settings are changed.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$folder = Join-Path $repo '.scratch\runtime-win-x64'
$version = '24.24.0'
$stem = "node-v$version-win-x64"
$source = "https://nodejs.org/dist/v$version"
$expectedZip = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
$expectedExe = '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'
$ProgressPreference = 'SilentlyContinue'
[void](New-Item -ItemType Directory -Force -Path $folder)
$archive = Join-Path $folder "$stem.zip"
$sums = Join-Path $folder 'SHASUMS256.txt'
Invoke-WebRequest -UseBasicParsing "$source/SHASUMS256.txt" -OutFile $sums -TimeoutSec 30
$published = Get-Content -LiteralPath $sums -Encoding utf8
if ($published -notcontains "$expectedZip  $stem.zip" -or $published -notcontains "$expectedExe  win-x64/node.exe") {
    throw 'Unexpected release checksums'
}
if (!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expectedZip) {
    Invoke-WebRequest -UseBasicParsing "$source/$stem.zip" -OutFile $archive -TimeoutSec 240
}
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expectedZip) {
    throw 'Archive checksum mismatch'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$reader = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    foreach ($name in @('node.exe','LICENSE')) {
        $entry = $reader.GetEntry("$stem/$name")
        if (!$entry) { throw "Missing $name" }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $folder $name), $true)
    }
} finally {
    $reader.Dispose()
}
$binary = Join-Path $folder 'node.exe'
$sign = Get-AuthenticodeSignature -LiteralPath $binary
if ($sign.Status -ne 'Valid' -or $sign.SignerCertificate.Subject -notmatch 'CN=OpenJS Foundation') {
    throw 'Expected the original Windows binary signed by OpenJS Foundation'
}
if ((Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash -ne $expectedExe) {
    throw 'Runtime checksum mismatch'
}
$actual = & $binary --version
if ($actual -ne "v$version") { throw 'Runtime version mismatch' }
$evidence = Join-Path $repo 'docs\evidence'
[void](New-Item -ItemType Directory -Force -Path $evidence)
$report = [ordered]@{
    time = [DateTimeOffset]::UtcNow.ToString('o')
    release = "$source/$stem.zip"
    checksums = "$source/SHASUMS256.txt"
    platform = 'win-x64'
    version = $actual
    signature = $sign.Status.ToString()
    subject = $sign.SignerCertificate.Subject
    archiveSha256 = $expectedZip
    executableSha256 = $expectedExe
    licenseSha256 = (Get-FileHash -LiteralPath (Join-Path $folder 'LICENSE') -Algorithm SHA256).Hash.ToLowerInvariant()
}
$report | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $evidence 'runtime.json') -Encoding UTF8
$report | ConvertTo-Json
