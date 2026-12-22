param([string]$Python = 'python')

$ErrorActionPreference = 'Stop'
$venv = Join-Path $PSScriptRoot '.venv-live-stems'
$interpreter = Join-Path $venv 'Scripts/python.exe'
if (!(Test-Path -LiteralPath $interpreter)) {
    & $Python -m venv $venv
    if ($LASTEXITCODE -ne 0) { throw 'Install 64-bit Python 3.11, then run setup again.' }
}

# Pin the worker API to the revision used by Afterglow.
& $interpreter -m pip install 'numpy>=2' 'bandfoss @ git+https://github.com/vforvilela/bandfoss.git@6adb54804bf9564e7e51a98e609ad7a91ec93e71'
if ($LASTEXITCODE -ne 0) { throw 'The live separation dependencies could not be installed.' }

$models = Join-Path $venv 'models/hub/checkpoints'
$worker = Join-Path $PSScriptRoot 'live-stem-worker.py'
$manifest = (& $interpreter -B $worker models | ConvertFrom-Json).models
foreach ($model in $manifest) {
    $checkpoint = Join-Path $models $model.file
    if ((Test-Path -LiteralPath $checkpoint) -and
        (Get-FileHash -LiteralPath $checkpoint -Algorithm SHA256).Hash -eq $model.sha256) { continue }
    New-Item -ItemType Directory -Path $models -Force | Out-Null
    $partial = "$checkpoint.download"
    & curl.exe --fail --location --silent --show-error "https://huggingface.co/iBoostAI/Demucs-v4/resolve/main/$($model.file)" --output $partial
    if ($LASTEXITCODE -ne 0) { throw "Could not download $($model.file)." }
    if ((Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ne $model.sha256) { throw 'The model checksum did not match.' }
    Move-Item -Force -LiteralPath $partial -Destination $checkpoint
}
& $interpreter -B $worker devices
