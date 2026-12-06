# Tor Hidden Service Deployment Checklist

## Pre-Deployment

- [ ] Repository is up-to-date with all changes
- [ ] No uncommitted changes in working directory
- [ ] `.env.example` updated with CARDS_ONION_HOST variable
- [ ] All team members informed of deployment
- [ ] Read QUICK_START_TOR.md for overview

## Code Validation

```bash
# 1. Verify code changes
./scripts/verify-tor-setup.sh

# Expected: All checks passed ✓
```

- [ ] All configuration files present
- [ ] All deployment scripts present
- [ ] All documentation files present
- [ ] Code changes in server.mjs correct
- [ ] vercel.json updated correctly

## Normal Website Deployment

**For Vercel:**
```bash
git push vercel main
# Wait for deployment to complete
```

**For Netlify:**
```bash
git push netlify main
# Wait for deployment to complete
```

**Verification:**
- [ ] Website loads at vltstore.site
- [ ] Homepage works
- [ ] Clicking "Cards" shows access page (not full SPA)
- [ ] Other pages work normally
- [ ] No build errors

## Tor Infrastructure Deployment

### Linux/macOS

```bash
# 1. Navigate to project directory
cd /path/to/vlstao

# 2. Start infrastructure
chmod +x scripts/deploy-tor.sh
./scripts/deploy-tor.sh start

# 3. Wait for Tor bootstrap
sleep 60

# 4. Retrieve .onion address
./scripts/deploy-tor.sh get-address

# Expected output:
# ========================================
# ✓ Tor Hidden Service Active
# ========================================
# Address: http://xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.onion
# ========================================
```

- [ ] Services started without errors
- [ ] `./scripts/deploy-tor.sh status` shows all "Up"
- [ ] File `tor-config/hostname` created
- [ ] Address matches format: 56 hex chars + ".onion"
- [ ] `.env` automatically updated with CARDS_ONION_HOST

### Windows

```powershell
# 1. Navigate to project directory
cd C:\path\to\vlstao

# 2. Start infrastructure
.\scripts\deploy-tor.ps1 -Action Start

# 3. Wait for Tor bootstrap
Start-Sleep -Seconds 60

# 4. Retrieve .onion address
.\scripts\deploy-tor.ps1 -Action GetAddress

# Same expected output as Linux
```

- [ ] Services started without errors
- [ ] PowerShell script executed successfully
- [ ] Address retrieved and displayed
- [ ] `.env` configured

## Verification Tests

### Infrastructure Health

```bash
./scripts/deploy-tor.sh status
```

- [ ] cards-tor: Up (healthy)
- [ ] cards-proxy: Up (healthy)
- [ ] cards-app: Up (healthy)

### Log Verification

```bash
./scripts/deploy-tor.sh logs
```

- [ ] No ERROR messages
- [ ] Tor shows "Bootstrapped 100%"
- [ ] nginx shows successful startup
- [ ] App shows "listening on port 3000"

### API Verification

```bash
# Get .onion address
ONION=$(cat tor-config/hostname)

# Test API (requires Tor installed locally)
curl --socks5 127.0.0.1:9050 -s http://$ONION/api/cards/meta | jq . | head -20
```

- [ ] API returns valid JSON
- [ ] No connection errors
- [ ] Response contains card metadata

### Tor Browser Testing

1. Download Tor Browser from https://www.torproject.org/download/
2. Install and launch
3. Wait for "Connected" status
4. Navigate to `http://[onion-address]`
5. Test features

**Homepage:**
- [ ] Page loads
- [ ] Title shows "Global Cards Directory"
- [ ] Navigation menu visible
- [ ] No errors in browser console (F12)

**Navigation:**
- [ ] /cards/families loads
- [ ] /cards/issuers loads
- [ ] /cards/networks loads
- [ ] /cards/products loads
- [ ] /cards/search?q=test works

**Features:**
- [ ] Can add card to collection
- [ ] Can add card to wishlist
- [ ] Collection persists on page refresh
- [ ] Wishlist persists on page refresh
- [ ] Can compare cards
- [ ] Images load correctly
- [ ] No mixed content warnings
- [ ] No security warnings

### Normal Website Access Page

1. Visit main website (vltstore.site)
2. Click "Cards" in navigation

**Access Page Verification:**
- [ ] Shows "Global Cards Directory" heading
- [ ] Shows .onion address (if configured)
- [ ] Copy Address button is enabled
- [ ] Shows Tor Browser instructions
- [ ] Shows link to download Tor Browser
- [ ] Mobile responsive design works
- [ ] No console errors

