$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

$env:TO_BY_DO_DATA_DIR = "$PWD\data"
New-Item -ItemType Directory -Force shots | Out-Null

function Shot($name) {
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $image = New-Object System.Drawing.Bitmap $area.Width, $area.Height
  [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $image.Save("$PWD\shots\windows-$name.png")
}
function Keys($keys) {
  [System.Windows.Forms.SendKeys]::SendWait($keys)
  Start-Sleep 2
}
function Check($ok, $problem) {
  if (-not $ok) { Shot 'failed'; throw $problem }
}

Start-Process .\To-by-do-windows.exe '/S' -Wait
$exe = "$env:LOCALAPPDATA\To by do\to-by-do.exe"
$app = Start-Process $exe -PassThru
Start-Sleep 15
Shot 'open'

Keys '^n'
Keys 'Typed in the smoke test{ENTER}{ESC}'
Check (Select-String -Quiet 'Typed in the smoke test' data\matrices.json) 'Ctrl+N and typing did not save an item'
Keys '^k'
Shot 'clean-up'
Keys '{ESC}'

$second = Start-Process $exe -PassThru
Check ($second.WaitForExit(20000)) 'Opening the app twice left two copies running'
$app.CloseMainWindow() | Out-Null
Check ($app.WaitForExit(20000)) 'Closing the window did not quit the app'
Check (Select-String -Quiet 'Typed in the smoke test' data\matrices.json) 'The item was lost on closing'
