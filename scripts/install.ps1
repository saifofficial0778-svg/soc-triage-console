param([switch]$ImportNative, [switch]$LoadSamples)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
function Invoke-SentraDocker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker command failed: $($args[0])" }
}
try {
    $settings = Get-Content -Raw config.json | ConvertFrom-Json
    $storage = if ($env:SOC_DATA_DIR) { $env:SOC_DATA_DIR } else { 'D:\Docker volume\soc-triage-console\data' }
    if (![IO.Path]::IsPathRooted($storage)) { throw 'SOC_DATA_DIR must be an absolute path.' }
    $storage = [IO.Path]::GetFullPath($storage)
    if ($storage.TrimEnd('\') -eq (Join-Path $PWD.Path 'data')) { throw 'Use a separate Docker data folder.' }
    $db = Join-Path $storage 'soc.sqlite'
    if ($ImportNative -and (Test-Path -LiteralPath $db)) { throw 'Docker database exists. Run without -ImportNative.' }
    $null = New-Item -ItemType Directory -Force -Path $storage
    $port = if ($env:SOC_DOCKER_PORT) { [int]$env:SOC_DOCKER_PORT } else { 4175 }
    if ($port -lt 1 -or $port -gt 65535) { throw 'Invalid SOC_DOCKER_PORT.' }
    docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { Invoke-SentraDocker desktop start --timeout 120 }
    Invoke-SentraDocker compose config --quiet
    $base = "http://127.0.0.1:$($settings.ports.ollama)"
    try { $tags = Invoke-RestMethod "$base/api/tags" -TimeoutSec 5 }
    catch {
        $binary = 'D:\Ollama\bin\ollama.exe'
        if (!(Test-Path -LiteralPath $binary)) { $binary = (Get-Command ollama.exe).Source }
        $env:OLLAMA_HOST = $base.Replace('http://','')
        if (!$env:OLLAMA_MODELS -and (Test-Path 'D:\ollama-models')) { $env:OLLAMA_MODELS = 'D:\ollama-models' }
        Start-Process -FilePath $binary -ArgumentList serve -WindowStyle Hidden
        for ($i=0;$i -lt 30;$i++) {
            Start-Sleep 1
            try { $tags = Invoke-RestMethod "$base/api/tags" -TimeoutSec 2; break } catch { }
        }
    }
    if (!$tags) { throw 'Start the existing local Ollama service and retry.' }
    $model = $settings.agent.model
    if ($tags.models.name -notcontains $model) { throw "Local model $model missing. No model was downloaded." }
    $loaded = Invoke-RestMethod "$base/api/ps" -TimeoutSec 5
    if ($loaded.models.name -notcontains $model) {
        $body = @{model=$model;stream=$false;keep_alive=-1;options=@{num_ctx=4096}} | ConvertTo-Json
        $null = Invoke-RestMethod "$base/api/generate" -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 180
    }
    Invoke-SentraDocker compose build console
    if ($ImportNative) {
        # SQLite backup captures committed WAL records without sharing the live file.
        node scripts/snapshot-native.mjs $db
        if ($LASTEXITCODE -ne 0) { throw 'Could not take a native SQLite snapshot.' }
    }
    Invoke-SentraDocker compose up -d --no-build --wait --wait-timeout 120
    $check = "const db=new (require('node:sqlite').DatabaseSync)('data/soc.sqlite',{readOnly:true});console.log(db.prepare('SELECT count(*) AS n FROM users WHERE password_hash LIKE ?').get('scrypt-v1:%').n)"
    $accounts = Invoke-SentraDocker compose exec -T console node -e $check
    if ([int]$accounts -eq 0) {
        $name = Read-Host 'First analyst username'
        $pass = Read-Host 'Passphrase (15 to 256 characters)' -AsSecureString
        $previousUser = $env:SOC_USERNAME
        $previousSecret = $env:SOC_PASSWORD
        try {
            $env:SOC_USERNAME = $name
            $env:SOC_PASSWORD = [System.Net.NetworkCredential]::new('', $pass).Password
            Invoke-SentraDocker compose exec -T -e SOC_USERNAME -e SOC_PASSWORD console node backend/src/add-analyst.js
        } finally {
            $env:SOC_USERNAME = $previousUser
            $env:SOC_PASSWORD = $previousSecret
            $pass.Dispose()
        }
    }
    if ($LoadSamples) { Invoke-SentraDocker compose exec -T console node backend/src/load-samples.js }
    Write-Output "Sentra: http://127.0.0.1:$port"
    Write-Output "SQLite: $db"
} finally { Pop-Location }
