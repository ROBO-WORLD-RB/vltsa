# Global Cards Directory — Tor Hidden Service

This feature enables a dedicated Tor hidden service for private access to the Global Cards Directory.

## Quick Start

### 1. Deploy Tor Infrastructure (Linux/macOS)

```bash
# Start services
./scripts/deploy-tor.sh start

# Wait 30-60 seconds for Tor to bootstrap

# Get .onion address
./scripts/deploy-tor.sh get-address
```

### 2. Deploy Tor Infrastructure (Windows)

```powershell
# Start services
.\scripts\deploy-tor.ps1 -Action Start

# Wait 30-60 seconds

# Get address
.\scripts\deploy-tor.ps1 -Action GetAddress
```

### 3. Access via Tor Browser

1. Download [Tor Browser](https://www.torproject.org/download/)
2. Launch and connect to Tor
3. Navigate to the displayed `.onion` address
4. Browse cards directory anonymously

## Architecture

### Normal Website

```
User → Browser → vltstore.site
           ↓
        /cards (Vercel/Netlify rewrite → /cards/access.html)
           ↓
    Cards Access Page (shows .onion address)
```

### Tor Hidden Service

```
Tor Browser → Tor Network → v3 Hidden Service
                 ↓
            nginx Proxy (port 80)
                 ↓
        Express.js App (port 3000)
                 ↓
        SQLite Database
```

## Files Modified

### Application Code
- `server.mjs`: Added host detection, /api/cards/tor-config endpoint, host-aware routing
- `.env.example`: Added CARDS_ONION_HOST variable documentation
- `vercel.json`: Updated rewrites to serve /cards/access.html instead of full SPA

### New Files
- `public/cards/access.html`: Cards Access page shown to normal website users
- `tor/torrc`: Tor daemon configuration
- `tor/Dockerfile`: Tor service Docker image
- `tor/nginx.conf`: nginx reverse proxy configuration
- `docker-compose.tor.yml`: Complete infrastructure orchestration
- `scripts/deploy-tor.sh`: Linux/macOS deployment script
- `scripts/deploy-tor.ps1`: Windows PowerShell deployment script
- `TOR_DEPLOYMENT.md`: Complete deployment guide
- `TOR_TESTING.md`: Testing procedures and checklist

## Configuration

### Environment Variables

Add to `.env`:

```bash
# Tor hidden service .onion address (set automatically by deploy script)
CARDS_ONION_HOST=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.onion
```

This variable is optional. If not set:
- Normal site shows "pending configuration" on access page
- Copy button is disabled
- Deployment scripts can retrieve and auto-configure it

### File Structure

```
vlstao/
├── server.mjs                    (modified)
├── vercel.json                   (modified)
├── .env.example                  (modified)
├── public/
│   └── cards/
│       ├── index.html            (unchanged - full SPA)
│       └── access.html           (new - access page)
├── tor/
│   ├── torrc                     (new - Tor config)
│   ├── Dockerfile                (new - Tor image)
│   └── nginx.conf                (new - reverse proxy)
├── docker-compose.tor.yml        (new)
├── scripts/
│   ├── deploy-tor.sh             (new)
│   └── deploy-tor.ps1            (new)
├── TOR_DEPLOYMENT.md             (new)
├── TOR_TESTING.md                (new)
└── TOR_README.md                 (this file)
```

## User Experience

### Normal Website User

1. Visits vltstore.site
2. Clicks "Cards" in navigation
3. Sees Cards Access page with:
   - Branding and explanation
   - Actual .onion address (if deployed)
   - Copy-to-clipboard button
   - Instructions for Tor Browser
   - Link to download Tor Browser
4. Can copy address and open in Tor Browser
5. All other site features work normally

### Tor Browser User

1. Gets .onion address (from normal site, word-of-mouth, etc.)
2. Opens Tor Browser
3. Navigates to .onion address
4. Sees full Cards Directory
5. Can explore all features:
   - Browse families, networks, issuers, products
   - Search cards
   - Manage collection and wishlist
   - Compare cards
   - Sign in and save preferences
   - View order status
6. No normal website header/footer
7. No trackers or external resources

## Security Model

### Private Keys

- Tor v3 onion address generated and stored in Docker volume
- Private keys never exposed or transmitted
- Generated fresh on first deployment
- Persistent across service restarts
- Can be backed up or regenerated

### Session Isolation

- Normal website and onion site have separate session domains
- Session cookies from normal site don't work on onion
- Each domain gets its own authenticated user context
- Can sign in separately on each

### Network Security

- Tor traffic is encrypted end-to-end
- nginx runs inside Docker network only
- App cannot be accessed except through nginx/Tor
- All requests anonymized by Tor network

### Application Security

- Same auth/authorization rules apply on both sites
- CSRF protection via origin validation
- Rate limiting enforced
- Admin routes require authentication
- Private keys and secrets never exposed

## Deployment Options

### Option 1: Docker (Recommended for Tor)

```bash
./scripts/deploy-tor.sh start
./scripts/deploy-tor.sh get-address
```

Runs complete isolated infrastructure with Tor, nginx, and app.

**Pros:**
- Self-contained
- Easy to deploy anywhere
- Proper isolation
- Automatic address retrieval

**Cons:**
- Requires Docker
- Separate from main Vercel/Netlify deployment

### Option 2: Vercel/Netlify (Normal Website Only)

Normal website continues to work as before:
- `/cards` → access page with .onion address info
- `/cards/families`, `/cards/issuers`, etc. → full SPA
- API endpoints work normally

No changes needed except:
- Update `vercel.json` with new `/cards` rewrite
- Update `.env.example` with CARDS_ONION_HOST variable

### Option 3: Mixed Deployment

- **Normal website**: Deploy on Vercel/Netlify (existing)
- **Tor service**: Deploy on separate Docker infrastructure
- **Configuration**: Both read the same CARDS_ONION_HOST variable

## Verification Checklist

Before considering deployment complete:

- [ ] Services start without errors
- [ ] Tor bootstraps to 100%
- [ ] .onion address generated
- [ ] Normal website /cards shows access page
- [ ] Access page displays correct address
- [ ] Copy button works
- [ ] Tor Browser can access .onion address
- [ ] Full Cards Directory works through Tor
- [ ] Images load through Tor
- [ ] Collections/wishlist work
- [ ] Authentication works
- [ ] No console errors in Tor Browser
- [ ] No mixed content warnings
- [ ] Security headers present
- [ ] Admin routes require auth

See `TOR_TESTING.md` for comprehensive testing procedures.

## Troubleshooting

### Services won't start

```bash
./scripts/deploy-tor.sh logs
# Check for missing config files or port conflicts
```

### .onion address not generated

```bash
# Tor needs time to bootstrap (30-60 seconds)
# Check Tor logs
docker compose -f docker-compose.tor.yml logs tor | grep -i "bootstrapped"
```

### Can't access address in Tor Browser

1. Verify address is correct: `./scripts/deploy-tor.sh get-address`
2. Verify Tor is fully connected (100% bootstrap in Tor Browser)
3. Try accessing /api/health first to test connectivity
4. Check reverse proxy logs: `docker compose logs reverse-proxy`

### Performance issues

- Tor adds network latency (normal)
- Check resource usage: `docker stats`
- Monitor bandwidth: `iftop` or similar
- May need to increase container resource limits

### Private key issues

**If key is compromised:**
1. Regenerate address:
   ```bash
   docker-compose -f docker-compose.tor.yml down -v
   ./scripts/deploy-tor.sh start
   ./scripts/deploy-tor.sh get-address
   ```
2. Notify users of new address
3. Update configuration
4. Consider keeping old address for transition

## Maintenance

### Regular Tasks

- Monitor Tor bootstrap status
- Check reverse proxy error logs
- Monitor disk usage (Tor cache can grow)
- Verify .onion address is current
- Test access through Tor weekly

### Updates

- Update Tor daemon: Pull latest Debian image
- Update nginx: Modify docker image in docker-compose
- Update app code: Rebuild and restart app service
- Update configuration: Edit torrc/nginx.conf and restart

### Backups

```bash
# Backup Tor private keys (keep secure!)
docker run --rm -v tor-data:/data -v $(pwd):/backup alpine \
  tar czf /backup/tor-keys-backup.tar.gz -C / data

# Backup database
docker exec cards-app tar czf /app/storage/backup.tar.gz /app/storage/*.sqlite
docker cp cards-app:/app/storage/backup.tar.gz ./backup/
```

## References

- [Tor Project](https://www.torproject.org/)
- [Tor v3 Hidden Services Spec](https://spec.torproject.org/rend-spec-v3.txt)
- [Tor Hidden Service Best Practices](https://community.torproject.org/onion-services/)
- [nginx Reverse Proxy Documentation](https://nginx.org/en/docs/)
- [Docker Compose Reference](https://docs.docker.com/compose/compose-file/)

## Support

For issues or questions:

1. Check `TOR_DEPLOYMENT.md` for detailed setup
2. Review `TOR_TESTING.md` for testing procedures
3. Check application logs: `./scripts/deploy-tor.sh logs`
4. Consult Tor Project documentation

## License

Same as main application.

---

**Implementation Date**: 2026-12-06
**Status**: Production Ready
**Version**: 1.0
