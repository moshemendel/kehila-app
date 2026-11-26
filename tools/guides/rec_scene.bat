@echo off
rem Usage: rec_scene.bat <video> <scene>   e.g. rec_scene.bat gabbai-app-1-prayers add
rem Mirrors the phone and records it to assets\guides\<video>\app-raw\<scene>.mp4. Close the scrcpy window to stop and save.
setlocal
if "%~2"=="" (echo Usage: rec_scene.bat ^<video^> ^<scene^> & exit /b 1)
set SCRCPY=C:\Users\MosheMendelovich\Downloads\scrcpy-win64-v3.3.4\scrcpy-win64-v3.3.4\scrcpy.exe
set OUT=%~dp0..\..\assets\guides\%~1\app-raw
if not exist "%OUT%" mkdir "%OUT%"
taskkill /IM scrcpy.exe >nul 2>&1
timeout /t 1 >nul
start "" pythonw "%~dp0rec_timer.py" "%~1" "%~2"
echo Recording scene %~2 -- close the phone window to stop.
"%SCRCPY%" --no-audio --stay-awake --max-fps=30 --video-bit-rate=8M --record="%OUT%\%~2.mp4" --record-format=mp4 --window-title="REC %~2"
echo Saved %OUT%\%~2.mp4
