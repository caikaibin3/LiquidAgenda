# Single-request client. No file writes, no command evaluation, no network calls.
[CmdletBinding()]
param(
    [Parameter(Position=0)][string]$Json='{"op":"status"}',
    [switch]$StartIfClosed,
    [ValidatePattern('^[a-z0-9]{8,32}$')][string]$TestName
)
$ErrorActionPreference='Stop'
$utf8=[Text.UTF8Encoding]::new($false,$true)
$payload=$utf8.GetBytes($Json)
if ($payload.Length -gt 65536) { throw 'Request exceeds 64 KiB' }
$null=ConvertFrom-Json -InputObject $Json -ErrorAction Stop
$session=[Diagnostics.Process]::GetCurrentProcess().SessionId
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$channel="AgendaBoard.v1.$session.$sid"
if ($TestName) { $channel+=".test.$TestName" }
$pipe=[IO.Pipes.NamedPipeClientStream]::new('.', $channel, [IO.Pipes.PipeDirection]::InOut,
    [IO.Pipes.PipeOptions]::Asynchronous, [Security.Principal.TokenImpersonationLevel]::Identification)
try {
    try { $pipe.Connect(1500) }
    catch [TimeoutException] {
        if ($TestName) { $pipe.Connect(10000) }
        elseif ($StartIfClosed) {
            $exe=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'AgendaBoard\app\Agenda.exe'
            if (!(Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Agenda.exe not installed' }
            if (!(Get-Process -Name Agenda -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe })) {
                Start-Process -FilePath $exe -ArgumentList '--chat' -WindowStyle Hidden
            }
            $pipe.Connect(12000)
        } else { throw 'Agenda unavailable. No request sent. Start the installed app or use -StartIfClosed.' }
    }
    $header=[BitConverter]::GetBytes([int]$payload.Length)
    $pipe.Write($header,0,4)
    $pipe.Write($payload,0,$payload.Length)
    $pipe.Flush()
    $reader=[IO.StreamReader]::new($pipe,$utf8,$false,4096,$true)
    try {
        $read=$reader.ReadLineAsync()
        if (!$read.Wait(12000) -or !$read.Result) { throw 'No receipt. Check the current state before retrying.' }
        $response=$read.Result
        $parsed=ConvertFrom-Json -InputObject $response
        if ($null -eq $parsed.ok) { throw 'Invalid response' }
        Write-Output $response
    } finally { $reader.Dispose() }
} finally { $pipe.Dispose() }
