#!/bin/sh
# Name: Install Kindle Writer
# Author: Kindle Writer
# DontUseFBInk

# Run the documented public fresh installer and capture its progress.
# The user's choice to run this scriptlet authorizes the single WAF registry entry.
umask 077
SRC=/mnt/us/kindle-writer-public
REPORT=/mnt/us/kindle-writer-install.txt

{
    echo "Kindle Writer fresh install"
    echo "Architecture: $(uname -m)"
    echo "Kernel: $(uname -r)"
    echo
    if [ ! -f "$SRC/install.sh" ]; then
        echo "ERROR: Copy the complete kindle-writer-public folder to the USB root."
        exit 1
    fi
    if [ ! -f "$SRC/config" ]; then
        echo "ERROR: Create the private config file in kindle-writer-public (see docs/INSTALL.md)."
        exit 1
    fi
    if ! busybox --list 2>/dev/null | grep -qx httpd && [ ! -s "$SRC/busybox-writer" ]; then
        echo "ERROR: Provide a trusted compatible busybox-writer helper (see docs/INSTALL.md)."
        exit 1
    fi
    # Registry backup and API checks are provided by the public installer.
    # Do not print config, keys, or API responses in this report.
    sh "$SRC/install.sh" --register
    status=$?
    echo
    if [ "$status" -eq 0 ]; then
        echo "INSTALL COMPLETE — reboot the Kindle."
    else
        echo "INSTALL FAILED ($status). Do not retry blindly; check this report."
    fi
    sync
    exit "$status"
} > "$REPORT" 2>&1
