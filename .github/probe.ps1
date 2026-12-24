Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class U {
 [StructLayout(LayoutKind.Sequential)] public struct GTI { public int cb; public int flags; public IntPtr active, focus, capture, menu, move, caret; public int l,t,r,b; }
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool GetGUIThreadInfo(uint t, ref GTI g);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(int f,int x,int y,int d,int e);
 [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, int e);
 public static string C(IntPtr h){ var s=new StringBuilder(200); GetClassName(h,s,200); var t=new StringBuilder(200); GetWindowText(h,t,200); return s+" ["+t+"]"; }
 public static string State(){ var g=new GTI(); g.cb=Marshal.SizeOf(g); GetGUIThreadInfo(0, ref g); return "fg="+C(GetForegroundWindow())+" focus="+C(g.focus); }
 public static void Click(int x,int y){ SetCursorPos(x,y); System.Threading.Thread.Sleep(100); mouse_event(2,0,0,0,0); System.Threading.Thread.Sleep(60); mouse_event(4,0,0,0,0); System.Threading.Thread.Sleep(700);}
 public static void Combo(byte m, byte k){ keybd_event(m,0,0,0); keybd_event(k,0,0,0); System.Threading.Thread.Sleep(50); keybd_event(k,0,2,0); keybd_event(m,0,2,0); System.Threading.Thread.Sleep(900);}
}
'@
$env:TO_BY_DO_DATA_DIR = "$PWD\data"
New-Item -ItemType Directory -Force shots | Out-Null
$script:n = 0
$script:my = 81
function Shot($name) {
  $script:n++
  $a = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i = New-Object System.Drawing.Bitmap $a.Width, $a.Height
  [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($a.Location, [System.Drawing.Point]::Empty, $a.Size)
  $i.Save("$PWD\shots\$($script:n)-$name.png")
  $d = Get-Content -Raw data\matrices.json | ConvertFrom-Json
  "$($script:n) $name | $([U]::State()) | n=$($d.current.items.Count) arch=$($d.archive.Count) q0=$(($d.current.items | ? q -eq 0 | % title) -join ' / ')"
}
Start-Process .\To-by-do-windows.exe '/S' -Wait
$exe = "$env:LOCALAPPDATA\To by do\to-by-do.exe"
$app = Start-Process $exe -PassThru
Start-Sleep 12
Shot start
[U]::Combo(0x11, 0x4E); Shot ctrlN
[System.Windows.Forms.SendKeys]::SendWait('direct{ENTER}'); Start-Sleep 1; Shot typed
[U]::Click(140, 500); Shot clicked
[U]::Combo(0x11, 0x4E); Shot ctrlN-after-click
[System.Windows.Forms.SendKeys]::SendWait('afterclick{ENTER}{ESC}'); Start-Sleep 1; Shot typed2
[U]::Click(24, $script:my); Shot filemenu
[System.Windows.Forms.SendKeys]::SendWait('{DOWN}{ENTER}'); Start-Sleep 1; Shot menu-new
[System.Windows.Forms.SendKeys]::SendWait('viamenu{ENTER}{ESC}'); Start-Sleep 1; Shot typed3
[System.Windows.Forms.SendKeys]::SendWait('^z'); Start-Sleep 1; Shot ctrlZ
[U]::Click(430, $($script:my + 116)); Shot opened
foreach ($k in '^a', 'New title', '^a', '^c', '{ENTER}', '^v') { [System.Windows.Forms.SendKeys]::SendWait($k); Start-Sleep -Milliseconds 300 }; [U]::Combo(0x11, 0x0D); Start-Sleep 1; Shot edited
[System.Windows.Forms.SendKeys]::SendWait('{DEL}'); Start-Sleep 1; Shot deleted
[System.Windows.Forms.SendKeys]::SendWait('^z'); Start-Sleep 1; Shot restored
[System.Windows.Forms.SendKeys]::SendWait('^y'); Start-Sleep 1; Shot redone
[System.Windows.Forms.SendKeys]::SendWait('^k'); Start-Sleep 1; Shot cleanup
[System.Windows.Forms.SendKeys]::SendWait('{LEFT}{RIGHT}{ESC}'); Start-Sleep 1; Shot cleaned
[System.Windows.Forms.SendKeys]::SendWait('^+a'); Start-Sleep 2; Shot archived
[System.Windows.Forms.SendKeys]::SendWait('^z'); Start-Sleep 2; Shot unarchived
[System.Windows.Forms.SendKeys]::SendWait('{F5}^r'); Start-Sleep 3; Shot reload-keys
[U]::Click(94, $script:my); [System.Windows.Forms.SendKeys]::SendWait('{DOWN}{ENTER}'); Start-Sleep 1; Shot about
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1
Set-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize AppsUseLightTheme 0
Start-Sleep 2; Shot dark-live
[System.Windows.Forms.SendKeys]::SendWait('^w'); Start-Sleep 3
"ctrlW quit: $($app.HasExited)"
$app = Start-Process $exe -PassThru; Start-Sleep 8; Shot dark-start
[U]::Click(24, $script:my); Shot dark-menu; [System.Windows.Forms.SendKeys]::SendWait('{ESC}{ESC}')
$p2 = Start-Process $exe -PassThru; "second exited: $($p2.WaitForExit(15000))"
[System.Windows.Forms.SendKeys]::SendWait('^q'); Start-Sleep 3; "ctrlQ quit: $($app.HasExited)"
$app = Start-Process $exe -PassThru; Start-Sleep 6; $app.CloseMainWindow(); Start-Sleep 3; "X quit: $($app.HasExited)"; Shot end
exit 0
