// 固定的本机识别命令，无网络访问。只由 npm run profile:sync 调用。
export const readProfileWindow = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName UIAutomationClient
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WindowView {
[DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr handle, IntPtr hdc, uint flags);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[void][WindowView]::SetProcessDPIAware()
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Foundation,ContentType=WindowsRuntime]
$asyncMethod=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' } | Select-Object -First 1
function Wait-WinTask($op, [Type]$result) {
  $task=$asyncMethod.MakeGenericMethod($result).Invoke($null,@($op))
  $task.GetAwaiter().GetResult()
}
function Read-ProfileText($bitmap){
 $stream=[Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
 $out=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForWrite($stream)
 $bitmap.Save($out,[System.Drawing.Imaging.ImageFormat]::Png)
 $out.Flush()
 $stream.Seek(0)
 $decoder=Wait-WinTask ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
 $buffer=Wait-WinTask ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
 $engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
 $result=Wait-WinTask ($engine.RecognizeAsync($buffer)) ([Windows.Media.Ocr.OcrResult])
 foreach ($line in $result.Lines){
    $word = @($line.Words)[0]
    [pscustomobject]@{ text = $line.Text; x = $word.BoundingRect.X / $bitmap.Width; y = $word.BoundingRect.Y / $bitmap.Height }
   }
 $buffer.Dispose()
 $out.Dispose()
 $stream.Dispose()
}
$root=[System.Windows.Automation.AutomationElement]::RootElement
$condition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'开球网')
$windows=$root.FindAll([System.Windows.Automation.TreeScope]::Children,$condition)
if($windows.Count -ne 1){throw 'window unavailable'}
$window=$windows.Item(0).Current
if((Get-Process -Id $window.ProcessId).ProcessName -ne 'WeChatAppEx'){throw 'wrong app'}
$rect=$window.BoundingRectangle
if($window.IsOffscreen -or $rect.Width -lt 300 -or $rect.Width -gt 2400){throw 'restore window'}
$bitmap=[System.Drawing.Bitmap]::new([int]$rect.Width,[int][Math]::Min($rect.Height,$rect.Width*1.107))
try {
  $g=[System.Drawing.Graphics]::FromImage($bitmap)
  $dc=$g.GetHdc()
  try {
    if(![WindowView]::PrintWindow([IntPtr]$window.NativeWindowHandle,$dc,2)){throw 'window unavailable'}
  } finally { $g.ReleaseHdc($dc); $g.Dispose() }
  @(Read-ProfileText $bitmap) | ConvertTo-Json -Compress
} finally { $bitmap.Dispose() }
`
