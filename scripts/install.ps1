param([switch]$ImportNative, [switch]$LoadSamples)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if ($ImportNative) {
        $settings = docker compose config --format json | ConvertFrom-Json
        $mount = $settings.services.console.volumes | Where-Object target -eq '/app/data'
        if ($mount.type -ne 'bind') { throw 'ImportNative requires a dedicated SOC_DATA_DIR bind mount in .env.' }
        $null = New-Item -ItemType Directory -Force -Path $mount.source
        $target = Join-Path $mount.source 'soc.sqlite'
        if (Test-Path -LiteralPath $target) { throw 'Database exists. Omit -ImportNative.' }
        node scripts/snapshot-native.mjs $target
        if ($LASTEXITCODE -ne 0) { throw 'Database snapshot failed.' }
    }
    docker compose up -d --build
    if ($LASTEXITCODE -ne 0) { throw 'Compose failed. Check Docker Desktop and docker compose logs.' }
    if ($LoadSamples) {
        docker compose exec -T console node backend/src/load-samples.js
        if ($LASTEXITCODE -ne 0) { throw 'Sample import failed.' }
    }
    docker compose port console 4173
} finally { Pop-Location }
