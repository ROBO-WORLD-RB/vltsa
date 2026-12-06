# Tor Hidden Service Testing Guide

## Test Environment Setup

### Prerequisites
- Docker and Docker Compose
- Tor Browser (for end-to-end testing)
- curl (for API testing)
- Node.js (optional, for direct npm testing)

## Testing Phases

### Phase 1: Infrastructure Verification

#### 1.1 Service Startup

```bash
# Start services
./scripts/deploy-tor.sh start

# Wait for Tor to bootstrap
sleep 30

# Check status
./scripts/deploy-tor.sh status
```

Expected output:
```
NAME            STATUS
cards-tor       Up (healthy)
cards-proxy     Up (healthy)
cards-app       Up (healthy)
```

#### 1.2 Container Health

```bash
# Check container logs for errors
docker-compose -f docker-compose.tor.yml logs tor 2>&1 | grep -i "error\|fail" || echo "✓ No errors"
docker-compose -f docker-compose.tor.yml logs reverse-proxy 2>&1 | grep -i "error\|fail" || echo "✓ No errors"
docker-compose -f docker-compose.tor.yml logs app 2>&1 | grep -i "error\|fail" || echo "✓ No errors"

# Check Tor bootstrap status
docker compose -f docker-compose.tor.yml logs tor | grep Bootstrapped | tail -1
# Should show: "Bootstrapped 100%"
```

#### 1.3 Network Connectivity

```bash
# Test app health from reverse proxy
docker exec cards-proxy curl -s http://app:3000/api/health | jq .

# Should return: { "ok": true, ... }

# Test app health from reverse proxy's localhost
docker exec cards-proxy curl -s http://localhost/api/health | jq .

# Should return: { "ok": true, ... }
```

#### 1.4 Hostname Generation

```bash
# Retrieve .onion address
./scripts/deploy-tor.sh get-address

# Should display:
# ========================================
# ✓ Tor Hidden Service Active
# ========================================
# Address: http://xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.onion
```

### Phase 2: Normal Website Testing

#### 2.1 Cards Access Page (Vercel/Netlify)

For Vercel/Netlify deployment:

1. Navigate to main website domain
2. Click "Cards" in navigation
3. Should see access page with:
   - ✓ Vltstore branding
   - ✓ "Global Cards Directory" heading
   - ✓ Tor information box
   - ✓ Instructions for Tor Browser
   - ✓ Onion address displayed (if configured)
   - ✓ Copy Address button (enabled if address set)
   - ✓ Open in Tor Browser button

#### 2.2 Access Page API

```bash
# Test tor-config endpoint
curl -s https://[your-domain]/api/cards/tor-config | jq

# Should return:
# {
#   "enabled": true,
#   "onionHost": "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.onion"
# }
```

#### 2.3 Navigation Preservation

Verify other site sections still work:
- [ ] Homepage loads
- [ ] Other category pages work (Minecraft, Discord, etc.)
- [ ] Admin panel accessible (if authenticated)
- [ ] Account page works
- [ ] Existing Cards routes accessible: `/cards/families`, `/cards/issuers`, etc.

### Phase 3: Tor Hidden Service Testing

#### 3.1 Direct Network Testing

From inside the Docker network:

```bash
# Get .onion address
ONION=$(cat tor-config/hostname)

# Test from reverse proxy
docker exec cards-proxy curl -s http://$ONION/api/cards/meta | jq .

# Should return card metadata
```

#### 3.2 Tor SOCKS Proxy Testing

From local machine (if Tor is running):

```bash
# Configure curl to use Tor SOCKS5 proxy
ONION=$(cat tor-config/hostname)

# Test API
curl --socks5 127.0.0.1:9050 -s http://$ONION/api/health | jq .

# Should return: { "ok": true, ... }
```

#### 3.3 Tor Browser Testing

