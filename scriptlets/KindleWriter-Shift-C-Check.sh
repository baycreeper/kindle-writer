#!/bin/sh
# Name: Kindle Writer Shift C Check
# Author: Kindle Writer contributors
# DontUseFBInk
# Read-only system diagnostics, except writing this local USB report.
# No key logging, no documents, no credentials, no system edits.
umask 077
REPORT=/mnt/us/kindle-writer-shift-c-check.txt
(
echo "Kindle Writer Shift+C diagnostic"
echo "Kernel: $(uname -r)"
echo "Architecture: $(uname -m)"
echo
echo "Window-manager and configuration utilities:"
for command in awesome awesome-client winmgr dbus-send lua luac xmodmap xdotool timeout; do
    path="$(command -v "$command" 2>/dev/null || true)"
    printf '%s: %s\n' "$command" "${path:-not found}"
done
echo
echo "Running display/window-manager processes:"
for proc in /proc/[0-9]*; do
    [ -r "$proc/comm" ] || continue
    IFS= read -r name < "$proc/comm" || continue
    case "$name" in
        awesome|winmgr|Xorg|X|Xvfb|Xfbdev|Xwayland|matchbox-window*)
            printf '%s: ' "$name"
            tr '\000' ' ' < "$proc/cmdline" 2>/dev/null || true
            echo
            ;;
    esac
done
echo
echo "Known Kindle window-manager Lua configuration:"
found=0
scan() {
    [ -f "$1" ] && [ -r "$1" ] || return 0
    printf '\n--- %s ---\n' "$1"
    grep -nE 'chrome_raise|chrome_lower|shift c down|Shift.*"c"|globalkeys[[:space:]]*=|root\.keys' "$1" | head -60
}
for dir in /etc/xdg/awesome /etc/awesome /usr/share/awesome /usr/local/share/awesome; do
    [ -d "$dir" ] || continue
    echo "Found directory: $dir"
    found=1
    for file in "$dir/rc.lua" "$dir/config.lua" "$dir/rc.lua.default"; do
        scan "$file"
    done
    # Examine system Lua files only for the specific chrome shortcut.
    find "$dir" -type f -name '*.lua' 2>/dev/null | while IFS= read -r file; do
        case "$file" in "$dir/rc.lua"|"$dir/config.lua"|"$dir/rc.lua.default") continue;; esac
        if grep -qE 'chrome_raise|shift c down|Shift.*"c"' "$file" 2>/dev/null; then
            scan "$file"
        fi
    done
done
[ "$found" = 1 ] || echo "No known Awesome config directory found."
echo
echo "Writer installed version indicators:"
APP=/mnt/us/kindle-writer/illusion/KindleWriter/script.js
if [ -r "$APP" ]; then
    for marker in 'function shiftedC' 'function recordTypingActivity' 'function updateWordCount'; do
        if grep -Fq "$marker" "$APP"; then echo "$marker: present"; else echo "$marker: absent"; fi
    done
else
    echo "Writer script missing."
fi
echo
echo "CHECK COMPLETE — nothing changed."
) > "$REPORT" 2>&1
sync
