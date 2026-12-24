# Safe Release ZIP builder using git archive (excludes .env, .venv, node_modules, *.db, *.sql, keystores)
param(
    [string]$OutFile = "d:\DUKANOS\DukaanOS-Release-Clean.zip"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    git archive --format=zip --output="$OutFile" HEAD
    if ($LASTEXITCODE -ne 0) {
        throw "git archive failed with exit code $LASTEXITCODE"
    }
    Write-Host "Created clean release archive: $OutFile"
} finally {
    Pop-Location
}
