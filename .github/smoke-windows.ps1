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
function Saved($title) { Select-String -Quiet $title data\matrices.json }
function Check($ok, $problem) {
  if (-not $ok) { Shot 'failed'; throw $problem }
}

Start-Process .\To-by-do-windows.exe '/S' -Wait
$exe = "$env:LOCALAPPDATA\To by do\to-by-do.exe"
$app = Start-Process $exe -PassThru
Start-Sleep 15
Shot 'open'

foreach ($title in 'Typed in the smoke test', 'Undone in the smoke test') {
  Keys '^n'
  Keys ($title + '{ENTER}{ESC}')
  Check (Saved $title) 'Ctrl+N and typing did not save an item'
}
Keys '^z'
Check ((Saved 'Typed in the smoke test') -and -not (Saved 'Undone in the smoke test')) 'Ctrl+Z did not undo exactly one step'

Keys '^n'
Keys 'Notes in the smoke test{ENTER}'
Keys '+{TAB}'
Keys '{ENTER}'
Keys '{ENTER}'
Keys '- one{ENTER}'
Keys '{TAB}'
Keys 'two'
$picture = New-Object System.Drawing.Bitmap 300, 120
[System.Drawing.Graphics]::FromImage($picture).Clear([System.Drawing.Color]::SkyBlue)
[System.Windows.Forms.Clipboard]::SetImage($picture)
Keys '^v'
Shot 'notes'
Check (Select-String -Quiet -- '- one\\n  - two\\n!\[\]\(\d+-0\.png\)' data\matrices.json) 'The list or the picture was not saved'
Check (Test-Path data\images\*.png) 'The picture is not on disk'
Keys '{ESC}'

Keys '^k'
Shot 'clean-up'
Keys '{ESC}'

$second = Start-Process $exe -PassThru
Check ($second.WaitForExit(20000)) 'Opening the app twice left two copies running'
Keys '^n'
Keys 'Still being typed'
$app.CloseMainWindow() | Out-Null
Check ($app.WaitForExit(20000)) 'Closing the window did not quit the app'
Check (Saved 'Typed in the smoke test') 'The item was lost on closing'
Check (Saved 'Still being typed') 'Closing the window lost what was being typed'