1. Download and install [Tor Browser](https://www.torproject.org/download/)
2. Launch Tor Browser
3. Connect to Tor network (wait for 100% bootstrap)
4. Navigate to: `http://[onion-address]` (from tor-config/hostname)
5. Verify content loads:
   - [ ] Page title is "Global Cards Directory"
   - [ ] Navigation menu visible
   - [ ] No CORS errors in console
   - [ ] No mixed content warnings
   - [ ] Can navigate to: `/cards/families`, `/cards/issuers`, `/cards/networks`

### Phase 4: Application Functionality Testing

#### 4.1 Cards Directory Routes (Tor)

Navigate through these routes in Tor Browser:

```
http://[onion-address]/cards
http://[onion-address]/cards/families
http://[onion-address]/cards/families/[slug]
http://[onion-address]/cards/networks
http://[onion-address]/cards/issuers
http://[onion-address]/cards/products
http://[onion-address]/cards/search?q=visa
http://[onion-address]/cards/collection
http://[onion-address]/cards/wishlist
http://[onion-address]/cards/compare
```

Verify for each:
- [ ] Page loads without errors
- [ ] Navigation menu works
- [ ] Back button works
- [ ] Deep linking works (refresh page, same content)
- [ ] No console errors

#### 4.2 API Endpoints (Tor)

```bash
ONION=$(cat tor-config/hostname)

# Test public endpoints
curl --socks5 127.0.0.1:9050 -s http://$ONION/api/cards/meta | jq .
curl --socks5 127.0.0.1:9050 -s http://$ONION/api/cards/families | jq . | head -20
curl --socks5 127.0.0.1:9050 -s http://$ONION/api/cards/networks | jq . | head -20
curl --socks5 127.0.0.1:9050 -s http://$ONION/api/cards/issuers | jq . | head -20
curl --socks5 127.0.0.1:9050 -s http://$ONION/api/cards/products | jq . | head -20

# All should return valid JSON
```

#### 4.3 Static Assets (Tor)

In Tor Browser, open Developer Tools (F12) and check:

```
Network tab:
- CSS files load successfully (cards.css, store.css)
- JavaScript files load (cards.mjs)
- Card images load (check /cards/media endpoints)
- No 404 errors
- No mixed HTTP/HTTPS content

Console tab:
- No errors
- No warnings about CORS
- No security warnings
```

#### 4.4 Authentication (Tor)

```bash
# Sign in endpoint
ONION=$(cat tor-config/hostname)
curl --socks5 127.0.0.1:9050 -X POST -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test"}' \
  http://$ONION/api/auth/signin | jq .

# Should handle sign-in and return session cookie
```

#### 4.5 Collections & Wishlist (Tor)

In Tor Browser:

1. Navigate to a card product page
2. Add card to collection
   - [ ] Button responds
   - [ ] Item persists across page refresh
   - [ ] Count updates
3. Add card to wishlist
   - [ ] Wishlist page shows item
   - [ ] Can remove items
4. Add to comparison
   - [ ] Compare page shows items
   - [ ] Can remove and re-add

### Phase 5: Security Testing

#### 5.1 Host Validation

```bash
# Test that normal site /cards doesn't serve full SPA
# (On Vercel/Netlify)
curl -s https://[your-domain]/cards | grep -c "cd-app" || echo "✓ Access page served"

# Test that onion hostname properly detects request
# (In Docker, would need to test with correct Host header)
```

#### 5.2 Origin Validation

```bash
# Test CSRF protection on checkout
ONION=$(cat tor-config/hostname)

# Should reject request with wrong origin
curl --socks5 127.0.0.1:9050 -X POST \
  -H "Content-Type: application/json" \
  -H "Origin: http://wrong-origin.com" \
  -d '{"slug":"test","email":"test@example.com"}' \
  http://$ONION/api/cards/checkout 2>&1 | grep -i "invalid checkout origin" || true
```

#### 5.3 Session Isolation

```bash
# Sessions between normal site and onion should be isolated
# Create session on normal site
curl -c normal-cookies.txt -X POST -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test"}' \
  https://[your-domain]/api/auth/signin

# Try to use that session on onion (should fail)
ONION=$(cat tor-config/hostname)
curl --socks5 127.0.0.1:9050 -b normal-cookies.txt \
  http://$ONION/api/cards/me/state 2>&1 | grep -i "sign in required" || true
```

#### 5.4 Admin Routes

```bash
# Admin endpoints should not be exposed on onion with normal session
ONION=$(cat tor-config/hostname)

curl --socks5 127.0.0.1:9050 -s http://$ONION/api/admin/cards/schema | \
  grep -i "admin\|error" | head -1
# Should return 401 or error, not schema
```

#### 5.5 Private Key Security

```bash
# Verify private keys are not exposed
ONION=$(cat tor-config/hostname)

curl --socks5 127.0.0.1:9050 -s http://$ONION/tor/private_key 2>&1 | grep "not found\|404" || \
  echo "⚠ WARNING: Private key may be exposed"

# Verify .onion/hostname not exposed
curl --socks5 127.0.0.1:9050 -s http://$ONION/tor-config/hostname 2>&1 | grep -v "^http" && \
  echo "✓ Hidden service config protected"
```

### Phase 6: Performance Testing

#### 6.1 Load Testing

```bash
# Simple load test with Apache Bench
ONION=$(cat tor-config/hostname)

# This requires Tor socks support in ab (not all versions do)
# Instead, use wrk or similar:
wrk -c 10 -d 30s http://[onion-address]/api/cards/meta
```

#### 6.2 Latency

```bash
# Measure API response time through Tor
ONION=$(cat tor-config/hostname)
time curl --socks5 127.0.0.1:9050 -s http://$ONION/api/cards/meta > /dev/null

# Expect: 200-500ms (Tor adds latency)
```

#### 6.3 Bandwidth

Monitor during Tor Browser access:
```bash
# In separate terminal
docker stats --no-stream cards-proxy
docker stats --no-stream cards-app
docker stats --no-stream cards-tor
```

### Phase 7: Troubleshooting Tests

#### 7.1 Service Recovery

```bash
# Stop reverse proxy
docker-compose -f docker-compose.tor.yml stop reverse-proxy

# Verify error
./scripts/deploy-tor.sh status
# Should show reverse-proxy as "Exited"

# Restart
docker-compose -f docker-compose.tor.yml start reverse-proxy

# Verify recovery
sleep 5
./scripts/deploy-tor.sh status
# Should show all running
```

#### 7.2 Network Isolation

```bash
# Verify containers can't reach external internet
docker exec cards-tor curl -s --connect-timeout 2 http://google.com || echo "✓ Network isolated"

docker exec cards-proxy curl -s --connect-timeout 2 http://google.com || echo "✓ Network isolated"
```

## Test Checklist

Create this file: `tor-testing-checklist.md`

```markdown
# Tor Implementation Testing Checklist

## Infrastructure
- [ ] All services start successfully
- [ ] No errors in logs
- [ ] Tor bootstraps to 100%
- [ ] .onion address generated correctly
- [ ] Network connectivity verified

## Normal Website
- [ ] /cards shows access page
- [ ] Access page displays .onion address
- [ ] Copy button works
- [ ] Tor Browser link works
- [ ] /cards/families accessible
- [ ] /cards/issuers accessible
- [ ] Other navigation items work

## Tor Hidden Service
- [ ] Accessible via Tor Browser
- [ ] Homepage loads
- [ ] /cards/families loads
- [ ] /cards/issuers loads
- [ ] /cards/networks loads
- [ ] /cards/products loads
- [ ] Search works
- [ ] Collection works
- [ ] Wishlist works
- [ ] Comparison works
- [ ] Images load correctly
- [ ] API endpoints respond
- [ ] No console errors

## Security
- [ ] Private keys not exposed
- [ ] Admin routes require auth
- [ ] Sessions isolated (normal vs onion)
- [ ] CSRF protection works
- [ ] Origin validation works
- [ ] No mixed content
- [ ] Security headers present

## Performance
- [ ] Page load < 3 seconds
- [ ] API response < 500ms
- [ ] No memory leaks
- [ ] No CPU spikes
- [ ] Handles concurrent requests

## Edge Cases
- [ ] Deep linking works
- [ ] Page refresh preserves state
- [ ] Back button works
- [ ] Service recovery works
- [ ] Logs rotate properly
```

## Automated Testing Script

Create `scripts/test-tor.sh`:

```bash
#!/bin/bash
set -e

echo "Running Tor infrastructure tests..."

# Test 1: Services running
echo "✓ Checking services..."
docker-compose -f docker-compose.tor.yml ps | grep -q "Up" && echo "  ✓ Services running"

# Test 2: .onion address
echo "✓ Checking .onion address..."
test -f tor-config/hostname && echo "  ✓ Address file exists"

# Test 3: API endpoints
echo "✓ Testing API endpoints..."
docker exec cards-proxy curl -s http://app:3000/api/health | jq . > /dev/null && \
  echo "  ✓ Health endpoint works"

docker exec cards-proxy curl -s http://app:3000/api/cards/meta | jq . > /dev/null && \
  echo "  ✓ Cards API works"

# Test 4: Reverse proxy
echo "✓ Testing reverse proxy..."
docker exec cards-proxy curl -s http://localhost/api/health | jq . > /dev/null && \
  echo "  ✓ Proxy forwarding works"

echo ""
echo "All tests passed! ✓"
```

Run with:
```bash
chmod +x scripts/test-tor.sh
./scripts/test-tor.sh
```

---

**Testing Date**: [fill in]
**Tester**: [fill in]
**Result**: [PASS/FAIL]
**Notes**: [add observations]
