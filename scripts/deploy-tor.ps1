# PowerShell script to deploy and manage Tor hidden service
# Usage: .\deploy-tor.ps1 -Action <action>
# Actions: Start, Stop, Status, GetAddress, Restart, Logs

param(
    [string]$Action = "Status",
    [string]$ProjectDir = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
)

$ComposeFile = Join-Path $ProjectDir "docker-compose.tor.yml"
$TorConfigDir = Join-Path $ProjectDir "tor-config"
# Isolated from the main .env on purpose: docker-compose's own .env auto-load/parser
# can choke on unrelated values already in a large project .env (seen in testing: one
# malformed legacy line silently stopped interpolation partway through the file, so
# CARDS_ONION_PROXY_SECRET further down was never picked up). A dedicated file with
# only these two keys sidesteps that entirely.
$TorEnvFile = Join-Path $ProjectDir ".env.tor"
$EnvFile = Join-Path $ProjectDir ".env"

if (-not (Test-Path $ComposeFile)) {
    Write-Error "docker-compose.tor.yml not found at $ComposeFile"
    exit 1
}

New-Item -ItemType Directory -Force -Path $TorConfigDir | Out-Null
if (-not (Test-Path $TorEnvFile)) { New-Item -ItemType File -Path $TorEnvFile | Out-Null }

function Invoke-Dc { docker-compose --env-file $TorEnvFile -f $ComposeFile @args }

switch ($Action.ToLower()) {
    "start" {
        $envContent = Get-Content $TorEnvFile -Raw -ErrorAction SilentlyContinue
        if ($envContent -notmatch "(?m)^CARDS_ONION_PROXY_SECRET=") {
            Write-Host "Generating CARDS_ONION_PROXY_SECRET (nginx<->app trust secret)..." -ForegroundColor Yellow
            $bytes = New-Object byte[] 32
            [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
            $secret = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
            Add-Content -Path $TorEnvFile -Value "CARDS_ONION_PROXY_SECRET=$secret"
        }
        if ($envContent -notmatch "(?m)^CARDS_ONION_HOST=") {
            Add-Content -Path $TorEnvFile -Value "CARDS_ONION_HOST="
        }
        Write-Host "Starting Tor hidden service infrastructure..." -ForegroundColor Green
        Invoke-Dc up -d
        Write-Host "Services started. Waiting for Tor to generate hostname..." -ForegroundColor Yellow
        Start-Sleep -Seconds 10
    }

    "stop" {
        Write-Host "Stopping Tor infrastructure..." -ForegroundColor Green
        Invoke-Dc down
        Write-Host "Services stopped." -ForegroundColor Green
    }

    "restart" {
        Write-Host "Restarting services..." -ForegroundColor Green
        Invoke-Dc restart
        Write-Host "Services restarted." -ForegroundColor Green
    }

    "status" {
        Write-Host "Service status:" -ForegroundColor Cyan
        Invoke-Dc ps
    }

    "logs" {
        Write-Host "Streaming logs (Ctrl+C to exit)..." -ForegroundColor Yellow
        Invoke-Dc logs -f
    }

    "getaddress" {
        Write-Host "Retrieving Tor hidden service address..." -ForegroundColor Cyan

        $HostnameFile = Join-Path $TorConfigDir "hostname"
        if (Test-Path $HostnameFile) {
            $OnionAddress = (Get-Content $HostnameFile -Raw).Trim()
            Write-Host "Current .onion address: $OnionAddress" -ForegroundColor Green

            $TorEnvContent = Get-Content $TorEnvFile -Raw -ErrorAction SilentlyContinue
            $CurrentInTorEnv = [regex]::Match($TorEnvContent, "(?m)^CARDS_ONION_HOST=(.*)$").Groups[1].Value
            if ($CurrentInTorEnv -ne $OnionAddress) {
                Write-Host "Updating .env.tor with new address..." -ForegroundColor Yellow
                if ($TorEnvContent -match "(?m)^CARDS_ONION_HOST=") {
                    $NewTorEnv = $TorEnvContent -replace "(?m)^CARDS_ONION_HOST=.*$", "CARDS_ONION_HOST=$OnionAddress"
                    Set-Content $TorEnvFile -Value $NewTorEnv -Encoding UTF8
                } else {
                    Add-Content -Path $TorEnvFile -Value "CARDS_ONION_HOST=$OnionAddress"
                }
                Write-Host ".env.tor updated. Recreating app + reverse-proxy to pick it up..." -ForegroundColor Yellow
                Invoke-Dc up -d --force-recreate app reverse-proxy tor
            }

            # Best-effort: also mirror into the main .env for non-Docker (npm start) use,
            # where dotenv reads it directly and docker-compose's parser isn't involved.
            if (Test-Path $EnvFile) {
                try {
                    $EnvContent = Get-Content $EnvFile -Raw
                    if ($EnvContent -match "(?m)^CARDS_ONION_HOST=") {
                        $NewContent = $EnvContent -replace "(?m)^CARDS_ONION_HOST=.*$", "CARDS_ONION_HOST=$OnionAddress"
                        Set-Content $EnvFile -Value $NewContent -Encoding UTF8
                    } else {
                        Add-Content -Path $EnvFile -Value "CARDS_ONION_HOST=$OnionAddress"
                    }
                } catch { }
            }

            Write-Host ""
            Write-Host "========================================" -ForegroundColor Cyan
            Write-Host "✓ Tor Hidden Service Active" -ForegroundColor Green
            Write-Host "========================================" -ForegroundColor Cyan
            Write-Host "Address: http://$OnionAddress" -ForegroundColor Yellow
            Write-Host "========================================" -ForegroundColor Cyan
            Write-Host ""
            Write-Host "Access the Cards Directory via Tor Browser:" -ForegroundColor Green
            Write-Host "1. Open Tor Browser"
            Write-Host "2. Navigate to: http://$OnionAddress"
            Write-Host ""
        } else {
            Write-Error "Hostname file not found at $HostnameFile"
            Write-Host "Checking if services are running..."
            Invoke-Dc ps
            Write-Host ""
            Write-Host "If services are running, wait a moment and try again." -ForegroundColor Yellow
            exit 1
        }
    }

    default {
        Write-Host "Unknown action: $Action" -ForegroundColor Red
        Write-Host ""
        Write-Host "Usage: $($MyInvocation.MyCommand.Name) -Action <action>"
        Write-Host ""
        Write-Host "Actions:" -ForegroundColor Cyan
        Write-Host "  Start       - Start the Tor infrastructure"
        Write-Host "  Stop        - Stop all services"
        Write-Host "  Restart     - Restart all services"
        Write-Host "  Status      - Show service status"
        Write-Host "  Logs        - Stream service logs"
        Write-Host "  GetAddress  - Retrieve and display the .onion address"
        exit 1
    }
}
