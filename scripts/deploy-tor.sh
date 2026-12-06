#!/bin/bash
# Deploy and configure Tor hidden service for Cards Directory
# Usage: ./scripts/deploy-tor.sh [action]
# Actions: start, stop, status, get-address, restart, logs

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
COMPOSE_FILE="$PROJECT_DIR/docker-compose.tor.yml"
TOR_CONFIG_DIR="$PROJECT_DIR/tor-config"
# Isolated from the main .env on purpose: docker compose's own .env auto-load/parser
# can choke on unrelated values already in a large project .env (seen in testing: one
# malformed legacy line silently stopped interpolation partway through the file,
# so CARDS_ONION_PROXY_SECRET further down was never picked up). A dedicated file
# with only these two keys sidesteps that entirely.
TOR_ENV_FILE="$PROJECT_DIR/.env.tor"
ENV_FILE="$PROJECT_DIR/.env"

# Ensure config directory exists and the Tor env file exists
mkdir -p "$TOR_CONFIG_DIR"
touch "$TOR_ENV_FILE"

dc() { docker-compose --env-file "$TOR_ENV_FILE" -f "$COMPOSE_FILE" "$@"; }

action="${1:-status}"

case "$action" in
  start)
    if ! grep -q "^CARDS_ONION_PROXY_SECRET=" "$TOR_ENV_FILE" 2>/dev/null; then
      echo "Generating CARDS_ONION_PROXY_SECRET (nginx<->app trust secret)..."
      SECRET=$(openssl rand -hex 32)
      printf 'CARDS_ONION_PROXY_SECRET=%s\n' "$SECRET" >> "$TOR_ENV_FILE"
    fi
    if ! grep -q "^CARDS_ONION_HOST=" "$TOR_ENV_FILE" 2>/dev/null; then
      printf 'CARDS_ONION_HOST=\n' >> "$TOR_ENV_FILE"
    fi
    echo "Starting Tor hidden service infrastructure..."
    dc up -d
    echo "Services started. Waiting for Tor to generate hostname..."
    sleep 10
    ;;

  stop)
    echo "Stopping Tor infrastructure..."
    dc down
    echo "Services stopped."
    ;;

  restart)
    echo "Restarting services..."
    dc restart
    echo "Services restarted."
    ;;

  status)
    echo "Service status:"
    dc ps
    ;;

  logs)
    echo "Streaming logs (Ctrl+C to exit)..."
    dc logs -f
    ;;

  get-address)
    echo "Retrieving Tor hidden service address..."

    # Try to get from hostname file
    HOSTNAME_FILE="$TOR_CONFIG_DIR/hostname"
    if [ -f "$HOSTNAME_FILE" ]; then
      ONION_ADDRESS=$(cat "$HOSTNAME_FILE" | tr -d '\n' | xargs)
      echo "Current .onion address: $ONION_ADDRESS"

      # Update the dedicated Tor env file (what docker-compose actually reads)
      CURRENT=$(grep "^CARDS_ONION_HOST=" "$TOR_ENV_FILE" 2>/dev/null | cut -d'=' -f2-)
      if [ "$CURRENT" != "$ONION_ADDRESS" ]; then
        echo "Updating .env.tor with new address..."
        if grep -q "^CARDS_ONION_HOST=" "$TOR_ENV_FILE" 2>/dev/null; then
          if [[ "$OSTYPE" == "darwin"* ]]; then
            sed -i '' "s|^CARDS_ONION_HOST=.*|CARDS_ONION_HOST=$ONION_ADDRESS|" "$TOR_ENV_FILE"
          else
            sed -i "s|^CARDS_ONION_HOST=.*|CARDS_ONION_HOST=$ONION_ADDRESS|" "$TOR_ENV_FILE"
          fi
        else
          printf 'CARDS_ONION_HOST=%s\n' "$ONION_ADDRESS" >> "$TOR_ENV_FILE"
        fi
        echo ".env.tor updated. Recreating app + reverse-proxy to pick it up..."
        dc up -d --force-recreate app reverse-proxy tor
      fi

      # Best-effort: also mirror into the main .env for non-Docker (npm start) use,
      # where dotenv reads it directly and docker-compose's parser isn't involved.
      if [ -f "$ENV_FILE" ]; then
        if grep -q "^CARDS_ONION_HOST=" "$ENV_FILE" 2>/dev/null; then
          if [[ "$OSTYPE" == "darwin"* ]]; then
            sed -i '' "s|^CARDS_ONION_HOST=.*|CARDS_ONION_HOST=$ONION_ADDRESS|" "$ENV_FILE" 2>/dev/null || true
          else
            sed -i "s|^CARDS_ONION_HOST=.*|CARDS_ONION_HOST=$ONION_ADDRESS|" "$ENV_FILE" 2>/dev/null || true
          fi
        else
          printf 'CARDS_ONION_HOST=%s\n' "$ONION_ADDRESS" >> "$ENV_FILE" 2>/dev/null || true
        fi
      fi

      echo ""
      echo "========================================"
      echo "✓ Tor Hidden Service Active"
      echo "========================================"
      echo "Address: http://$ONION_ADDRESS"
      echo "========================================"
      echo ""
      echo "Access the Cards Directory via Tor Browser:"
      echo "1. Open Tor Browser"
      echo "2. Navigate to: http://$ONION_ADDRESS"
      echo ""
    else
      echo "Hostname file not found at $HOSTNAME_FILE"
      echo "Checking if services are running..."
      dc ps
      echo ""
      echo "If services are running, wait a moment and try again."
      echo "Tor typically generates the hostname within 30 seconds."
      exit 1
    fi
    ;;

  *)
    echo "Unknown action: $action"
    echo ""
    echo "Usage: $0 [action]"
    echo ""
    echo "Actions:"
    echo "  start       - Start the Tor infrastructure"
    echo "  stop        - Stop all services"
    echo "  restart     - Restart all services"
    echo "  status      - Show service status"
    echo "  logs        - Stream service logs"
    echo "  get-address - Retrieve and display the .onion address"
    echo ""
    exit 1
    ;;
esac
