$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public struct Box { public int Left, Top, Right, Bottom; }
public static class Desk {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Box box);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint what, uint x, uint y, uint data, UIntPtr extra);
}
'@

$env:TO_BY_DO_DATA_DIR = "$PWD\data"
New-Item -ItemType Directory -Force shots | Out-Null
function Shot($name) {
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $image = New-Object System.Drawing.Bitmap $area.Width, $area.Height
  [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $image.Save("$PWD\shots\windows-$name.png")
}
function Check($ok, $problem) {
  if (-not $ok) { Shot 'update-failed'; Get-Content server.log; throw $problem }
}

$server = Start-Process python '-m', 'http.server', '8765', '--bind', '127.0.0.1', '--directory', 'offer' -PassThru -RedirectStandardError server.log
for ($i = 0; $i -lt 60; $i++) {
  try { Invoke-WebRequest http://127.0.0.1:8765/latest.json -UseBasicParsing | Out-Null; break } catch { Start-Sleep 1 }
}
$exe = "$env:LOCALAPPDATA\To by do\to-by-do.exe"
(Get-Item $exe).LastWriteTime = '2001-01-01'
$app = Start-Process $exe -PassThru
Start-Sleep 15
Shot 'update-ready'
[System.Windows.Forms.SendKeys]::SendWait('^n')
Start-Sleep 1
[System.Windows.Forms.SendKeys]::SendWait('Typed before updating')
Start-Sleep 1
$app.Refresh()
$box = New-Object Box
[Desk]::GetWindowRect($app.MainWindowHandle, [ref]$box) | Out-Null
[Desk]::SetCursorPos($box.Left + 118, $box.Bottom - 44) | Out-Null
Start-Sleep 1
[Desk]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
[Desk]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)

Check ($app.WaitForExit(60000)) 'The app did not close to update'
$new = $null
for ($i = 0; $i -lt 60 -and -not $new; $i++) { Start-Sleep 1; $new = Get-Process to-by-do -ErrorAction SilentlyContinue }
Check $new 'The app did not restart'
Start-Sleep 10
Shot 'updated'
Check ((Get-Item $exe).LastWriteTime.Year -gt 2001) 'The app was not replaced'
Check (Select-String -Quiet 'Typed before updating' data\matrices.json) 'Updating lost what was being typed'
Stop-Process $new
Stop-Process $server
