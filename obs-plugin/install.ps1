$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'broadcastbuddy'
$plugins = Join-Path $env:ProgramData 'obs-studio\plugins'
$destination = Join-Path $plugins 'broadcastbuddy'
if (!(Test-Path (Join-Path $source 'bin\64bit\broadcastbuddy.dll')) -or
    !(Test-Path (Join-Path $source 'data\companion\BroadcastBuddy.exe'))) {
    throw 'Extract all files from the BroadcastBuddy OBS package first.'
}
if (Get-Process obs64 -ErrorAction SilentlyContinue) {
    throw 'Close OBS before installing the add-on.'
}
if (Test-Path $destination) {
    throw "A BroadcastBuddy plugin is already installed at $destination."
}
New-Item -ItemType Directory -Force -Path $plugins | Out-Null
Copy-Item -LiteralPath $source -Destination $destination -Recurse
Write-Host 'BroadcastBuddy added. Open OBS and select Docks > BroadcastBuddy.'
