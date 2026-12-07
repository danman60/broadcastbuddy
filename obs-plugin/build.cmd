@echo off
setlocal
cd /d "%~dp0"
where cl >nul 2>&1
if errorlevel 1 (
  for /f "usebackq delims=" %%i in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "BB_VS=%%i"
)
if defined BB_VS call "%BB_VS%\VC\Auxiliary\Build\vcvars64.bat"
if errorlevel 1 exit /b 1
if not exist build mkdir build
cl /nologo /std:c++17 /EHsc /O2 /W4 /MD /LD /Fobuild\ /Febuild\broadcastbuddy.dll broadcastbuddy.cpp /link bcrypt.lib iphlpapi.lib ws2_32.lib user32.lib
exit /b %errorlevel%
