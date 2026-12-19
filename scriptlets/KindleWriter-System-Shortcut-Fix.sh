#!/bin/sh
# Name: Kindle Writer System Shortcut Fix
# Author: Kindle Writer contributors
# DontUseFBInk

# Explicit opt-in system-wide fix: remap only the two verified stock
# Shift+C / Shift+X chrome shortcuts to Ctrl+Alt+Shift+C / X.
# Read/validate/backup first, atomically replace one Lua config, and
# restore rootfs's previous mount mode. No apps or credentials changed.
umask 077
REPORT=/mnt/us/kindle-writer-system-shortcut-fix.txt
(
set -eu
CFG=/etc/xdg/awesome/rc.lua
BACKUP=/mnt/us/kindle-writer/system-shortcut-backup
STAGE=
NEXT=
MOUNT_RO=0
APPLIED=0
VERIFIED=0
die() { echo "ERROR: $*"; exit 1; }
same() {
    if command -v cmp >/dev/null 2>&1; then cmp -s "$1" "$2"
    else busybox cmp -s "$1" "$2"; fi
}
root_mode() {
    awk '$2=="/" {n=split($4,opts,","); for(i=1;i<=n;i++) if(opts[i]=="ro" || opts[i]=="rw"){mode=opts[i]}} END {print mode}' /proc/mounts
}
cleanup() {
    if [ "$APPLIED" = 1 ] && [ "$VERIFIED" = 0 ]; then
        echo "Attempting rollback of the unverified change."
        if cp -p "$CFG" "$NEXT" && cat "$BACKUP/rc.lua.original" > "$NEXT" &&
           same "$NEXT" "$BACKUP/rc.lua.original" && mv -f "$NEXT" "$CFG"; then
            echo "Original system configuration restored."
        else
            echo "WARNING: rollback could not be verified. Save report; do not reboot before restoration."
        fi
    fi
    [ -z "$NEXT" ] || rm -f "$NEXT"
    [ -z "$STAGE" ] || rm -rf "$STAGE"
    if [ "$MOUNT_RO" = 1 ]; then
        sync
        if ! mntroot ro >/dev/null 2>&1 || [ "$(root_mode)" != ro ]; then
            echo "WARNING: could not remount rootfs read-only. System configuration status above; reboot after verifying SUCCESS."
        else
            echo "Rootfs restored to read-only."
        fi
    fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
echo "Kindle Writer system shortcut fix"
[ "$(id -u)" = 0 ] || die "Run from Kindle's root scriptlet launcher."
[ -f "$CFG" ] && [ ! -L "$CFG" ] || die "Expected regular Awesome rc.lua file not found."
[ -d /mnt/us/kindle-writer ] || die "Kindle Writer directory not found."
for util in luac mntroot awk mktemp; do command -v "$util" >/dev/null 2>&1 || die "$util unavailable"; done
if [ -d "$BACKUP" ]; then
    [ -s "$BACKUP/rc.lua.original" ] && [ -s "$BACKUP/rc.lua.patched" ] || die "Incomplete backup; refusing to overwrite."
    if same "$CFG" "$BACKUP/rc.lua.patched"; then
        echo "SUCCESS — remapping already installed. Restart Kindle if not already restarted."
        exit 0
    fi
    same "$CFG" "$BACKUP/rc.lua.original" || die "System configuration has changed since the backup. Nothing changed."
fi
STAGE="$(mktemp -d /tmp/kw-shortcuts.XXXXXX)"
cp "$CFG" "$STAGE/original"
# Exact known stock line patterns. Accept only the two verified actions.
C='^[[:space:]]*awful[.]key[(][{][[:space:]]*"Shift",[[:space:]]*[}],[[:space:]]*"c",[[:space:]]*function[(][)][[:space:]]*log[(]"shift c down"[)][[:space:]]*end,[[:space:]]*chrome_raise[)],?[[:space:]]*$'
X='^[[:space:]]*awful[.]key[(][{][[:space:]]*"Shift",[[:space:]]*[}],[[:space:]]*"x",[[:space:]]*function[(][)][[:space:]]*log[(]"shift x down"[)][[:space:]]*end,[[:space:]]*chrome_lower[)],?[[:space:]]*$'
[ "$(grep -Ec "$C" "$STAGE/original" || true)" = 1 ] || die "Expected exactly one stock Shift+C definition."
[ "$(grep -Ec "$X" "$STAGE/original" || true)" = 1 ] || die "Expected exactly one stock Shift+X definition."
# Refuse a possible existing Ctrl+Alt+Shift+C/X key collision.
if awk '/awful[.]key/ && /"Shift"/ && /"Control"/ && /"Mod1"/ && /"c"|"x"/ {found=1} END{exit !found}' "$STAGE/original"; then
    die "Possible existing Ctrl+Alt+Shift+C/X binding."
fi
awk -v c="$C" -v x="$X" '
$0 ~ c || $0 ~ x {
    sub(/[{][[:space:]]*"Shift",[[:space:]]*[}]/, "{ \"Shift\", \"Control\", \"Mod1\" }")
    changed++
}
{print}
END {if (changed != 2) exit 1}
' "$STAGE/original" > "$STAGE/patched" || die "Could not generate exactly two changed bindings."
luac -p "$STAGE/original" || die "Original configuration syntax check failed."
luac -p "$STAGE/patched" || die "Proposed configuration syntax check failed."
# Independent check: every other line must match exactly, and both
# target lines must be precisely the modifier substitution.
awk -v c="$C" -v x="$X" '
NR==FNR {old[NR]=$0; n=NR; next}
{
  i=FNR
  if(i>n){bad=1; next}
  expected=old[i]
  if(expected ~ c || expected ~ x) {
    sub(/[{][[:space:]]*"Shift",[[:space:]]*[}]/, "{ \"Shift\", \"Control\", \"Mod1\" }", expected)
    changed++
  }
  if($0!=expected) bad=1
}
END {if(FNR!=n || changed!=2 || bad) exit 1}
' "$STAGE/original" "$STAGE/patched" || die "Difference verification failed."

if [ ! -d "$BACKUP" ]; then
    mkdir "$BACKUP"
    cp "$STAGE/original" "$BACKUP/rc.lua.original"
    cp "$STAGE/patched" "$BACKUP/rc.lua.patched"
else
    same "$STAGE/original" "$BACKUP/rc.lua.original" || die "Backup original differs."
    same "$STAGE/patched" "$BACKUP/rc.lua.patched" || die "Backup proposed config differs."
fi
same "$STAGE/original" "$BACKUP/rc.lua.original" && same "$STAGE/patched" "$BACKUP/rc.lua.patched" || die "Backup verification failed."
sync
echo "Original and patched versions backed up."
same "$CFG" "$STAGE/original" || die "System file changed while preparing update."
case "$(root_mode)" in
    ro) MOUNT_RO=1; mntroot rw >/dev/null 2>&1 || die "Cannot remount rootfs writable.";;
    rw) echo "Rootfs was already writable; leaving its initial mode unchanged.";;
    *) die "Could not determine rootfs mount mode.";;
