[CmdletBinding()]
param([switch]$SkipNpmInstall)

$ErrorActionPreference = "Stop"
Write-Host "Kelnix Market Intelligence - Windows setup" -ForegroundColor Cyan

function Require-Command([string]$Name, [string]$InstallHint) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "$Name was not found. $InstallHint"
  }
}

Require-Command "git" "Install Git for Windows, then reopen PowerShell."
Require-Command "node" "Install Node.js 20 LTS or newer from https://nodejs.org/."
Require-Command "npm" "npm should be installed with Node.js."

$nodeMajor = [int]((node --version).TrimStart("v").Split(".")[0])
if ($nodeMajor -lt 20) { throw "Node.js 20 or newer is required. Current version: $(node --version)" }

if (-not (Test-Path ".\package.json")) {
  throw "Run this script from the Kelnix repository root (the folder containing package.json)."
}

if (-not (Test-Path ".\.env.local")) {
  if (Test-Path ".\.env.example") {
    Copy-Item ".\.env.example" ".\.env.local"
    Write-Host "Created .env.local from .env.example. Add your private tokens before connecting brokers." -ForegroundColor Yellow
  } else {
    throw ".env.example was not found."
  }
}

if (-not $SkipNpmInstall) {
  Write-Host "Installing Node dependencies..."
  npm install
  if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }
}

Write-Host ""
Write-Host "Setup checks passed." -ForegroundColor Green
Write-Host "Next: edit .env.local, then run .\scripts\start-kelnix.ps1"
