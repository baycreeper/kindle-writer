#!/bin/sh
# Name: Kindle Writer Compatibility Check
# Author: Kindle Writer
# DontUseFBInk

# Read-only device checks; only the report is written to USB storage.
REPORT=/mnt/us/kindle-writer-check.txt
{
    echo "Kindle Writer compatibility check"
    echo "Date: $(date)"
    echo "Architecture: $(uname -m)"
    echo "Kernel: $(uname -r)"
    echo "User ID: $(id -u)"
    echo
    echo "Required tools:"
    for tool in curl sqlite3 lipc-set-prop busybox od sed grep tr; do
        printf '%s: ' "$tool"
        command -v "$tool" || echo "MISSING"
    done
    echo
    echo "Mesquite and app registry:"
    ls -l /usr/bin/mesquite /var/local/appreg.db 2>&1
    echo
    echo "Built-in BusyBox httpd:"
    if busybox --list 2>/dev/null | grep -qx httpd; then
        echo "AVAILABLE"
    else
        echo "NOT AVAILABLE"
    fi
    echo
    echo "Storage:"
    df -h /tmp /mnt/us 2>&1
    echo
    echo "Existing Writer installation:"
    if [ -d /mnt/us/kindle-writer ]; then
        echo "Writer directory exists"
    else
        echo "No Writer directory"
    fi
    if [ -f /var/local/appreg.db ] && command -v sqlite3 >/dev/null 2>&1; then
        echo "Writer registry entries (normally 0 on a fresh device):"
        sqlite3 /var/local/appreg.db "SELECT count(*) FROM handlerIds WHERE handlerId='com.kindle.writer';" 2>&1
    fi
    echo
    echo "CHECK COMPLETE"
} > "$REPORT" 2>&1
sync
