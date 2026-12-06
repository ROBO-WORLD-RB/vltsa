# Tor Hidden Service Deployment for Global Cards Directory

## Overview

This document describes how to deploy and manage a dedicated Tor hidden service for the Global Cards Directory. The service provides privacy-focused access via a `.onion` address.

## Architecture

```
Tor Browser
    ↓
Tor Network
    ↓
Tor Hidden Service (v3)
    ↓
nginx Reverse Proxy
    ↓
Express.js App (Cards Directory)
    ↓
SQLite Database
```

## Prerequisites

- Docker and Docker Compose installed
- Git repository cloned and up-to-date
- Sufficient disk space (~500MB for Tor data)
- Port 80 available (or modify docker-compose.tor.yml)

## Quick Start

### 1. Start Infrastructure

**Linux/macOS:**
```bash
chmod +x scripts/deploy-tor.sh
./scripts/deploy-tor.sh start
```

**Windows (PowerShell):**
```powershell
.\scripts\deploy-tor.ps1 -Action Start
```

This command:
- Starts Tor daemon
- Starts nginx reverse proxy
- Starts Express.js app
- Begins generating the .onion address (~30 seconds)

### 2. Retrieve .onion Address

**Linux/macOS:**
```bash
./scripts/deploy-tor.sh get-address
```

**Windows (PowerShell):**
```powershell
.\scripts\deploy-tor.ps1 -Action GetAddress
```

Output:
```
========================================
✓ Tor Hidden Service Active
========================================
Address: http://xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.onion
========================================
```

The script automatically:
- Retrieves the generated hostname
- Updates `.env` with `CARDS_ONION_HOST`
- Restarts the app to use the new address

### 3. Test Access

#### Via Tor Browser

