$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    docker compose down
    if ($LASTEXITCODE -ne 0) { throw 'Could not stop the Sentra stack.' }
} finally { Pop-Location }
