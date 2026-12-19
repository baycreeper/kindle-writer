#!/bin/sh
# Name: Kindle Writer Restore System Shortcuts
# Author: Kindle Writer contributors
# DontUseFBInk

# Restore precisely the backed-up original rc.lua, only if the live
# file still matches our known patched copy. Never undo unrelated edits.
umask 077
REPORT=/mnt/us/kindle-writer-system-shortcut-restore.txt
(
set -eu
CFG=/etc/xdg/awesome/rc.lua
BACKUP=/mnt/us/kindle-writer/system-shortcut-backup
NEXT=
MOUNT_RO=0
REPLACED=0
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
    if [ "$REPLACED" = 1 ] && [ "$VERIFIED" = 0 ]; then
        echo "Attempting rollback of unverified restore."
        if cp -p "$CFG" "$NEXT" && cat "$BACKUP/rc.lua.patched" > "$NEXT" &&
           same "$NEXT" "$BACKUP/rc.lua.patched" && mv -f "$NEXT" "$CFG"; then
            echo "Previous verified config restored."
        else
            echo "WARNING: rollback could not be verified. Do not reboot before verifying result."
        fi
    fi
    [ -z "$NEXT" ] || rm -f "$NEXT"
    if [ "$MOUNT_RO" = 1 ]; then
        sync
        if ! mntroot ro >/dev/null 2>&1 || [ "$(root_mode)" != ro ]; then
            echo "WARNING: could not remount rootfs read-only."
        else
            echo "Rootfs restored to read-only."
        fi
    fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
echo "Kindle Writer restore stock system shortcuts"
[ "$(id -u)" = 0 ] || die "Run from Kindle's root scriptlet launcher."
[ -f "$CFG" ] && [ ! -L "$CFG" ] || die "Expected regular Awesome rc.lua file not found."
[ -s "$BACKUP/rc.lua.original" ] && [ -s "$BACKUP/rc.lua.patched" ] || die "Original and patched backup copies both required."
for util in luac mntroot awk; do command -v "$util" >/dev/null 2>&1 || die "$util unavailable"; done
luac -p "$BACKUP/rc.lua.original" || die "Backup syntax check failed."
luac -p "$BACKUP/rc.lua.patched" || die "Patched backup syntax check failed."
if same "$CFG" "$BACKUP/rc.lua.original"; then
    echo "SUCCESS — original config already present. Reboot if needed."
    exit 0
fi
same "$CFG" "$BACKUP/rc.lua.patched" || die "Live config differs from both known copies. Nothing changed."
case "$(root_mode)" in
    ro) MOUNT_RO=1; mntroot rw >/dev/null 2>&1 || die "Cannot remount rootfs writable.";;
    rw) echo "Rootfs was already writable; leaving its initial mode unchanged.";;
    *) die "Could not determine rootfs mount mode.";;
esac
[ "$(root_mode)" = rw ] || die "Rootfs is not writable."
NEXT="$CFG.kw-restore.$$"
[ ! -e "$NEXT" ] || die "Temporary system file already exists."
cp -p "$CFG" "$NEXT"
cat "$BACKUP/rc.lua.original" > "$NEXT"
same "$NEXT" "$BACKUP/rc.lua.original" || die "Staged original verification failed."
luac -p "$NEXT" || die "Final syntax check failed."
same "$CFG" "$BACKUP/rc.lua.patched" || die "System file changed before replacement."
REPLACED=1
mv -f "$NEXT" "$CFG"
same "$CFG" "$BACKUP/rc.lua.original" || die "Restored config does not match original."
luac -p "$CFG" || die "Restored config syntax check failed."
VERIFIED=1
sync
if [ "$MOUNT_RO" = 1 ]; then
    if ! mntroot ro >/dev/null 2>&1 || [ "$(root_mode)" != ro ]; then
        echo "WARNING: original config restored and verified, but rootfs read-only remount failed."
        die "Check report before rebooting."
    fi
    MOUNT_RO=0
    echo "Rootfs restored to read-only."
fi
echo "SUCCESS — original shortcuts restored. Reboot Kindle."
echo "Original and patched backups retained."
) > "$REPORT" 2>&1
status=$?
if [ "$status" -ne 0 ]; then echo "FAILED ($status). Read report before rebooting." >> "$REPORT"; fi
sync
exit "$status"