1. Download [Tor Browser](https://www.torproject.org/download/)
2. Install and launch
3. Connect to Tor network
4. Navigate to the displayed .onion address
5. Cards Directory should load in browser

#### Via Command Line (with Tor installed locally)

```bash
curl --socks5 127.0.0.1:9050 http://[onion-address]/
```

## Configuration

### Environment Variables

Add to `.env`:

```bash
# Tor hidden service configuration
CARDS_ONION_HOST=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.onion
```

This variable is set automatically by the `get-address` command.

### Customization

#### Tor Configuration (`tor/torrc`)

Key settings:
- `HiddenServiceDir`: Where Tor stores keys (default: `/var/lib/tor/cards-hidden-service`)
- `HiddenServiceVersion`: 3 (v3 is recommended, v2 is deprecated)
- `HiddenServicePort 80 reverse-proxy:80`: Maps port 80 on .onion to nginx on internal network

To change ports or directories, edit `tor/torrc` and restart:

```bash
./scripts/deploy-tor.sh restart
```

#### Reverse Proxy Configuration (`tor/nginx.conf`)

Customize:
- `upstream cards_app`: Upstream app address/port
- Security headers
- Caching policies
- Rate limiting

After changes, restart:
```bash
./scripts/deploy-tor.sh restart
```

#### Docker Compose (`docker-compose.tor.yml`)

Adjust:
- Volumes for data persistence
- Environment variables for app configuration
- Resource limits (memory, CPU)
- Network configuration

## Deployment Steps

### Full Deployment

```bash
# 1. Update code
git pull

# 2. Ensure configuration files exist
# (they're part of the repo)

# 3. Start services
./scripts/deploy-tor.sh start

# 4. Wait for Tor to generate hostname (30-60 seconds)
sleep 30

# 5. Get and configure the address
./scripts/deploy-tor.sh get-address

# 6. Verify status
./scripts/deploy-tor.sh status

# 7. Test access
./scripts/deploy-tor.sh logs
```

### Redeployment (Code Updates)

```bash
# 1. Pull latest changes
git pull

# 2. Rebuild Docker images
docker-compose -f docker-compose.tor.yml build

# 3. Restart services
./scripts/deploy-tor.sh restart

# 4. Verify
./scripts/deploy-tor.sh status
```

### Key Retrieval (If Needed)

The Tor private keys are stored in Docker volumes and are persistent across restarts:

```bash
# View private key directory
docker exec cards-tor ls -la /var/lib/tor/cards-hidden-service/
```

**Important:** These keys must remain secure. Never expose or share them.

## Verification

### Checklist

- [ ] Services running: `./scripts/deploy-tor.sh status`
- [ ] All containers healthy: `docker ps` shows all UP
- [ ] .onion address retrieved: `./scripts/deploy-tor.sh get-address`
- [ ] Logs clean: `./scripts/deploy-tor.sh logs` (no errors)
- [ ] Tor connected: Tor logs show "Bootstrapped 100%"
- [ ] Reverse proxy working: nginx logs show successful proxies
- [ ] App accessible via Tor: Test with Tor Browser
- [ ] Cards API responding: `/api/cards/meta` returns data
- [ ] Collections working: Can add items and persist across sessions
- [ ] Images loading: Card images display correctly

### Test Commands

```bash
# Check if Tor is fully bootstrapped
docker exec cards-tor cat /var/log/tor/notice.log | grep Bootstrapped

# Test app health from inside network
docker exec cards-proxy curl -s http://app:3000/api/health | jq

# Check reverse proxy is working
docker exec cards-proxy curl -s http://localhost/api/health | jq
```

## Maintenance

### Logs

Stream logs:
```bash
./scripts/deploy-tor.sh logs
```

View specific service:
```bash
docker-compose -f docker-compose.tor.yml logs tor
docker-compose -f docker-compose.tor.yml logs reverse-proxy
docker-compose -f docker-compose.tor.yml logs app
```

### Troubleshooting

#### Tor not bootstrapping

Check logs:
```bash
docker compose -f docker-compose.tor.yml logs tor
```

If Tor can't connect to network, check:
- Internet connectivity
- Firewall rules
- Tor bridge configuration

#### Reverse proxy connection refused

Ensure app is running:
```bash
docker compose -f docker-compose.tor.yml logs app
```

#### .onion address not found

Tor needs time to generate the address. First run takes 30-60 seconds:

```bash
# Check if still generating
docker compose -f docker-compose.tor.yml logs tor | tail -20

# Wait and retry
sleep 30
./scripts/deploy-tor.sh get-address
```

### Backups

Tor keys are persistent in Docker volumes. To backup:

```bash
# Backup Tor data
docker run --rm -v tor-data:/data -v $(pwd):/backup alpine tar czf /backup/tor-data-backup.tar.gz -C / data

# Restore
docker run --rm -v tor-data:/data -v $(pwd):/backup alpine tar xzf /backup/tor-data-backup.tar.gz -C /
```

### Updates

Update Tor daemon:
```bash
docker pull debian:bookworm-slim
docker-compose -f docker-compose.tor.yml build tor
./scripts/deploy-tor.sh restart
```

## Security Considerations

### Private Keys

- Tor private keys stored in `/var/lib/tor/cards-hidden-service/private_key`
- Docker volume persists across restarts
- **Never expose or share these keys**
- If compromised, regenerate:
  ```bash
  docker compose -f docker-compose.tor.yml down -v
  ./scripts/deploy-tor.sh start
  ```

### Network Security

- Tor traffic encrypted end-to-end
- nginx runs inside Docker network only
- App cannot be accessed directly from internet
- All requests routed through Tor entry guards

### Application Security

- Same auth/session rules apply on .onion
- CSRF protection: origin validation on checkout
- Rate limiting enforced
- No session sharing between normal site and .onion
- Collections/wishlist isolated per session

### Monitoring

For production, consider:
- Monitor Tor bootstrap status
- Alert on unhealthy containers
- Log all access attempts
- Monitor bandwidth usage
- Set up intrusion detection

## Disabling the Service

To shut down without data loss:

```bash
./scripts/deploy-tor.sh stop
```

This stops containers but preserves:
- Tor keys (in volumes)
- Database files
- Configuration

To completely remove (data loss):

```bash
docker-compose -f docker-compose.tor.yml down -v
rm -rf tor-config/
```

## Production Considerations

For production deployment:

1. **Use managed infrastructure** (Kubernetes, Nomad, etc.)
2. **Add monitoring** (Prometheus, Grafana)
3. **Enable logging** (ELK, Splunk)
4. **Automate backups** (nightly Tor key/DB backup)
5. **High availability** (multiple Tor instances, load balanced)
6. **DDoS protection** (Tor's design inherently mitigates some attacks)
7. **Regular updates** (security patches for Tor, nginx, app)
8. **Incident response** (plan for key compromise, attacks)

## Documentation

### For Users

Display on `/cards` access page (implemented in `public/cards/access.html`):
- Clear .onion address
- Copy-to-clipboard button
- Instructions for Tor Browser
- Explanation of Tor and privacy

### For Operators

Maintain documentation for:
- Deployment procedures
- Key recovery process
- Incident response playbooks
- Monitoring dashboards
- Scaling procedures

## Troubleshooting Guide

| Issue | Cause | Solution |
|-------|-------|----------|
| Tor won't start | Missing config | Check `tor/torrc` exists and is valid |
| Services timeout | Network isolation | Verify Docker network: `docker network ls` |
| .onion address not generated | Tor still bootstrapping | Wait 60 seconds, check logs |
| Reverse proxy 502 | App not healthy | Check app logs: `docker compose logs app` |
| Slow performance | Resource limits | Increase container limits in docker-compose |
| Connection refused on port 80 | Port already in use | Change port in docker-compose or stop other service |

## References

- [Tor Hidden Service Documentation](https://community.torproject.org/onion-services/)
- [Tor v3 Specification](https://spec.torproject.org/rend-spec-v3.txt)
- [nginx Reverse Proxy Guide](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)
- [Docker Compose Reference](https://docs.docker.com/compose/compose-file/)

---

**Last Updated:** 2026-12-06
**Version:** 1.0
**Status:** Production Ready
