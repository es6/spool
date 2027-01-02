param(
    [ValidateSet('dev', 'build', 'test', 'preview', 'format', 'format:check', 'lint', 'api', 'setup', 'check', 'rust-check')]
    [string]$Task = 'dev'
)

$ErrorActionPreference = 'Stop'

function Get-SpoolCredential([string]$currentValue, [string]$fileName) {
    if ($currentValue) { return $currentValue }
    $file = Join-Path $env:LOCALAPPDATA "Spool\$fileName"
    if (Test-Path -LiteralPath $file) {
        try {
            $secret = Get-Content -LiteralPath $file -Raw | ConvertTo-SecureString
            return [Net.NetworkCredential]::new('', $secret).Password
        } catch {
            Write-Warning "Cannot read $fileName. Starting without that provider."
        }
    }
}

if ($Task -in @('api', 'rust-check')) {
    $cargo = Join-Path $HOME '.cargo/bin/cargo.exe'
    if (-not (Test-Path -LiteralPath $cargo)) { $cargo = 'cargo' }
    Push-Location -LiteralPath (Join-Path $PSScriptRoot 'apps/server')
    $originalToken = $env:SPOOL_TMDB_TOKEN
    $originalKey = $env:SPOOL_MDBLIST_KEY
    try {
        $env:SPOOL_TMDB_TOKEN = $null
        $env:SPOOL_MDBLIST_KEY = $null
        if ($Task -eq 'api') {
            $artifacts = & $cargo build --bin spool-server --locked --message-format=json-render-diagnostics
            if ($LASTEXITCODE -ne 0) { throw 'Could not build the Rust API.' }
            $api = $artifacts | ForEach-Object { ConvertFrom-Json $_ } |
                Where-Object { $_.executable -and $_.target.name -eq 'spool-server' }
            $env:SPOOL_TMDB_TOKEN = Get-SpoolCredential $originalToken 'tmdb.token'
            $env:SPOOL_MDBLIST_KEY = Get-SpoolCredential $originalKey 'mdblist.key'
            & $api.executable
            if ($LASTEXITCODE -ne 0) { throw 'Could not run the Rust API.' }
        } else {
            & $cargo fmt --check
            if ($LASTEXITCODE -ne 0) { throw 'Rust formatting failed.' }
            & $cargo clippy --locked --all-targets -- -D warnings
            if ($LASTEXITCODE -ne 0) { throw 'Clippy failed.' }
            & $cargo test --locked
            if ($LASTEXITCODE -ne 0) { throw 'Rust tests failed.' }
        }
    } finally {
        $env:SPOOL_TMDB_TOKEN = $originalToken
        $env:SPOOL_MDBLIST_KEY = $originalKey
        Pop-Location
    }
    return
}

# This desktop has multiple Node installations. Choose a compatible one for this process.
$candidates = @(Get-Command node.exe -All -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source)
# T3 launched from the Start menu may only inherit the older system Node.
$candidates += Join-Path $HOME '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'
$runtime = $candidates | Where-Object {
    if (Test-Path -LiteralPath $_) {
        $version = [version](& $_ -p 'process.versions.node')
        ($version.Major -eq 22 -and $version.Minor -ge 18) -or $version.Major -ge 24
    }
} | Select-Object -First 1
if (-not $runtime) { throw 'Use Node 24 or newer, or Node 22.18+ on the 22.x line.' }

$originalPath = $env:Path
$originalApiPort = $env:SPOOL_API_PORT
$originalWebPort = $env:SPOOL_WEB_PORT
Push-Location -LiteralPath (Join-Path $PSScriptRoot 'apps/web')
try {
    $env:Path = "$(Split-Path -Parent $runtime);$HOME\.cargo\bin;$originalPath"
    $npm = Join-Path (Split-Path -Parent (Get-Command npm.cmd).Source) 'node_modules/npm/bin/npm-cli.js'
    if ($Task -eq 'setup') {
        if (Test-Path -LiteralPath 'node_modules') {
            Write-Output 'Web dependencies already exist. Skipping fresh-checkout setup.'
            return
        }
        & $runtime $npm ci --include=optional --ignore-scripts --no-fund --no-audit
        if ($LASTEXITCODE -ne 0) { throw 'Web setup failed.' }
        return
    }
    if ($Task -eq 'check' -and $env:OS -eq 'Windows_NT') {
        & $runtime --test ../../.codex/verify-web.test.cjs
        if ($LASTEXITCODE -ne 0) { throw 'Web task hooks failed.' }
    }
    $steps = if ($Task -eq 'check') { 'format:check', 'lint', 'build', 'test:ui' } else { $Task }
    foreach ($step in $steps) {
        if ($step -in @('test:ui', 'test')) {
            # Reserve both ports together. Playwright must fail if another checkout takes either.
            $apiSocket = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
            $webSocket = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
            try {
                $apiSocket.Start()
                $webSocket.Start()
                $env:SPOOL_API_PORT = $apiSocket.LocalEndpoint.Port
                $env:SPOOL_WEB_PORT = $webSocket.LocalEndpoint.Port
            } finally {
                $webSocket.Stop()
                $apiSocket.Stop()
            }
        }
        & $runtime $npm run $step
        if ($LASTEXITCODE -ne 0) { throw "Web task $step failed." }
    }
} finally {
    $env:SPOOL_API_PORT = $originalApiPort
    $env:SPOOL_WEB_PORT = $originalWebPort
    $env:Path = $originalPath
    Pop-Location
}
