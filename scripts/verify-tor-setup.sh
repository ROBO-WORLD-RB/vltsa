#!/bin/bash
# Verify Tor hidden service setup is complete and correct
# Usage: ./scripts/verify-tor-setup.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
TOR_CONFIG_DIR="$PROJECT_DIR/tor-config"
ENV_FILE="$PROJECT_DIR/.env"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}╔════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║   Tor Hidden Service Setup Verification       ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════╝${NC}"
echo ""

passed=0
failed=0

check() {
  local name="$1"
  local condition="$2"

  if eval "$condition"; then
    echo -e "${GREEN}✓${NC} $name"
    ((passed++))
  else
    echo -e "${RED}✗${NC} $name"
    ((failed++))
  fi
}

# 1. Configuration Files
echo -e "${YELLOW}Configuration Files:${NC}"
check "tor/torrc exists" "[ -f '$PROJECT_DIR/tor/torrc' ]"
check "tor/Dockerfile exists" "[ -f '$PROJECT_DIR/tor/Dockerfile' ]"
check "tor/nginx.conf exists" "[ -f '$PROJECT_DIR/tor/nginx.conf' ]"
check "docker-compose.tor.yml exists" "[ -f '$PROJECT_DIR/docker-compose.tor.yml' ]"
check ".env.example documents CARDS_ONION_HOST" "grep -q 'CARDS_ONION_HOST' '$PROJECT_DIR/.env.example'"

echo ""

# 2. Deployment Scripts
echo -e "${YELLOW}Deployment Scripts:${NC}"
check "deploy-tor.sh exists" "[ -f '$PROJECT_DIR/scripts/deploy-tor.sh' ]"
check "deploy-tor.sh is executable" "[ -x '$PROJECT_DIR/scripts/deploy-tor.sh' ]"
check "deploy-tor.ps1 exists" "[ -f '$PROJECT_DIR/scripts/deploy-tor.ps1' ]"

echo ""

# 3. Frontend Files
echo -e "${YELLOW}Frontend Files:${NC}"
check "access.html exists" "[ -f '$PROJECT_DIR/public/cards/access.html' ]"
check "access.html contains onion address display" "grep -q 'address-box' '$PROJECT_DIR/public/cards/access.html'"
check "access.html calls /api/cards/tor-config" "grep -q '/api/cards/tor-config' '$PROJECT_DIR/public/cards/access.html'"

echo ""

# 4. Documentation
echo -e "${YELLOW}Documentation:${NC}"
check "TOR_README.md exists" "[ -f '$PROJECT_DIR/TOR_README.md' ]"
check "TOR_DEPLOYMENT.md exists" "[ -f '$PROJECT_DIR/TOR_DEPLOYMENT.md' ]"
check "TOR_TESTING.md exists" "[ -f '$PROJECT_DIR/TOR_TESTING.md' ]"
check "IMPLEMENTATION_SUMMARY.md exists" "[ -f '$PROJECT_DIR/IMPLEMENTATION_SUMMARY.md' ]"
check "QUICK_START_TOR.md exists" "[ -f '$PROJECT_DIR/QUICK_START_TOR.md' ]"

echo ""

# 5. Code Changes
echo -e "${YELLOW}Application Code:${NC}"
check "server.mjs has CARDS_ONION_HOST config" "grep -q 'cardsOnionHost' '$PROJECT_DIR/server.mjs'"
check "server.mjs has isFromOnion function" "grep -q 'isFromOnion' '$PROJECT_DIR/server.mjs'"
check "server.mjs has /api/cards/tor-config" "grep -q '/api/cards/tor-config' '$PROJECT_DIR/server.mjs'"
check "server.mjs has /cards host detection" "grep -q \"app.get('/cards'\" '$PROJECT_DIR/server.mjs'"
check "vercel.json routes /cards to access.html" "grep -q '\"source\": \"/cards\"' '$PROJECT_DIR/vercel.json' && grep -q 'access.html' '$PROJECT_DIR/vercel.json'"

echo ""

# 6. Docker & Runtime
echo -e "${YELLOW}Docker & Runtime:${NC}"
check "Docker installed" "command -v docker &> /dev/null"
check "Docker Compose installed" "command -v docker-compose &> /dev/null"

if command -v docker &> /dev/null && command -v docker-compose &> /dev/null; then
  check "Docker daemon running" "docker ps > /dev/null 2>&1"
fi

echo ""

# 7. .onion Address Configuration
echo -e "${YELLOW}Runtime Configuration:${NC}"
if [ -f "$TOR_CONFIG_DIR/hostname" ]; then
  ADDR=$(cat "$TOR_CONFIG_DIR/hostname" | tr -d '\n' | xargs)
  if [[ $ADDR =~ ^[a-z0-9]{56}\.onion$ ]]; then
    echo -e "${GREEN}✓${NC} Valid .onion address in tor-config/hostname"
    echo -e "  ${BLUE}Address: $ADDR${NC}"
    ((passed++))
  else
    echo -e "${RED}✗${NC} Invalid .onion address format in tor-config/hostname"
    ((failed++))
  fi
else
  echo -e "${YELLOW}ℹ${NC} tor-config/hostname not yet created (run 'deploy-tor.sh start' first)"
fi

if [ -f "$ENV_FILE" ] && grep -q "^CARDS_ONION_HOST=" "$ENV_FILE"; then
  ADDR=$(grep "^CARDS_ONION_HOST=" "$ENV_FILE" | cut -d'=' -f2-)
  if [[ $ADDR =~ ^[a-z0-9]{56}\.onion$ ]]; then
    echo -e "${GREEN}✓${NC} CARDS_ONION_HOST configured in .env"
    echo -e "  ${BLUE}Address: $ADDR${NC}"
    ((passed++))
  fi
else
  echo -e "${YELLOW}ℹ${NC} .env not yet configured (will be set by deploy-tor.sh)"
fi

echo ""

# Summary
echo -e "${BLUE}╔════════════════════════════════════════════════╗${NC}"
if [ $failed -eq 0 ]; then
  echo -e "${BLUE}║${NC}${GREEN}  All checks passed! ✓${NC}${BLUE}                       ║${NC}"
  echo -e "${BLUE}╚════════════════════════════════════════════════╝${NC}"
  echo ""
  echo -e "${GREEN}Setup is complete and ready to deploy.${NC}"
  echo ""
  echo "Next steps:"
  echo "  1. ./scripts/deploy-tor.sh start"
  echo "  2. sleep 60"
  echo "  3. ./scripts/deploy-tor.sh get-address"
  echo "  4. Open the address in Tor Browser"
  exit 0
else
  echo -e "${BLUE}║${NC}${RED}  Verification failed: $failed issues found${NC}${BLUE} ║${NC}"
  echo -e "${BLUE}╚════════════════════════════════════════════════╝${NC}"
  echo ""
  echo -e "${YELLOW}Summary: ${GREEN}$passed passed${NC}, ${RED}$failed failed${NC}"
  echo ""
  echo "Please check the failing items above and ensure all files are in place."
  exit 1
fi
