$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$venvPython = Join-Path $root "backend\.venv\Scripts\python.exe"
$scriptPath = Join-Path $PSScriptRoot "dev.py"

if (Test-Path -LiteralPath $venvPython) {
    & $venvPython -X utf8 $scriptPath @args
}
else {
    & python -X utf8 $scriptPath @args
}

exit $LASTEXITCODE
