$env:JAVA_HOME = 'C:\Users\MosheMendelovich\.gradle\jdks\eclipse_adoptium-17-amd64-windows.2'
$env:ANDROID_SERIAL = 'emulator-5554'
Set-Location 'C:\Users\MosheMendelovich\kehila-app\android'
.\gradlew.bat app:installDebug -PreactNativeArchitectures=x86_64
Write-Host "BUILD-EXIT: $LASTEXITCODE"
