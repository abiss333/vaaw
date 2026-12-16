$ErrorActionPreference = "Stop"

# Pinned sing-box for reproducible builds. Bump deliberately and keep in sync
# with the iOS Libbox pin when that makes sense. The SHA-256 must match the
# digest GitHub publishes for the release asset (see releases/latest API).
$Singleton = if ($env:SING_BOX_VERSION) { $env:SING_BOX_VERSION } else { "1.14.9" }
$ExpectedSha256 = if ($env:SING_BOX_SHA256) { $env:SING_BOX_SHA256 } else { "51fe912f6b357aca1863a747e9e521603c922fdc1557eecbef5f1271186c76f1" }

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$BinDir = Join-Path $RootDir "resources\bin"
New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

$AssetName = "sing-box-$Singleton-windows-amd64.zip"
$DownloadUrl = "https://github.com/SagerNet/sing-box/releases/download/v$Singleton/$AssetName"

Write-Host "Downloading pinned sing-box v$Singleton from GitHub releases..."
$TempZip = Join-Path $env:TEMP "sing-box-win64.zip"
$TempExtract = Join-Path $env:TEMP "sing-box-extract"
if (Test-Path $TempExtract) { Remove-Item -Recurse -Force $TempExtract }

Invoke-WebRequest -Uri $DownloadUrl -OutFile $TempZip

$ActualSha256 = (Get-FileHash $TempZip -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Host "Downloaded SHA-256: $ActualSha256"
if ($ActualSha256 -ne $ExpectedSha256.ToLowerInvariant()) {
    throw "SHA-256 mismatch for ${AssetName}: expected $ExpectedSha256, got $ActualSha256. Aborting — do NOT ship this proxy binary."
}

Expand-Archive -Path $TempZip -DestinationPath $TempExtract -Force
$ExeFile = Get-ChildItem -Path $TempExtract -Recurse -Filter "sing-box.exe" | Select-Object -First 1
if (-not $ExeFile) {
    throw "sing-box.exe was not found inside downloaded archive."
}

$DestExe = Join-Path $BinDir "sing-box.exe"
Copy-Item -Path $ExeFile.FullName -Destination $DestExe -Force

Remove-Item -Force $TempZip -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $TempExtract -ErrorAction SilentlyContinue

Write-Host "Verified and saved sing-box.exe to: $DestExe"
& $DestExe version
