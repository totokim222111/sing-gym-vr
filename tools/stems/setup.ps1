$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$venv = Join-Path $root '.local/stems-venv'
$python = Join-Path $venv 'Scripts/python.exe'

function Invoke-Checked {
    param([string] $Executable, [string[]] $Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Executable exited with code $LASTEXITCODE."
    }
}

if (-not (Test-Path -LiteralPath $python)) {
    Invoke-Checked 'py' @('-3.11-64', '-m', 'venv', $venv)
}

# Keep downloads and build files within this venv, including on shared PCs.
$temp = Join-Path $venv 'tmp'
New-Item -ItemType Directory -Force -Path $temp | Out-Null
$env:TEMP = $temp
$env:TMP = $temp
$env:TMPDIR = $temp
$pip = @('-I', '-m', 'pip', '--isolated', '--disable-pip-version-check', '--no-cache-dir')
Invoke-Checked $python ($pip + @('install', '--index-url', 'https://download.pytorch.org/whl/cu126', 'torch==2.8.0+cu126', 'torchaudio==2.8.0+cu126'))
Invoke-Checked $python ($pip + @('install', '--index-url', 'https://pypi.org/simple', 'demucs==4.0.1'))
Invoke-Checked $python ($pip + @('check'))
