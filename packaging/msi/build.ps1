# Builds the MSI around an already built tts-webui exe. Needs WiX v5:
#   dotnet tool install --global wix --version 5.0.2
#
#   ./packaging/msi/build.ps1 -Version 3.1.0 -Exe tts-webui-windows-amd64.exe -Out tts-webui-3.1.0-x64.msi
param(
    [Parameter(Mandatory)][string]$Version,
    [Parameter(Mandatory)][string]$Exe,
    [Parameter(Mandatory)][string]$Out,
    [ValidateSet('x64', 'arm64')][string]$Arch = 'x64'
)
$ErrorActionPreference = 'Stop'

# MSI versions are numbers only: 3.1.0-rc1 builds as 3.1.0.
$msiVersion = $Version -replace '-.*$', ''
if ($msiVersion -notmatch '^\d+\.\d+\.\d+$') { throw "version '$Version' is not major.minor.patch" }
$exePath = (Resolve-Path $Exe).Path
$iconPath = (Resolve-Path (Join-Path $PSScriptRoot '..\..\frontend\public\favicon.ico')).Path

wix build (Join-Path $PSScriptRoot 'tts-webui.wxs') -arch $Arch -d "Version=$msiVersion" -d "Exe=$exePath" -d "Icon=$iconPath" -o $Out
if ($LASTEXITCODE -ne 0) { throw "wix build failed with exit code $LASTEXITCODE" }
Write-Output "built $Out"
