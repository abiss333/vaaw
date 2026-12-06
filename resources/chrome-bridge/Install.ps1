param([Parameter(Mandatory=$true)][string]$Target,[Parameter(Mandatory=$true)][string]$ExtensionId)
$ErrorActionPreference = 'Stop'
if ($ExtensionId -notmatch '^[a-p]{32}$') { throw 'Invalid extension ID' }
$native = Join-Path $Target 'WaveCloudChromeHost.exe'
# Restrict bridge files (including its local authentication key) to this user and SYSTEM.
$acl = New-Object System.Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true,$false)
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$inherit = [System.Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
$acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sid,'FullControl',$inherit,'None','Allow')))
$systemSid = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-18')
$acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($systemSid,'FullControl',$inherit,'None','Allow')))
Set-Acl -LiteralPath $Target -AclObject $acl
if (Test-Path -LiteralPath $native) { Remove-Item -LiteralPath $native -Force }
Add-Type -Path (Join-Path $Target 'NativeHost.cs') -ReferencedAssemblies 'System.dll','System.Web.Extensions.dll','System.Core.dll','System.Security.dll' -OutputAssembly $native -OutputType ConsoleApplication
$manifest = @{name='app.wavecloud.chrome_bridge';description='WaveCloud local Chrome companion';path=$native;type='stdio';allowed_origins=@("chrome-extension://$ExtensionId/")}
$manifestPath = Join-Path $Target 'native-host.json'
[IO.File]::WriteAllText($manifestPath,($manifest | ConvertTo-Json -Depth 5),(New-Object Text.UTF8Encoding($false)))
$key = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\app.wavecloud.chrome_bridge'
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $manifestPath
Write-Output 'WaveCloud Chrome host registered for current user.'
