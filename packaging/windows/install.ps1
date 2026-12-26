# MAAYA Windows Installer (Primary Target)
# Usage: pwsh -ExecutionPolicy Bypass -File packaging/windows/install.ps1
param(
  [string]$InstallDir = "$env:LOCALAPPDATA\MAAYA",
  [switch]$VerifyOnly
)

$ErrorActionPreference = 'Stop'
Write-Host "MAAYA Windows Installer — Target: $InstallDir" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 22+ is required. Install from https://nodejs.org/ and re-run."
}

$nodeVer = node -v
Write-Host "Detected Node.js $nodeVer"

if (Test-Path "SHA256SUMS") {
  Write-Host "Verifying SHA256SUMS..."
  $lines = Get-Content "SHA256SUMS" | Where-Object { $_.Trim() -ne "" }
  foreach ($line in $lines) {
    $parts = $line -split '\s+', 2
    if ($parts.Count -eq 2 -and (Test-Path $parts[1])) {
      $actual = (Get-FileHash $parts[1] -Algorithm SHA256).Hash.ToLower()
      if ($actual -ne $parts[0].ToLower()) {
        Write-Error "SHA-256 mismatch for $($parts[1])! Aborting install."
      }
    }
  }
  Write-Host "SHA-256 verification passed." -ForegroundColor Green
}

if ($VerifyOnly) { exit 0 }

npm ci --ignore-scripts
npm run build
Write-Host "Running keyless onboarding dry-run check..."
node apps/cli/dist/index.js setup --model demo
Write-Host "MAAYA is ready. Run 'node apps/cli/dist/index.js run --provider demo --text `"scroll down`"' to try it." -ForegroundColor Green
