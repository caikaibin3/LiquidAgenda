$ErrorActionPreference='Stop'
$archive = Join-Path $PSScriptRoot '..\build\ocr-models.zip'
$expected='971D7D5F223A7A808662229DF1EF69893809D8457D834E6373D3854BC1782CBF'
if (!(Test-Path -LiteralPath $archive)) {
    Invoke-WebRequest -Uri 'https://files.pythonhosted.org/packages/ba/12/1e5497183bdbe782dbb91bad1d0d2297dba4d2831b2652657f7517bfc6df/rapidocr_onnxruntime-1.4.4-py3-none-any.whl' -OutFile $archive
}
if ((Get-FileHash -LiteralPath $archive).Hash -ne $expected) { throw 'RapidOCR model package hash mismatch' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[System.IO.Compression.ZipFile]::OpenRead($archive)
$dir=Join-Path $PSScriptRoot '..\dist\models'
New-Item -Path $dir -ItemType Directory -Force | Out-Null
try {
    foreach($key in 'det','rec'){
        $entry=$zip.GetEntry("rapidocr_onnxruntime/models/ch_PP-OCRv4_${key}_infer.onnx")
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $dir "$key.onnx"),$true)
    }
}finally{$zip.Dispose()}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Apache-2.0.txt'),(Join-Path $PSScriptRoot 'models-notice.txt') -Destination $dir
