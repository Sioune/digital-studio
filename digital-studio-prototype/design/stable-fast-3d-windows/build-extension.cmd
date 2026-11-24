@echo off
set "VSLANG=1033"
set "PYTHONUTF8=1"
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
if errorlevel 1 exit /b %errorlevel%
set "DISTUTILS_USE_SDK=1"
set "PATH=%~dp0..\stable-fast-3d-env\Scripts;%PATH%"
set "MAX_JOBS=2"
set "USE_CUDA=0"
set "USE_NATIVE_ARCH=0"
"%~dp0..\stable-fast-3d-env\Scripts\python.exe" -m pip install --no-build-isolation --no-deps "%~dp0%~1"
exit /b %errorlevel%
