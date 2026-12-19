#!/bin/sh
# Kindle Writer 1.2.0 public release. Fresh installation only.
# Uses the same WAF ID and USB-storage layout as the tested V3.2 prototype.
set -eu
umask 077
SRC="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT="/mnt/us/kindle-writer"
APP="$ROOT/illusion/KindleWriter"
DOCS="/mnt/us/documents"
DB="/var/local/appreg.db"
APP_ID="com.kindle.writer"
LAUNCHER="$DOCS/KindleWriter.sh"
BACKUP="/var/local/kindle-writer-appreg-$(date +%Y%m%d-%H%M%S)-$$.db"

die() { echo "ERROR: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Run from a root Kindle shell."
[ "${1:-}" = "--register" ] || die "Read docs/INSTALL.md, then run sh install.sh --register to explicitly authorize one app-registry entry."
[ -x /usr/bin/mesquite ] || die "Mesquite not available on this Kindle."
[ -f "$DB" ] && [ -d "$DOCS" ] || die "Kindle app registry or Documents directory not found."
for tool in busybox curl sqlite3 lipc-set-prop od sed grep tr; do
    command -v "$tool" >/dev/null 2>&1 || die "Missing required tool: $tool"
done
[ ! -e "$ROOT" ] && [ ! -e "$LAUNCHER" ] || die "Existing Kindle Writer files found. This fresh installer will not overwrite them."
# Validate both schema and namespace before touching the registry.
existing="$(sqlite3 "$DB" "SELECT count(*) FROM handlerIds WHERE handlerId='$APP_ID';")" || die "Could not read app registry."
[ "$existing" = 0 ] || die "App ID already registered. Stop; do not overwrite another installation."
existing="$(sqlite3 "$DB" "SELECT count(*) FROM properties WHERE handlerId='$APP_ID';")" || die "Could not read app properties."
[ "$existing" = 0 ] || die "App properties already exist. Stop."
for f in frontend/index.html frontend/style.css frontend/script.js frontend/config.xml bridge/bridge-api bridge/start-bridge.sh bridge/KindleWriter.sh assets/kindle-writer-cover.png; do
    [ -f "$SRC/$f" ] || die "Extract the complete release first (missing $f)."
done
[ -f "$SRC/config" ] || die "Make a private config from config.example first."
URL="$(sed -n 's/^API_URL=//p' "$SRC/config" | tr -d '\r')"
TOKEN="$(sed -n 's/^API_TOKEN=//p' "$SRC/config" | tr -d '\r')"
printf '%s\n' "$URL" | grep -Eq '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec$' || die "Invalid deployment URL."
case "$URL" in *REPLACE_WITH*|*[!A-Za-z0-9_:/.-]*) die "Set a real deployment URL.";; esac
case "$TOKEN" in ''|*REPLACE_WITH*|*[!A-Za-z0-9_-]*) die "Set a valid private API token.";; esac
[ "${#TOKEN}" -ge 32 ] || die "Private API token is too short."
# Never install an unknown server automatically or replace Kindle's BusyBox.
if ! busybox --list | grep -qx httpd; then
    [ -s "$SRC/busybox-writer" ] || die "No system httpd; obtain a compatible standalone helper as documented."
    TESTBIN="/tmp/kw-helper-test-$$"
    mkdir "$TESTBIN"
    cp "$SRC/busybox-writer" "$TESTBIN/busybox"
    chmod 700 "$TESTBIN/busybox"
    if ! "$TESTBIN/busybox" --list | grep -qx httpd; then
        rm -rf "$TESTBIN"
        die "Standalone helper failed the httpd / architecture test."
    fi
    rm -rf "$TESTBIN"
fi
KEY="$(od -An -tx1 -N 32 /dev/urandom | tr -d ' \n')"
case "$KEY" in ''|*[!a-f0-9]*) die "Could not generate a local bridge key.";; esac
[ "${#KEY}" -eq 64 ] || die "Could not generate a local bridge key."
# Use a consistent SQLite backup, not a copy of a live database.
# The backup remains on private device storage, not USB storage.
[ ! -e "$BACKUP" ] || die "Backup path collision."
sqlite3 "$DB" ".backup '$BACKUP'" || die "App-registry backup failed."
[ -s "$BACKUP" ] || die "App-registry backup is empty."
echo "App registry backed up on-device."

mkdir -p "$APP"
printf '%s\n' 'Installation in progress. Do not launch yet.' > "$ROOT/install.incomplete"
printf 'API_URL=%s\nAPI_TOKEN=%s\n' "$URL" "$TOKEN" > "$ROOT/config"
unset TOKEN
printf '%s\n' "$KEY" > "$ROOT/bridge.key"
printf 'window.KINDLE_WRITER_BRIDGE = {url:"http://127.0.0.1:17643/cgi-bin/api",key:"%s"};\n' "$KEY" > "$APP/bridge-config.js"
for f in index.html style.css script.js config.xml; do cp "$SRC/frontend/$f" "$APP/$f"; done
cp "$SRC/bridge/bridge-api" "$ROOT/bridge-api"
cp "$SRC/bridge/start-bridge.sh" "$ROOT/start-bridge.sh"
cp "$SRC/assets/kindle-writer-cover.png" "$ROOT/kindle-writer-cover.png"
if ! busybox --list | grep -qx httpd; then cp "$SRC/busybox-writer" "$ROOT/busybox-writer"; fi
sh "$ROOT/start-bridge.sh" || die "Local server failed. See installation troubleshooting; registry unchanged."
TEST="$(printf '%s\n%s' "$KEY" '{"action":"list"}' | curl --noproxy 127.0.0.1 -fsS --max-time 75 -H 'Content-Type: text/plain' --data-binary @- http://127.0.0.1:17643/cgi-bin/api)" || die "Local server unreachable; registry unchanged."
printf '%s' "$TEST" | grep -Eq '"success"[[:space:]]*:[[:space:]]*true' || die "Backend authentication/list failed; registry unchanged."
unset TEST KEY
echo "PASS: authenticated Google Docs list through the localhost bridge."
# Register ONLY this project's namespace in a single transaction.
# No root-filesystem remount and no system binary replacement.
sqlite3 "$DB" <<SQL
.bail on
BEGIN IMMEDIATE;
INSERT OR IGNORE INTO interfaces(interface) VALUES('application');
INSERT INTO handlerIds(handlerId) VALUES('$APP_ID');
INSERT INTO properties(handlerId,name,value) VALUES('$APP_ID','lipcId','$APP_ID');
INSERT INTO properties(handlerId,name,value) VALUES('$APP_ID','command','/usr/bin/mesquite -l $APP_ID -c file://$APP/');
INSERT INTO properties(handlerId,name,value) VALUES('$APP_ID','supportedOrientation','ULR');
COMMIT;
SQL
# Only add launcher after registration succeeds.
cp "$SRC/bridge/KindleWriter.sh" "$LAUNCHER"
rm -f "$ROOT/install.incomplete"
sync
echo "Kindle Writer 1.2.0 installed. Reboot then launch Kindle Writer from your library."
echo "Keep your config private; remove the extra config copy from the extracted release folder."
