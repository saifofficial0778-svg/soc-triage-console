$ErrorActionPreference = 'Stop'
$name = Read-Host 'New Sentra analyst username'
if ([string]::IsNullOrWhiteSpace($name)) { return }
$secret = Read-Host 'Passphrase (15 to 256 characters)' -AsSecureString
$oldUser = $env:SOC_USERNAME
$oldPassword = $env:SOC_PASSWORD
try {
    $env:SOC_USERNAME = $name.Trim()
    $env:SOC_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    node "$PSScriptRoot\..\backend\src\add-analyst.js"
    if ($LASTEXITCODE -ne 0) { throw 'Account creation failed.' }
} finally {
    $env:SOC_PASSWORD = $oldPassword
    $env:SOC_USERNAME = $oldUser
    $secret.Dispose()
}
