# Dockerfile for Tor daemon
# Builds a Tor image with necessary configuration

FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    tor \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Create Tor user and directories
RUN mkdir -p /var/lib/tor /var/log/tor /var/run/tor && \
    chown -R debian-tor:debian-tor /var/lib/tor /var/log/tor /var/run/tor && \
    chmod 700 /var/lib/tor /var/log/tor /var/run/tor

# Default torrc location
COPY torrc /etc/tor/torrc

# Set Tor as the main command
ENTRYPOINT ["/usr/bin/tor"]
CMD ["-f", "/etc/tor/torrc"]

# Expose ports
EXPOSE 9050 9051
