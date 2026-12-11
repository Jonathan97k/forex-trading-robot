[CmdletBinding()]
param([switch]$Production)

$ErrorActionPreference = "Stop"
if (-not (Test-Path ".\package.json")) { throw "Run this script from the Kelnix repository root." }
if (-not (Test-Path ".\.env.local")) { throw ".env.local is missing. Run .\scripts\install-windows.ps1 first." }
if (-not (Test-Path ".\node_modules")) { throw "Dependencies are missing. Run .\scripts\install-windows.ps1 first." }

if ($Production) {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Production build failed." }
  npm run start
} else {
  npm run dev
}
