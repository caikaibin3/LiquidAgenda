# Check the WebView alpha channel, including the modal's separate top layer.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
foreach ($name in 'empty','small','settings','folded','island-expanded','week','countdowns','scan') {
    $image=[Drawing.Bitmap]::new((Join-Path $PSScriptRoot "..\build\$name.png"))
    try {
        $width=$image.Width
        $height=$image.Height
        if ($image.GetPixel([int]($width/2),0).A -lt 30) { throw "$name - missing glass rim" }
        foreach($i in 0,1) {
            foreach($j in 0,1) {
                $x=$i*($width-1)
                $y=$j*($height-1)
                if ($image.GetPixel($x,$y).A -gt 2) { throw "$name - unexpected corner tint at ($x,$y)" }
            }
        }
    } finally { $image.Dispose() }
}
Write-Output 'Window: clear corners and visible rim on normal, resized, dialog and folded frames'
