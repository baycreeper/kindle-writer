#!/bin/sh
# Kindle Writer 1.1.0 — upgrade an existing V3.2/1.0.0/1.1.0 installation.
# Preserve backend, private config, bridge key, launcher, cover and local cache.
set -eu
umask 077
SRC="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT="/mnt/us/kindle-writer"
APP="$ROOT/illusion/KindleWriter"
DB="/var/local/appreg.db"
STAMP="$(date +%Y%m%d-%H%M%S)-$$"
STAGE="$ROOT/illusion/.writer-update-$STAMP"
BACKUP="$ROOT/illusion/KindleWriter.backup-$STAMP"
DB_BACKUP="/var/local/kindle-writer-update-appreg-$STAMP.db"
APPLYING=0
DONE=0

die() { echo "ERROR: $*" >&2; exit 1; }
cleanup() {
    if [ "$APPLYING" = 1 ] && [ "$DONE" = 0 ]; then
        echo "Restoring previous UI and bridge files." >&2
        for f in index.html style.css script.js; do
            cp "$BACKUP/$f" "$APP/$f" || echo "WARNING: Could not restore $f." >&2
        done
        cp "$BACKUP/bridge-api" "$ROOT/bridge-api" || echo "WARNING: Could not restore bridge." >&2
    fi
    rm -rf "$STAGE"
}
[ "$(id -u)" = 0 ] || die "Run from a root Kindle shell."
[ "${1:-}" = "--upgrade" ] || die "Read docs/INSTALL.md, then use --upgrade to authorize the update."
[ ! -e "$ROOT/install.incomplete" ] || die "Existing installation is incomplete."
for f in index.html style.css script.js config.xml bridge-config.js; do
    [ -f "$APP/$f" ] || die "Missing installed file: $f"
done
for f in config bridge-api bridge.key start-bridge.sh; do
    [ -s "$ROOT/$f" ] || die "Existing installation is missing $f."
done
grep -Fq 'kindle-writer-v3-cache' "$APP/script.js" || die "Unrecognized existing Kindle Writer editor."
grep -Fq 'Unauthorized local request' "$ROOT/bridge-api" || die "Unrecognized local bridge."
for f in frontend/index.html frontend/style.css frontend/script.js bridge/bridge-api; do
    [ -f "$SRC/$f" ] || die "Extract the complete 1.1.0 release first."
done
[ -f "$DB" ] || die "App registry missing."
command -v sqlite3 >/dev/null 2>&1 || die "SQLite unavailable."
HANDLER="$(sqlite3 "$DB" "SELECT count(*) FROM handlerIds WHERE handlerId='com.kindle.writer';")"
[ "$HANDLER" = 1 ] || die "Expected Kindle Writer registry entry not found."
COMMAND="$(sqlite3 "$DB" "SELECT value FROM properties WHERE handlerId='com.kindle.writer' AND name='command';")"
[ "$COMMAND" = "/usr/bin/mesquite -l com.kindle.writer -c file://$APP/" ] || die "Unexpected application command; registry unchanged."
COUNT="$(sqlite3 "$DB" "SELECT count(*) FROM properties WHERE handlerId='com.kindle.writer' AND name='supportedOrientation';")"
[ "$COUNT" = 0 ] || [ "$COUNT" = 1 ] || die "Unexpected orientation property count."
MODE="$(sqlite3 "$DB" "SELECT value FROM properties WHERE handlerId='com.kindle.writer' AND name='supportedOrientation';")"
case "$MODE" in
    ''|*[!UDLR]*) [ "$COUNT" = 0 ] || die "Unexpected existing orientation property." ;;
esac
NEW_MODE=ULR
case "$MODE" in *D*) NEW_MODE=UDLR;; esac

mkdir "$STAGE"
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
mkdir "$BACKUP"
for f in index.html style.css script.js; do
    cp "$APP/$f" "$BACKUP/$f"
    cp "$SRC/frontend/$f" "$STAGE/$f"
done
cp "$ROOT/bridge-api" "$BACKUP/bridge-api"
cp "$SRC/bridge/bridge-api" "$STAGE/bridge-api"
sh -n "$STAGE/bridge-api" || die "Bridge syntax check failed."
echo "Previous UI and local bridge backed up."

# Allow both landscape orientations; the UI defaults to landscapeRight.
if [ "$MODE" != "$NEW_MODE" ]; then
    [ ! -e "$DB_BACKUP" ] || die "Registry backup path collision."
    sqlite3 "$DB" ".backup '$DB_BACKUP'" || die "Registry backup failed."
    [ -s "$DB_BACKUP" ] || die "Registry backup empty."
    echo "App registry backed up on-device."
    sqlite3 "$DB" <<SQL
.bail on
BEGIN IMMEDIATE;
UPDATE properties SET value='$NEW_MODE' WHERE handlerId='com.kindle.writer' AND name='supportedOrientation';
INSERT INTO properties(handlerId,name,value)
SELECT 'com.kindle.writer','supportedOrientation','$NEW_MODE'
WHERE NOT EXISTS(SELECT 1 FROM properties WHERE handlerId='com.kindle.writer' AND name='supportedOrientation');
COMMIT;
SQL
    [ "$(sqlite3 "$DB" "SELECT value FROM properties WHERE handlerId='com.kindle.writer' AND name='supportedOrientation';")" = "$NEW_MODE" ] || die "Could not confirm orientation update."
fi

APPLYING=1
for f in index.html style.css script.js; do
    mv -f "$STAGE/$f" "$APP/$f"
done
mv -f "$STAGE/bridge-api" "$ROOT/bridge-api"
DONE=1
sync
echo "Kindle Writer 1.1.0 updated. Reboot before launching."
echo "Previous UI and bridge backed up to: $BACKUP"
echo "Existing Google config, cache, launcher, and backend are unchanged."
