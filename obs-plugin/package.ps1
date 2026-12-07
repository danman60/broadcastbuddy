param(
    [Parameter(Mandatory)][string]$CompanionDirectory,
    [Parameter(Mandatory)][string]$OutputZip,
    [string]$PluginDll
)
$ErrorActionPreference = 'Stop'
if (!$PluginDll) { $PluginDll = Join-Path $PSScriptRoot 'build\broadcastbuddy.dll' }
$CompanionDirectory = (Resolve-Path -LiteralPath $CompanionDirectory).Path
$PluginDll = (Resolve-Path -LiteralPath $PluginDll).Path
if (!(Test-Path (Join-Path $CompanionDirectory 'BroadcastBuddy.exe'))) {
    throw 'Pass the Windows win-unpacked companion directory.'
}
if (Test-Path -LiteralPath $OutputZip) { throw "The output already exists: $OutputZip" }
$stage = Join-Path ([System.IO.Path]::GetTempPath()) "broadcastbuddy-obs-$([guid]::NewGuid())"
try {
    $binary = Join-Path $stage 'broadcastbuddy\bin\64bit'
    $data = Join-Path $stage 'broadcastbuddy\data'
    $locale = Join-Path $data 'locale'
    New-Item -ItemType Directory -Path $binary, $locale -Force | Out-Null
    Copy-Item (Join-Path $PSScriptRoot 'en-US.ini') -Destination $locale
    Copy-Item -LiteralPath $PluginDll -Destination (Join-Path $binary 'broadcastbuddy.dll')
    Copy-Item -LiteralPath $CompanionDirectory -Destination (Join-Path $data 'companion') -Recurse
    Copy-Item (Join-Path $PSScriptRoot 'install.ps1') -Destination $stage
    Copy-Item (Join-Path $PSScriptRoot 'README.md') -Destination $stage
    Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $OutputZip
} finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}
