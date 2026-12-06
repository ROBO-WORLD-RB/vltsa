# Tor Hidden Service — Quick Start Guide

Get the Cards Directory running on Tor in 5 minutes.

## 1. Prerequisites

```bash
# Check Docker is installed
docker --version

# Check Docker Compose is installed
docker-compose --version

# Check you have ~500MB free space
df -h
```

If missing, install from: https://docs.docker.com/get-docker/

## 2. Deploy (Linux/macOS)

```bash
# Navigate to project directory
cd /path/to/vlstao

# Start infrastructure
./scripts/deploy-tor.sh start

# Wait 60 seconds for Tor to generate hostname
sleep 60

# Get the .onion address
./scripts/deploy-tor.sh get-address
```

You should see:
```
========================================
✓ Tor Hidden Service Active
========================================
Address: http://xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.onion
========================================
```

## 3. Deploy (Windows)

```powershell
# Navigate to project directory
cd C:\path\to\vlstao

# Start infrastructure
.\scripts\deploy-tor.ps1 -Action Start

# Wait 60 seconds
Start-Sleep -Seconds 60

# Get address
.\scripts\deploy-tor.ps1 -Action GetAddress
```

## 4. Test with Tor Browser

1. Download [Tor Browser](https://www.torproject.org/download/)
2. Install and launch
3. Wait for "Connected" status
4. Paste the .onion address into address bar
5. Press Enter
6. Cards Directory should load

Troubleshooting:
- Tor not fully connected? Wait until you see "Connected to Tor"
- Can't load page? Check address is correct from step 2 above
- Getting 502 error? App may not be ready yet, try refreshing

## 5. Manage Services

```bash
# Check status
./scripts/deploy-tor.sh status

# View logs
./scripts/deploy-tor.sh logs

# Restart services
./scripts/deploy-tor.sh restart

# Stop services
./scripts/deploy-tor.sh stop
```

## 6. Verify Everything Works

Checklist:
- [ ] Services started successfully (status shows all "Up")
- [ ] Address file created (check `tor-config/hostname`)
- [ ] Address contains 56 characters + ".onion"
- [ ] Can access via Tor Browser without errors
- [ ] Can navigate to /cards/families, /cards/issuers
- [ ] Can add cards to collection
- [ ] No errors in browser console (F12)

## 7. Update Application

The `/cards` route on your main website (Vercel/Netlify) will now show the access page.

The page fetches the .onion address from `/api/cards/tor-config` and displays it.

No additional changes needed to the main website if using Vercel/Netlify.

## 8. Configuration

The .onion address is automatically saved to `.env`:

```bash
CARDS_ONION_HOST=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.onion
```

This variable is used by:
- The app to detect Tor vs normal requests
- The access page API to show the correct address
- Deployment scripts for verification

## 9. Next Steps

**For Production:**
- Read `TOR_DEPLOYMENT.md` for scaling/security considerations
- Read `TOR_TESTING.md` for comprehensive testing before production
- Plan for monitoring and backups
- Configure firewall rules

**For Development:**
- Modify `docker-compose.tor.yml` for your environment
- Check `TOR_TESTING.md` for testing procedures
- Use `docker-compose.local-test.yml` for local testing

**For Users:**
- Share the .onion address privately
- Document it for reference
- Provide instructions on accessing via Tor Browser

## Common Issues

| Issue | Solution |
|-------|----------|
| "Address not found" in tor-config/ | Services still starting. Wait 60+ seconds and try again. |
| "502 Bad Gateway" in Tor Browser | App or proxy not healthy. Check: `./scripts/deploy-tor.sh logs` |
| Services won't start | Check ports 80, 9050, 9051 not in use. Check Docker space. |
| Tor bootstrap fails | Check internet connection. May need Tor bridge configuration. |
| .env not updated | Run `./scripts/deploy-tor.sh get-address` again. |

## Example Workflow

```bash
# 1. Project setup
git clone https://github.com/vlstao/vlstao.git
cd vlstao

# 2. Deploy infrastructure
./scripts/deploy-tor.sh start

# 3. Wait for Tor
sleep 60

# 4. Get address
./scripts/deploy-tor.sh get-address
# Output: Address: http://xxxxx.onion

# 5. Test
# Open Tor Browser, navigate to xxxxx.onion

# 6. Verify status
./scripts/deploy-tor.sh status

# 7. Keep logs running (separate terminal)
./scripts/deploy-tor.sh logs

# 8. When done
./scripts/deploy-tor.sh stop
```

## Documentation Map

- **Quick setup**: This file (QUICK_START_TOR.md)
- **Detailed deployment**: TOR_DEPLOYMENT.md
- **Testing procedures**: TOR_TESTING.md
- **Implementation details**: IMPLEMENTATION_SUMMARY.md
- **User guide**: TOR_README.md
- **Code changes**: server.mjs lines 27-28, 251-277

## Support

**Something not working?**

1. Check logs: `./scripts/deploy-tor.sh logs`
2. Verify status: `./scripts/deploy-tor.sh status`
3. Review troubleshooting in TOR_DEPLOYMENT.md
4. Check if ports 80, 9050, 9051 are available
5. Ensure Docker has sufficient resources

**All else fails:**

```bash
# Clean stop and start fresh
./scripts/deploy-tor.sh stop
docker-compose -f docker-compose.tor.yml down

# Remove data and restart (warning: loses .onion address)
docker-compose -f docker-compose.tor.yml down -v
./scripts/deploy-tor.sh start
sleep 60
./scripts/deploy-tor.sh get-address
```

---

**That's it!** Your Cards Directory is now accessible via Tor. 🧅

For detailed information, see the other documentation files.
