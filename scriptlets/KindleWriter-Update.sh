#!/bin/sh
# Name: Update Kindle Writer
# Author: Kindle Writer contributors
# DontUseFBInk

umask 077
SRC=/mnt/us/kindle-writer-public
REPORT=/mnt/us/kindle-writer-update.txt
{
    echo "Kindle Writer upgrade"
    echo "Architecture: $(uname -m)"
    echo "Kernel: $(uname -r)"
    echo
    if [ ! -f "$SRC/update.sh" ]; then
        echo "ERROR: Copy the complete 1.2.0 release as kindle-writer-public to USB root."
        exit 1
    fi
    sh "$SRC/update.sh" --upgrade
    status=$?
    echo
    if [ "$status" -eq 0 ]; then
        echo "UPDATE COMPLETE — reboot the Kindle."
    else
        echo "UPDATE FAILED ($status). Check this report."
    fi
    sync
    exit "$status"
} > "$REPORT" 2>&1
