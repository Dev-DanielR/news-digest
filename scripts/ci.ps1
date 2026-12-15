# Local CI: same checks as .github/workflows/ci.yml
$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

Set-Location (Split-Path $PSScriptRoot -Parent)

Write-Host "==> pnpm install" -ForegroundColor Cyan
pnpm install --frozen-lockfile
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "==> typecheck" -ForegroundColor Cyan
pnpm typecheck
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "==> build" -ForegroundColor Cyan
pnpm build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "==> test" -ForegroundColor Cyan
pnpm test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "CI OK" -ForegroundColor Green
