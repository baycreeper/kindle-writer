#!/bin/sh
# Start local bridge for the existing WAF; bind ONLY device loopback.
set -eu
ROOT="/mnt/us/kindle-writer"
PORT=17643
URL="http://127.0.0.1:$PORT"
WEB="/tmp/kindle-writer-bridge-www"
# Health file is a public, unprivileged marker. No credentials served here.
healthy() {
    [ "$(curl --noproxy 127.0.0.1 -fsS --max-time 2 "$URL/health.txt" 2>/dev/null || true)" = "KINDLE-WRITER-BRIDGE-V3" ]
}
# CGI lives on /tmp so execution does not depend on USB storage mount flags.
mkdir -p "$WEB/cgi-bin"
chmod 700 "$WEB" "$WEB/cgi-bin"
cp "$ROOT/bridge-api" "$WEB/cgi-bin/api"
chmod 700 "$WEB/cgi-bin/api"
printf '%s\n' 'KINDLE-WRITER-BRIDGE-V3' > "$WEB/health.txt"
: > "$WEB/httpd.conf"
if healthy; then exit 0; fi
# Choose the system applet when available, otherwise the dedicated helper.
# Copy the helper to an executable temporary filesystem after each reboot.
if busybox --list | grep -qx httpd; then
    SERVER="$(command -v busybox)"
else
    BIN="/tmp/kindle-writer-bridge-bin"
    mkdir -p "$BIN"
    chmod 700 "$BIN"
    [ -s "$ROOT/busybox-writer" ] || { echo "Standalone HTTP server missing." >&2; exit 1; }
    cp "$ROOT/busybox-writer" "$BIN/busybox-writer.new.$$"
    chmod 700 "$BIN/busybox-writer.new.$$"
    mv -f "$BIN/busybox-writer.new.$$" "$BIN/busybox-writer"
    SERVER="$BIN/busybox-writer"
    "$SERVER" --list | grep -qx httpd || { echo "Standalone HTTP server failed its applet check." >&2; exit 1; }
fi
# The server is bound strictly to loopback, with an explicit small CGI root.
# Let BusyBox daemonize, so it survives the scriptlet process exiting.
"$SERVER" httpd -p "127.0.0.1:$PORT" -h "$WEB" -c "$WEB/httpd.conf" </dev/null > "$ROOT/bridge.log" 2>&1 || {
    echo "Local bridge did not start. Check $ROOT/bridge.log." >&2
    exit 1
}
sleep 1
if ! healthy; then
    echo "Local bridge did not start (port $PORT). Check $ROOT/bridge.log." >&2
    exit 1
fi
