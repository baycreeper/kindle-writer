#!/bin/sh
# Name: Kindle Writer
# Author: Kindle Writer contributors
# Icon: /mnt/us/kindle-writer/kindle-writer-cover.png
# The writing screen is available offline even if the bridge is offline.
sh /mnt/us/kindle-writer/start-bridge.sh || true
lipc-set-prop com.lab126.appmgrd start "app://com.lab126.booklet.home"
sleep 1
lipc-set-prop com.lab126.appmgrd start "app://com.kindle.writer"
