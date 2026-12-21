$env:JAVA_HOME = 'C:\Users\MosheMendelovich\.gradle\jdks\eclipse_adoptium-17-amd64-windows.2'
Set-Location 'C:\Users\MosheMendelovich\kehila-app\android'
.\gradlew.bat app:assembleDebug -PreactNativeArchitectures=arm64-v8a
Write-Host "BUILD-EXIT: $LASTEXITCODE"
