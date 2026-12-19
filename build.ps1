param([switch]$Test)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
New-Item -ItemType Directory -Path build,dist,dist/app -Force | Out-Null
if (!(Test-Path -LiteralPath 'build/WebView2.zip')) {
    Invoke-WebRequest -Uri 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' -OutFile 'build/WebView2.zip'
}
if ((Get-FileHash -LiteralPath 'build/WebView2.zip').Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74') { throw 'WebView2 package hash mismatch' }
if (!(Test-Path -LiteralPath 'build/WebView2/lib/net462/Microsoft.Web.WebView2.Core.dll')) {
    Expand-Archive -LiteralPath 'build/WebView2.zip' -DestinationPath 'build/WebView2'
}
Copy-Item -LiteralPath 'build/WebView2/lib/net462/Microsoft.Web.WebView2.Core.dll','build/WebView2/lib/net462/Microsoft.Web.WebView2.WinForms.dll','build/WebView2/runtimes/win-x64/native/WebView2Loader.dll','build/WebView2/LICENSE.txt','build/WebView2/NOTICE.txt' -Destination 'dist'
Copy-Item -Path 'app/*' -Destination 'dist/app'

# Glass orb on the Windows taskbar.
Add-Type -AssemblyName System.Drawing
$bitmap = [Drawing.Bitmap]::new(256,256)
$g = [Drawing.Graphics]::FromImage($bitmap)
$g.SmoothingMode = 'AntiAlias'
$path = [Drawing.Drawing2D.GraphicsPath]::new()
$path.AddArc(0,0,114,114,180,90)
$path.AddArc(142,0,114,114,270,90)
$path.AddArc(142,142,114,114,0,90)
$path.AddArc(0,142,114,114,90,90)
$path.CloseFigure()
$blue = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,256,256),[Drawing.ColorTranslator]::FromHtml('#5677a6'),[Drawing.ColorTranslator]::FromHtml('#151e3c'),62.0)
$yellow = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(25,25,206,206),[Drawing.ColorTranslator]::FromHtml('#56fed8'),[Drawing.ColorTranslator]::FromHtml('#b08aff'),32.0)
$g.FillPath($blue,$path)
$g.FillEllipse($yellow,25,25,206,206)
$pen = [Drawing.Pen]::new([Drawing.Color]::FromArgb(215,255,255,255),9)
$g.TranslateTransform(128,128)
$g.RotateTransform(33)
$g.DrawEllipse($pen,-81,-53,162,106)
$g.RotateTransform(-66)
$g.DrawEllipse($pen,-81,-53,162,106)
$png = [IO.MemoryStream]::new()
$bitmap.Save($png,[Drawing.Imaging.ImageFormat]::Png)
$ico = [IO.BinaryWriter]::new([IO.File]::Create((Join-Path $PSScriptRoot 'build/riyu.ico')))
$ico.Write([byte[]](0,0,1,0,1,0,0,0,0,0,1,0,32,0))
$ico.Write([int]$png.Length)
$ico.Write([int]22)
$ico.Write($png.ToArray())
foreach ($item in $ico,$png,$g,$bitmap,$blue,$yellow,$path,$pen) { $item.Dispose() }
Copy-Item -LiteralPath 'agenda.ps1' -Destination 'dist'& (Join-Path $PSScriptRoot 'native/models.ps1')$compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$metadata = Get-ChildItem -Path "${env:ProgramFiles(x86)}\Windows Kits\10\UnionMetadata\10.*\Windows.winmd" -ErrorAction SilentlyContinue |    Where-Object { [version]$_.Directory.Name -ge [version]'10.0.18362.0' } |    Sort-Object { [version]$_.Directory.Name } -Descending | Select-Object -First 1$references = @()if ($metadata) {    $references = @('/define:COMPOSITION',"/r:$($metadata.FullName)",'/r:System.Runtime.dll','/r:System.Runtime.WindowsRuntime.dll','/r:System.Runtime.InteropServices.WindowsRuntime.dll','/r:System.Numerics.dll','/r:System.Numerics.Vectors.dll')} else {    Write-Warning 'Windows SDK unavailable. Building with system window corners.'}& $compiler /nologo /codepage:65001 /target:winexe /optimize+ /platform:x64 /out:dist\Agenda.exe /win32icon:build\riyu.ico /win32manifest:native\Riyu.manifest /r:System.Net.Http.dll /r:System.Web.Extensions.dll /r:Microsoft.CSharp.dll /r:dist\Microsoft.Web.WebView2.Core.dll /r:dist\Microsoft.Web.WebView2.WinForms.dll @references native\Riyu.cs native\AgendaChannel.cs native\GlassFrame.cs native\ScreenReader.cs native\LocalOcr.cs native\Island.cs
if ($LASTEXITCODE -ne 0) { throw 'Compile failed' }
if ($Test) {
    node --test tests/core.test.js tests/agenda.test.js tests/planner.test.js
    if ($LASTEXITCODE -ne 0) { throw 'Unit tests failed' }
    $app = Start-Process -FilePath (Join-Path $PSScriptRoot 'dist/Agenda.exe') -ArgumentList '--test' -WindowStyle Hidden -Wait -PassThru
    if ($app.ExitCode -ne 0) {
        if (Test-Path -LiteralPath 'dist/test-error.log') { Get-Content -LiteralPath 'dist/test-error.log' }
        throw "UI tests failed ($($app.ExitCode))"
    }
    Get-Content -LiteralPath 'dist/test-result.txt'    & (Join-Path $PSScriptRoot 'tests/frame.ps1')    & (Join-Path $PSScriptRoot 'tests/channel.ps1')
}