**Copy Functionality:**
- [ ] Click Copy Address button
- [ ] Notification shows "Address copied"
- [ ] Address in clipboard can be pasted

### Security Validation

```bash
# 1. Verify private keys not exposed
curl -s http://localhost/tor/private_key 2>&1 | grep -i "not found" && echo "✓ Protected"

# 2. Verify admin routes blocked
curl -s http://localhost/api/admin/cards/schema 2>&1 | grep -i "admin\|error" && echo "✓ Protected"

# 3. Check security headers
curl -I http://localhost/ | grep -i "strict-transport\|x-content-type\|x-frame-options"
```

- [ ] Private keys not accessible
- [ ] Admin routes require authentication
- [ ] Security headers present
- [ ] No sensitive information exposed

## Post-Deployment

### Documentation

- [ ] Update internal documentation with .onion address
- [ ] Add address to team wiki/knowledge base
- [ ] Create user guide for accessing via Tor
- [ ] Document backup/recovery procedures

### Monitoring Setup

- [ ] Set up log monitoring
- [ ] Configure alerts for service failures
- [ ] Monitor disk usage
- [ ] Monitor bandwidth usage
- [ ] Test alert notifications

### Backup Procedures

```bash
# Backup Tor private keys
docker run --rm -v tor-data:/data -v $(pwd):/backup alpine \
  tar czf /backup/tor-keys-backup.tar.gz -C / data

# Store securely (encrypted, offsite if possible)
```

- [ ] Tor keys backed up securely
- [ ] Backup location documented
- [ ] Recovery procedure tested
- [ ] Backup access verified

### Communication

- [ ] Announce .onion address to intended users
- [ ] Provide access instructions
- [ ] Share documentation with team
- [ ] Collect feedback on functionality
- [ ] Monitor for issues/errors

## Maintenance Schedule

### Daily
- [ ] Check service status: `./scripts/deploy-tor.sh status`
- [ ] Review error logs: `./scripts/deploy-tor.sh logs`

### Weekly
- [ ] Test access via Tor Browser
- [ ] Verify .onion address accessibility
- [ ] Check disk usage
- [ ] Review performance metrics

### Monthly
- [ ] Review security audit logs
- [ ] Update documentation if needed
- [ ] Test backup/restore procedures
- [ ] Check for Tor daemon updates
- [ ] Verify authentication still works

### Quarterly
- [ ] Update base images (Tor, nginx)
- [ ] Review and update security headers
- [ ] Audit firewall rules
- [ ] Load test infrastructure
- [ ] Disaster recovery drill

## Troubleshooting Guide

### Services won't start

```bash
# Check Docker resources
docker system df

# Check for port conflicts
netstat -tlnp | grep -E ":(80|9050|9051)"

# Review logs
docker-compose -f docker-compose.tor.yml logs tor
```

**Solutions:**
- Free up disk space
- Kill processes using required ports
- Check Docker daemon is running
- Increase Docker memory/CPU allocation

### Tor not bootstrapping

```bash
docker compose -f docker-compose.tor.yml logs tor | grep -i "bootstrap"
```

**Solutions:**
- Verify internet connectivity
- Check firewall allows Tor connections
- Restart Tor service: `docker-compose restart tor`
- May need Tor bridge configuration

### .onion address not found

```bash
# Check if still generating
ls -la tor-config/hostname

# Wait longer for bootstrap
sleep 30
./scripts/deploy-tor.sh get-address
```

**Solutions:**
- Wait 60+ seconds from start
- Restart: `./scripts/deploy-tor.sh restart`
- Check Tor logs for errors

### Can't access via Tor Browser

1. Verify address is correct
2. Verify Tor is fully connected (100% bootstrap)
3. Check if page loads at all (try /api/health)
4. Verify reverse proxy is running

```bash
# Check reverse proxy logs
docker compose logs reverse-proxy

# Test from inside network
docker exec cards-proxy curl http://app:3000/api/health
```

## Sign-Off

- [ ] Project Lead: _______________  Date: _______
- [ ] QA/Testing: _______________  Date: _______
- [ ] Security Review: _______________  Date: _______
- [ ] Operations: _______________  Date: _______

## Notes

```
[Space for deployment notes, issues encountered, resolutions, etc.]


```

---

**Deployment Date**: _______________  
**Deployment Version**: 1.0  
**Deployed By**: _______________  
**Deployment Environment**: [ ] Development [ ] Staging [ ] Production  

**Next Review Date**: _______________
