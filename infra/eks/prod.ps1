# Management commands run under a named AWS CLI profile. This script does
# not store credentials, deploy a branch or change the user's shell profile.
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position=0)]
    [ValidateSet('status','prepare','setup-db','start','stop','check','rehearse','cleanup')]
    [string]$Action,
    [string]$Profile = 'project-c',
    [string]$Account = $env:AWS_ACCOUNT_ID,
    [string]$Settings = "$PSScriptRoot/production/settings.local.json",
    [string]$TrialId,
    [string]$Revision,
    [switch]$KeepDbRunning
)
$ErrorActionPreference = 'Stop'
$toolFile = Join-Path $PSScriptRoot 'production/operator.local.json'
$cli = 'python'
$previous = @{}
foreach ($key in 'PATH','PYTHONPATH','PYTHONUTF8','PYTHONDONTWRITEBYTECODE','TF_PLUGIN_CACHE_DIR','CHECKPOINT_DISABLE') {
    $previous[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
}
try {
    if (Test-Path -LiteralPath $toolFile) {
        $options = Get-Content -LiteralPath $toolFile -Raw | ConvertFrom-Json
        if (-not $Account) { $Account = $options.account }
        if ($options.python) { $cli = $options.python }
        if ($options.tools) {
            $env:PATH = "$($options.tools);$env:PATH"
            $pluginDir = Join-Path $options.tools 'ssm/bin'
            if (Test-Path -LiteralPath (Join-Path $pluginDir 'session-manager-plugin.exe')) {
                $env:PATH = "$pluginDir;$env:PATH"
            }
            $env:PYTHONPATH = "$($options.tools)/aws-lib;$($options.tools)/lib"
            $env:TF_PLUGIN_CACHE_DIR = "$($options.tools)/tf-cache"
        }
    }
    if ($Account -notmatch '^\d{12}$') { throw 'Use -Account with your expected 12-digit AWS account ID.' }
    $env:PYTHONUTF8 = '1'
    $env:PYTHONDONTWRITEBYTECODE = '1'
    $env:CHECKPOINT_DISABLE = '1'
    $items = @('-B', "$PSScriptRoot/ops/prod.py", $Action, '--profile', $Profile, '--account', $Account)
    if ($Action -in @('start','setup-db')) { $items += @('--settings', $Settings) }
    if ($Revision) { $items += @('--revision', $Revision) }
    if ($TrialId) { $items += @('--trial-id', $TrialId) }
    if ($KeepDbRunning) { $items += '--keep-db-running' }
    & $cli @items
    if ($LASTEXITCODE -ne 0) { throw "Sphinx $Action failed. Check status before retrying." }
}
finally {
    foreach ($key in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($key, $previous[$key], 'Process')
    }
}
