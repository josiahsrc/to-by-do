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
$script:my = 61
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
function K($k) { [System.Windows.Forms.SendKeys]::SendWait($k); Start-Sleep -Milliseconds 900 }
K '^n'; K 'one{ENTER}{ESC}'; K '^n'; K 'two{ENTER}{ESC}'; Shot two-added
K '^z'; Shot one-ctrlZ
[U]::Click(16, 61); Shot filemenu; K '{ESC}'; K '{ESC}'; Shot menu-closed
K '^z'; Shot ctrlZ-after-escaped-menu
K '^y'; Shot ctrlY
[U]::Click(16, 61); [U]::Click(60, 84); Shot menu-new-item
K 'three{ENTER}{ESC}'; Shot three
K '^z'; Shot ctrlZ-after-used-menu
[U]::Click(48, 61); Shot editmenu; [U]::Click(60, 84); Start-Sleep 1; Shot menu-undo
K '^+a'; Shot archive-after-menu
K '^z'; Shot one-ctrlZ-after-archive
[U]::Click(85, 61); [U]::Click(120, 84); Start-Sleep 1; Shot about; K '{ENTER}'
K '^w'; Start-Sleep 2; "ctrlW after about quit: $($app.HasExited)"
Set-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize AppsUseLightTheme 0
$app = Start-Process $exe -PassThru; Start-Sleep 8; [U]::Click(16, 61); Shot dark-menu; K '{ESC}{ESC}'; K '^k'; Shot dark-cleanup; K '{ESC}'; K '^q'; Start-Sleep 2; "ctrlQ quit: $($app.HasExited)"
Set-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize AppsUseLightTheme 1
exit 0
