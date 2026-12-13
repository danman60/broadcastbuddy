@echo off
setlocal
cd /d "%~dp0"
where cl >nul 2>&1
if errorlevel 1 (
  for /f "usebackq delims=" %%i in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "BB_VS=%%i"
)
if defined BB_VS call "%BB_VS%\VC\Auxiliary\Build\vcvars64.bat"
if errorlevel 1 exit /b 1
if not defined OBS_SOURCE_DIR set "OBS_SOURCE_DIR=%~dp0sdk\obs-studio"
if not exist "%OBS_SOURCE_DIR%\libobs\obs.h" (
  echo Set OBS_SOURCE_DIR to the OBS Studio 33.0.3 source checkout.
  exit /b 1
)
if not exist build mkdir build
if not exist build\obsconfig.h (
  >build\obsconfig.h echo #pragma once
  >>build\obsconfig.h echo #define OBS_RELEASE_CANDIDATE 0
  >>build\obsconfig.h echo #define OBS_BETA 0
)
lib /nologo /def:obs-imports.def /machine:x64 /out:build\obs.lib
if errorlevel 1 exit /b 1
cl /nologo /std:c++17 /EHsc /O2 /W4 /MD /LD /Ibuild /I"%OBS_SOURCE_DIR%\libobs" /Fobuild\ /Febuild\broadcastbuddy.dll broadcastbuddy.cpp paced-tail2.cpp stream-profile.cpp /link build\obs.lib bcrypt.lib iphlpapi.lib ws2_32.lib user32.lib
exit /b %errorlevel%
