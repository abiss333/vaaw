$ErrorActionPreference='Stop'
$key='HKCU:\Software\Google\Chrome\NativeMessagingHosts\app.wavecloud.chrome_bridge'
if(Test-Path $key){Remove-Item -Path $key -Recurse -Force}
Write-Output 'Native messaging registration removed. Remove the extension in Chrome as well.'
