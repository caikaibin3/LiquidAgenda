param([switch]$Open,[switch]$Update)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$base=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'AgendaBoard'
$target=Join-Path $base 'app'
$exe=Join-Path $target 'Agenda.exe'
$shortcuts=@(
    (Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'AI 日程看板.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Startup')) 'AI 日程看板.lnk')
)
$shell=New-Object -ComObject WScript.Shell
foreach($link in $shortcuts) {
    if ((Test-Path -LiteralPath $link) -and $shell.CreateShortcut($link).TargetPath -ne $exe) {
        throw "同名快捷方式指向其他应用，未覆盖 $link"
    }
}
if ((Get-Process -Name Agenda -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe })) { throw '请先从托盘退出正在运行的日程看板。' }
if (!(Test-Path -LiteralPath 'dist/Agenda.exe')) { throw '请先运行 build.ps1' }
$files=@('Agenda.exe','agenda.ps1','WebView2Loader.dll','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','LICENSE.txt','NOTICE.txt','app/index.html','app/core.js','app/agenda.js','app/app.js','app/art.js','app/style.css')
$files+=@('app/planner.js','app/panels.js','app/panels.css','models/rec.onnx','models/det.onnx','models/Apache-2.0.txt','models/models-notice.txt')
$backup=Join-Path $base ('backup\install-'+(Get-Date -Format yyyyMMdd-HHmmssfff))
foreach($item in $files) {
    if(!(Test-Path -LiteralPath (Join-Path 'dist' $item) -PathType Leaf)){throw "缺少构建文件 $item"}
}
if($Update) {
    if(!(Test-Path -LiteralPath $exe)){throw '尚未安装看板'}
    foreach($dataFile in 'tasks.json','tasks.json.bak','window.json'){
        $current=Join-Path $base $dataFile
        if(Test-Path -LiteralPath $current){
            New-Item -ItemType Directory -Force -Path $backup | Out-Null
            $copy=Join-Path $backup $dataFile
            Copy-Item -LiteralPath $current -Destination $copy
            if((Get-FileHash -LiteralPath $current).Hash -ne (Get-FileHash -LiteralPath $copy).Hash){throw "备份校验失败 $dataFile"}
        }
    }
}
foreach($item in $files){
    $dest=Join-Path $target $item
    if(Test-Path -LiteralPath $dest){
        $prior=Join-Path $backup $item
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $prior) | Out-Null
        Copy-Item -LiteralPath $dest -Destination $prior
    }
}
New-Item -ItemType Directory -Force -Path (Join-Path $target 'app') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $target 'models') | Out-Null
foreach($item in $files){
    $src=Join-Path 'dist' $item
    $dest=Join-Path $target $item
    Copy-Item -LiteralPath $src -Destination $dest
    if((Get-FileHash -LiteralPath $src).Hash -ne (Get-FileHash -LiteralPath $dest).Hash){throw "校验失败 $item"}
}
if(!$Update) {
    $setup=Start-Process -FilePath $exe -ArgumentList '--setup' -WindowStyle Hidden -PassThru -Wait
    if($setup.ExitCode -ne 0){throw '快捷方式创建失败'}
}
foreach($link in $shortcuts) {
    if($Update -and !(Test-Path -LiteralPath $link)){continue}
    $entry=$shell.CreateShortcut($link)
    if(!(Test-Path -LiteralPath $link) -or $entry.TargetPath -ne $exe){throw "快捷方式校验失败 $link"}
    Write-Output "$link -> $($entry.TargetPath) $($entry.Arguments)"
}
if($Open) {
    $app=Start-Process -FilePath $exe -PassThru
    Start-Sleep -Seconds 4
    $app.Refresh()
    if($app.HasExited){throw '看板未保持运行'}
    $app | Select-Object Id,Path,MainWindowTitle,Responding
}

