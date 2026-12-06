$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$BinDir = Join-Path $RootDir "resources\bin"
New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

Write-Host "Fetching latest sing-box release metadata from GitHub..."
$Release = Invoke-RestMethod -Uri "https://api.github.com/repos/SagerNet/sing-box/releases/latest" -Headers @{
    "User-Agent" = "WaveCloud-Setup"
}

$Asset = $Release.assets | Where-Object { $_.name -match "windows-amd64\.zip$" -and $_.name -notmatch "legacy" } | Select-Object -First 1
if (-not $Asset) {
    throw "Could not find windows-amd64.zip asset in latest sing-box release."
}

$TempZip = Join-Path $env:TEMP "sing-box-win64.zip"
$TempExtract = Join-Path $env:TEMP "sing-box-extract"
if (Test-Path $TempExtract) { Remove-Item -Recurse -Force $TempExtract }

Write-Host "Downloading $($Asset.name)..."
Invoke-WebRequest -Uri $Asset.browser_download_url -OutFile $TempZip

Expand-Archive -Path $TempZip -DestinationPath $TempExtract -Force
$ExeFile = Get-ChildItem -Path $TempExtract -Recurse -Filter "sing-box.exe" | Select-Object -First 1
if (-not $ExeFile) {
    throw "sing-box.exe was not found inside downloaded archive."
}

$DestExe = Join-Path $BinDir "sing-box.exe"
Copy-Item -Path $ExeFile.FullName -Destination $DestExe -Force

Remove-Item -Force $TempZip -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $TempExtract -ErrorAction SilentlyContinue

Write-Host "Done! Saved sing-box.exe to: $DestExe"
& $DestExe version
