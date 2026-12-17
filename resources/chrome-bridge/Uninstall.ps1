$ErrorActionPreference='Stop'
$key='HKCU:\Software\Google\Chrome\NativeMessagingHosts\app.driftune.chrome_bridge'
if(Test-Path $key){Remove-Item -Path $key -Recurse -Force}
Write-Output 'Native messaging registration removed. Remove the extension in Chrome as well.'