esac
[ "$(root_mode)" = rw ] || die "Rootfs is not writable."
NEXT="$CFG.kw-new.$$"
[ ! -e "$NEXT" ] || die "Temporary system file already exists."
cp -p "$CFG" "$NEXT"
cat "$STAGE/patched" > "$NEXT"
same "$NEXT" "$STAGE/patched" || die "Staged system file verification failed."
luac -p "$NEXT" || die "Final syntax check failed."
same "$CFG" "$STAGE/original" || die "System file changed before replacement."
APPLIED=1
mv -f "$NEXT" "$CFG"
same "$CFG" "$BACKUP/rc.lua.patched" || die "Installed config does not match proposed config."
luac -p "$CFG" || die "Installed syntax check failed."
VERIFIED=1
sync
if [ "$MOUNT_RO" = 1 ]; then
    if ! mntroot ro >/dev/null 2>&1 || [ "$(root_mode)" != ro ]; then
        echo "WARNING: configuration was installed and verified, but rootfs read-only remount failed."
        die "Check report before rebooting."
    fi
    MOUNT_RO=0
    echo "Rootfs restored to read-only."
fi
echo "SUCCESS — reboot Kindle."
echo "Original Shift+C/X now available for typing system-wide."
echo "The old chrome shortcuts have moved to Ctrl+Alt+Shift+C/X."
echo "Backup: $BACKUP/rc.lua.original"
echo "Use Kindle Writer Restore System Shortcuts if necessary."
) > "$REPORT" 2>&1
status=$?
if [ "$status" -ne 0 ]; then echo "FAILED ($status). Read report before rebooting." >> "$REPORT"; fi
sync
exit "$status"
