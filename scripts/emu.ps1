# Starts the Android emulator (with public DNS), waits for it to boot,
# connects Metro and opens the dev build. Usage: emu [-Snapshot] [-NoMetro]
param(
  [switch]$Snapshot, # allow a quick-boot snapshot (default is a cold boot)
  [switch]$NoMetro   # don't start Metro (use when it is already running)
)

$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$emulator = "$sdk\emulator\emulator.exe"
$adb = "$sdk\platform-tools\adb.exe"
$avd = 'Medium_Phone_API_36'
$project = 'C:\Users\MosheMendelovich\kehila-app'
$deepLink = 'exp+kehila-app://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081'

# 1. Emulator: start only if not already running
$running = (& $adb devices) -match '^emulator-\d+\s+device'
if ($running) {
  Write-Host 'Emulator already running.' -ForegroundColor Yellow
} else {
  # Keep the window on-screen (top-left, small enough for a ~750px-high display)
  $ini = "$env:USERPROFILE\.android\avd\Medium_Phone.avd\emulator-user.ini"
  if (Test-Path $ini) { (Get-Content $ini) -replace '^window\.x = .*','window.x = 20' -replace '^window\.y = .*','window.y = 0' | Set-Content $ini }
  $emuArgs = @('-avd', $avd, '-no-boot-anim', '-gpu', 'swiftshader_indirect', '-scale', '0.23', '-dns-server', '8.8.8.8,1.1.1.1')
  if (-not $Snapshot) { $emuArgs += '-no-snapshot' }
  Start-Process -FilePath $emulator -ArgumentList $emuArgs -WindowStyle Hidden
  Write-Host 'Starting emulator...' -ForegroundColor Cyan
  # The emulator restores a saved window position that can be off-screen; pull it to the top-left once it has a window
  Add-Type -Namespace Win -Name Pos -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int cx, uint f);'
  for ($i = 0; $i -lt 30; $i++) {
    $w = Get-Process | Where-Object { $_.MainWindowTitle -like 'Android Emulator*' } | Select-Object -First 1
    if ($w) { [Win.Pos]::SetWindowPos($w.MainWindowHandle, [IntPtr]::Zero, 20, 0, 0, 0, 0x0005) | Out-Null; break }
    Start-Sleep -Seconds 2
  }
  # Poll until adb sees the device and Android reports boot complete (null-safe)
  while ($true) {
    Start-Sleep -Seconds 3
    $up = (& $adb devices) -match '^emulator-\d+\s+device'
    if ($up) {
      $boot = "$(& $adb shell getprop sys.boot_completed 2>$null)".Trim()
      if ($boot -eq '1') { break }
    }
  }
  Write-Host 'Emulator booted.' -ForegroundColor Green
}

# 2. Metro (new window), unless already listening on 8081
$metroUp = Test-NetConnection -ComputerName 127.0.0.1 -Port 8081 -InformationLevel Quiet -WarningAction SilentlyContinue
if (-not $NoMetro -and -not $metroUp) {
  Start-Process powershell -ArgumentList '-NoExit', '-Command', "Set-Location '$project'; npx expo start --dev-client --port 8081"
  Write-Host 'Metro starting in a new window.' -ForegroundColor Cyan
  Start-Sleep -Seconds 8
}

# 3. Connect and open the app
& $adb reverse tcp:8081 tcp:8081 | Out-Null
& $adb shell "am start -a android.intent.action.VIEW -d '$deepLink'" | Out-Null
Write-Host 'App opened.' -ForegroundColor Green
