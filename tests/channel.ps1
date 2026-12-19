$ErrorActionPreference='Stop'
$base=Split-Path -Parent $PSScriptRoot
$exe=Join-Path $base 'dist\Agenda.exe'
$client=Join-Path $base 'dist\agenda.ps1'
$tag=[Guid]::NewGuid().ToString('N')
$store=Join-Path $base "build\test-$tag\tasks.json"
function Invoke-AgendaTest($Request) {
    $reply=& $client -TestName $tag -Json (ConvertTo-Json -Compress -Depth 8 -InputObject $Request)
    $result=ConvertFrom-Json -InputObject $reply
    if(!$result.ok){ throw "Channel error $($result.error)" }
    return $result
}
function Start-AgendaTest {
    $process=Start-Process -FilePath $exe -ArgumentList "--bridge-test=$tag",'--chat' -WindowStyle Hidden -PassThru
    $state=Invoke-AgendaTest @{op='status'}
    if($state.protocol -ne 1){ throw 'Wrong protocol' }
    $process.Refresh()
    if($process.MainWindowHandle -ne 0){throw 'Not hidden'}
    return $process
}
function Stop-AgendaTest($Process) {
    if(!$Process.HasExited){
        $null=Invoke-AgendaTest @{op='endTest'}
        if(!$Process.WaitForExit(5000)){throw 'Test exit timeout'}
    }
}
$instance=Start-AgendaTest
try {
    $add=@{op='add';task=@{title='测试会面';category='工作';raw='记下会面'}}
    $a=Invoke-AgendaTest $add
    if(!$a.saved -or $a.task.needs[0] -ne 'date'){throw 'Missing receipt'}
    $disk=Get-Content $store -Raw -Encoding utf8 | ConvertFrom-Json
    if($disk.tasks[0].id -ne $a.task.id){throw 'Missing data at acknowledgment'}
    $repeat=Invoke-AgendaTest $add
    if(!$repeat.duplicate){throw 'Duplicate check failed'}
    $edit=Invoke-AgendaTest @{op='update';id='last';task=@{date='2032-06-15';time='15:00';lead=15;note="二楼 'A' 室"}}
    if(!$edit.saved -or $edit.task.id -ne $a.task.id){throw 'Follow-up mismatch'}
    Write-Output 'Channel: hidden window, commit, deduplication, follow-up'
}finally{Stop-AgendaTest $instance}
$instance=Start-AgendaTest
try {
    $read=Invoke-AgendaTest @{op='get';id='last'}
    if($read.task.time -ne '15:00' -or $read.task.note -ne "二楼 'A' 室"){throw 'Restart data mismatch'}
    $items=Invoke-AgendaTest @{op='list';from='2032-06-15';to='2032-06-15'}
    if($items.total -ne 1){throw 'List mismatch'}
    $done=Invoke-AgendaTest @{op='complete';id=$read.task.id}
    if(!$done.task.done){throw 'Completion failed'}
    Write-Output 'Channel: full restart, exact query, completion'
}finally{Stop-AgendaTest $instance}
