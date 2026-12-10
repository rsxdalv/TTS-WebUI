# Installs the MSI silently, checks what it put where, uninstalls it and checks
# that the program is gone and the app data is not. It really installs, so it is
# meant for CI; it refuses to run where TTS WebUI is already installed.
param([Parameter(Mandatory)][string]$Msi)
$ErrorActionPreference = 'Stop'

$program = Join-Path $env:LOCALAPPDATA 'Programs\TTS-WebUI'
$data = Join-Path $env:LOCALAPPDATA 'TTS-WebUI'
$menu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\TTS WebUI'
foreach ($p in $program, $data) {
    if (Test-Path $p) { throw "$p already exists: not running the install test here" }
}
$desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) 'TTS WebUI.lnk'
$msiPath = (Resolve-Path $Msi).Path

function Invoke-Msi([string]$verb) {
    $log = Join-Path ([IO.Path]::GetTempPath()) "tts-webui-msi$($verb.Replace('/', '-')).log"
    $p = Start-Process msiexec -ArgumentList $verb, "`"$msiPath`"", '/qn', '/l*v', "`"$log`"" -Wait -PassThru
    if ($p.ExitCode -ne 0) {
        Get-Content $log -Tail 60
        throw "msiexec $verb failed with exit code $($p.ExitCode)"
    }
}

function Assert([bool]$ok, [string]$what) {
    if (-not $ok) { throw "failed: $what" }
    Write-Output "ok: $what"
}

Invoke-Msi '/i'
$exe = Join-Path $program 'tts-webui.exe'
Assert (Test-Path $exe) 'the program is installed'
Assert ((& $exe --version) -like 'tts-webui *') 'the program runs'
Assert (Test-Path (Join-Path $menu 'TTS WebUI.lnk')) 'the Start menu has TTS WebUI'
Assert (Test-Path (Join-Path $menu 'Delete TTS WebUI engines and models.lnk')) 'the Start menu has the delete entry'
Assert (Test-Path $desktop) 'the desktop has TTS WebUI'

# Stand in for a downloaded app with one engine and one output.
New-Item -ItemType Directory -Force "$data\installer_scripts", "$data\.venvs\x", "$data\outputs" | Out-Null
Set-Content "$data\outputs\a.wav" 'x'

Invoke-Msi '/x'
Assert (-not (Test-Path $exe)) 'the program is removed'
Assert (-not (Test-Path $menu)) 'the Start menu folder is removed'
Assert (-not (Test-Path $desktop)) 'the desktop shortcut is removed'
Assert (Test-Path "$data\.venvs\x") 'a silent uninstall keeps the engines'
Assert (Test-Path "$data\outputs\a.wav") 'a silent uninstall keeps the outputs'

# The command the uninstaller dialog and the Start menu entry run.
$exeCopy = Join-Path ([IO.Path]::GetTempPath()) 'tts-webui-test.exe'
Invoke-Msi '/i'
Copy-Item $exe $exeCopy -Force
Invoke-Msi '/x'
& $exeCopy remove-engines --root $data --yes
Assert (-not (Test-Path "$data\.venvs")) 'remove-engines deletes the engines'
Assert (Test-Path "$data\outputs\a.wav") 'remove-engines keeps the outputs'
Remove-Item $data -Recurse -Force
Remove-Item $exeCopy -Force
