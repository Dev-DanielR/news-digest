# Seed Central with a contributor, tag, optional story, and note for Vault UI testing.
# Usage (from repo root):
#   .\scripts\seed-local.ps1
# Optional env:
#   PGLITE_DATA_DIR, CENTRAL_BOOTSTRAP_ADMIN_SUB, CENTRAL_URL, TAG_SLUG, NOTE_TITLE

$ErrorActionPreference = "Stop"

$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

if (-not $env:PGLITE_DATA_DIR) {
  $env:PGLITE_DATA_DIR = Join-Path $env:TEMP "nd-central"
}
if (-not $env:CENTRAL_BOOTSTRAP_ADMIN_SUB) {
  $env:CENTRAL_BOOTSTRAP_ADMIN_SUB = "admin-dev"
}
$centralUrl = if ($env:CENTRAL_URL) { $env:CENTRAL_URL } else { "http://127.0.0.1:8788" }
$tag = if ($env:TAG_SLUG) { $env:TAG_SLUG } else { "ai" }
$title = if ($env:NOTE_TITLE) { $env:NOTE_TITLE } else { "Hello from seed" }

Write-Host "PGLITE_DATA_DIR=$($env:PGLITE_DATA_DIR)"
Write-Host "Seeding Central via CLI (ensure Central is using the same PGLITE_DATA_DIR)..."

function Invoke-Central([string[]]$CliArgs) {
  $out = & pnpm --filter @news-digest/central exec tsx src/cli.ts @CliArgs 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) {
    throw "central $($CliArgs -join ' ') failed: $out"
  }
  # Drop pnpm noise; keep JSON object lines
  $jsonLine = ($out -split "`n" | Where-Object { $_.Trim().StartsWith("{") } | Select-Object -Last 1)
  if (-not $jsonLine) { throw "No JSON in central output: $out" }
  return ($jsonLine | ConvertFrom-Json)
}

$contrib = Invoke-Central @("contributors", "create", "--name", "Seed Bot", "--kind", "llm", "--admin")
$contributorId = $contrib.id
if (-not $contributorId) { Write-Error "Missing contributor id" }

$keyObj = Invoke-Central @("contributors", "key", "--id", $contributorId)
$apiKey = $keyObj.api_key
if (-not $apiKey) { Write-Error "Missing api_key" }

try {
  Invoke-Central @("tags", "create", "--slug", $tag, "--label", $tag.ToUpper()) | Out-Null
} catch {
  Write-Host "Tag create skipped (may already exist): $_"
}

$story = Invoke-Central @("stories", "create", "--title", "Seed story", "--summary", "Seeded for local UI test")
$storyId = $story.id

Invoke-Central @(
  "notes", "create",
  "--contributor-id", $contributorId,
  "--title", $title,
  "--tag", $tag,
  "--body-text", "Seeded note body for Vault web UI.",
  "--story-id", $storyId
) | Out-Null

Write-Host ""
Write-Host "Seed complete."
Write-Host "  contributor_id: $contributorId"
Write-Host "  api_key:        $apiKey"
Write-Host "  tag:            $tag"
Write-Host "  story_id:       $storyId"
Write-Host "  central:        $centralUrl"
Write-Host ""
Write-Host "Next:"
Write-Host "  1. Start Central (same PGLITE_DATA_DIR):"
Write-Host "       `$env:PGLITE_DATA_DIR = '$($env:PGLITE_DATA_DIR)'"
Write-Host "       `$env:CENTRAL_BOOTSTRAP_ADMIN_SUB = '$($env:CENTRAL_BOOTSTRAP_ADMIN_SUB)'"
Write-Host "       `$env:PORT = '8788'"
Write-Host "       pnpm --filter @news-digest/central start"
Write-Host "  2. Vault login + serve:"
Write-Host "       pnpm --filter @news-digest/vault exec tsx src/cli.ts login --token $apiKey --central-url $centralUrl"
Write-Host "       pnpm --filter @news-digest/vault exec tsx src/cli.ts serve"
Write-Host "  3. Open http://127.0.0.1:8787/ → Bootstrap first token → create inbox with tag '$tag' → Pull"
