# Install Kindle Writer 1.2.0

> The V3.2 prototype was tested on a Kindle Paperwhite 10th generation (PW4), firmware 5.18.1. The public 1.0.0 installer was then successfully run on a Kindle Basic 8th generation (KT3), firmware 5.14.1. The 1.2.0 consolidated installer has passed simulated tests; its optional native Shift+C/X shortcut remapping was verified on PW4 5.18.1. The remapping is not yet physically verified on KT3. Other firmware and models remain untested. Existing users should use the upgrade instructions below, not the fresh installer.

## 1. Prepare your Kindle

You need:

- A compatible, already jailbroken Kindle with Mesquite and root scriptlet support (or root SSH/local terminal access).
- A Bluetooth physical keyboard already able to type in KindleOS. See [Kindle HID Passthrough](https://github.com/zampierilucas/kindle-hid-passthrough) for hardware-specific setup.
- Working Wi-Fi and USB file transfer.
- `curl`, `sqlite3`, `lipc-set-prop`, and BusyBox shell utilities.
- A backup and a known recovery procedure for your Kindle.

**USB-only compatibility check (no SSH):**

1. Copy [`scriptlets/KindleWriter-Check.sh`](../scriptlets/KindleWriter-Check.sh) into the Kindle's existing `documents` directory.
2. Eject the Kindle, launch **Kindle Writer Compatibility Check**, then reconnect via USB.
3. Read `kindle-writer-check.txt` from USB storage. Check for ARMv7, root user ID 0, Mesquite, the registry, the required tools and adequate storage. If the built-in BusyBox `httpd` is missing, see step 4.

Alternatively, from your root Kindle shell:

```sh
uname -m
uname -r
command -v curl sqlite3 lipc-set-prop
ls -l /usr/bin/mesquite /var/local/appreg.db
busybox --list | grep -x httpd
```

The normal application install and upgrade do not require remounting the system root filesystem writable. Only the separately documented optional native shortcut fix does.

## 2. Create your own Google backend

A dedicated personal Google account is the safer option, but a main account can also be used. The web app executes with the deploying account's authorization, not a folder-only OAuth scope; the backend checks the designated folder before accessing existing documents. A separate account with only the intended writing folder minimizes exposure. Read [SECURITY.md](../SECURITY.md) before using a main account.

1. In Google Drive, create a folder named **Kindle Writing**. Open it and copy ONLY the ID after `/folders/` in the browser URL (not its sharing query string). Keep this folder private except for people who should edit those documents.
2. Go to [script.google.com](https://script.google.com/) and create a **New project**. Name it `Kindle Writer`.
3. Copy the complete contents of [backend/Code.gs](../backend/Code.gs) into the default `Code.gs` editor and save.
4. In the sidebar, next to **Services**, click **+**, select **Google Docs API**, and add it with identifier `Docs`. See the [official advanced services instructions](https://developers.google.com/apps-script/guides/services/advanced). If using a standard Cloud project, also enable the Docs API there.
5. Open **Project Settings → Script Properties → Add script property**. Enter the name `KINDLE_FOLDER_ID` and paste your actual folder ID as its value. Save script properties.
6. In the code editor's function selector, select `setupSecret` and click **Run**. Grant the needed permissions for your own project. If an authorization warning appears, verify you are using your own code and account before proceeding.
7. Run `verifySetup` from the function selector to verify access to your folder. It does not expose the token.
8. Back in **Project Settings → Script Properties**, find `KINDLE_API_TOKEN`. Copy its value privately. If the settings screen was already open, reload it. Never share this value.

Deploy:

1. Click **Deploy → New deployment**, choose **Web app**.
2. Set it to **Execute as: Me** (the Google account that owns the script and writing folder).
3. Set access to **Anyone** (including unauthenticated callers, not just users with Google accounts). The Kindle calls this endpoint with its private token instead of browser sign-in. If your Google Workspace policy does not permit this option, use a suitable personal account or stop; do not weaken organizational protections.
4. Click **Deploy**, authorize as required, then copy the **Web app URL** ending in `/exec`. Do not copy the deployment ID by itself or the development/test URL.

See Google's [web app deployment guide](https://developers.google.com/apps-script/guides/web). Web app access allows anonymous requests; the backend's token comparison and folder checks are essential. Read [SECURITY.md](../SECURITY.md).

## 3. Prepare the release folder

1. Download this repository's ZIP from GitHub or the release page and extract it on your computer.
2. Rename the extracted top-level folder to `kindle-writer-public`. Its immediate contents must include `install.sh`, `update.sh`, `frontend/`, `bridge/`, `backend/`, `scriptlets/` and `assets/`.
3. Copy `config.example` in that folder to a new file literally named `config` (no `.txt` extension). Use a plain-text editor to insert your own web app URL and token:

```text
API_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
API_TOKEN=YOUR_PRIVATE_TOKEN
```

Do not surround values with quotes. Do not paste real credentials into GitHub, an issue, a shared screenshot, or a command transcript. The supplied example does not work until you replace both placeholders.

4. Copy the complete `kindle-writer-public` folder to the Kindle USB storage root, so it is accessible at `/mnt/us/kindle-writer-public` from the shell. Eject the Kindle cleanly.

## 4. Provide a local HTTP server if needed

If the built-in BusyBox includes `httpd`, **skip this step**.

The bridge needs a compatible standalone, statically linked BusyBox with the `httpd` applet and CGI support. Obtain it from a reputable upstream build for your architecture. Prefer a current compatible build from [BusyBox](https://busybox.net/) or build it from maintained source. The Kindle firmware's BusyBox must not be replaced.

Both tested Kindle models use ARMv7. A working `busybox-writer` helper may be copied from another trusted Kindle installation on compatible architecture; copy only the helper, never its private configuration or keys. A historical upstream 1.31.0 ARMv7 binary was compatible on the prototype. It is old and not a current security-supported release; use a current compatible build if one works. If you specifically need the previously tested fallback, the upstream [binary directory](https://busybox.net/downloads/binaries/1.31.0-defconfig-multiarch-musl/) includes `busybox-armv7l`. Verify its provenance and architecture before use. Rename your chosen file to `busybox-writer` and put it next to `install.sh` in the extracted release folder.

The installer tests the executable on a temporary filesystem before using it. It copies it to a project-private path and binds HTTP to device loopback only. It does not download or install external software automatically.

## 5. Install

**Connect the Kindle to Wi-Fi before running the installer.** This is required for the authenticated Google Docs preflight.

### USB-only (recommended when you do not have SSH)

1. Copy the full `kindle-writer-public` folder to the Kindle USB root, including your private `config` and `busybox-writer` if required.
2. Copy [`scriptlets/KindleWriter-Install.sh`](../scriptlets/KindleWriter-Install.sh) to the Kindle's existing `documents` folder.
3. Safely eject, connect to Wi-Fi, then launch **Install Kindle Writer** from the Kindle library.
4. Reconnect via USB and open `kindle-writer-install.txt`. Look for `INSTALL COMPLETE`. If it fails, read the report before retrying.
5. Reboot and open **Kindle Writer** from the library.

For root SSH or terminal access, the equivalent command is:

```sh
sh /mnt/us/kindle-writer-public/install.sh --register
```

The installer creates one registry entry for `com.kindle.writer` after backing up the registry and verifying an authenticated list request. It refuses to overwrite an existing installation. Successful reports include:

```text
App registry backed up on-device.
PASS: authenticated Google Docs list through the localhost bridge.
Kindle Writer 1.2.0 installed. Reboot then launch Kindle Writer from your library.
```

After success, remove the staging copy of `config` in `kindle-writer-public` from your Kindle and any PC copies you do not need. **Keep** the installed `/mnt/us/kindle-writer/config`. Never publish the private config or generated bridge key.

## 6. Verify your installation

Start with a disposable document.

1. Tap the large **+** button; type two sentences with your physical keyboard.
2. Wait for Last Synced to show a successful time. Confirm the text in Google Drive.
3. Tap the title, enter a new name and press Enter. Verify the name on Drive.
4. Edit the document on another device, then tap the writing area and choose **Refresh**.
5. Tap the writing area to reveal **Home**, **Save**, **Refresh**, **Rotate**, and **Words**. Use Home to return to the document list. Tap the house icon to return to the Kindle library. Test Rotate, the live Words toggle, and font sizing (Ctrl+plus/minus; volume knob if recognized). Test uppercase C/X, and verify that typing across your usual idle timeout keeps the device awake while stopping typing permits normal sleep; firmware support varies.
6. Test deleting a disposable document. Confirm that it moves to Drive Trash rather than being permanently deleted.
7. Disconnect Wi-Fi, type something in a cached test document, then reconnect and tap **Save**. Confirm the complete text from another device.

See [USAGE.md](USAGE.md) for recovery behavior.

## Troubleshooting

- **No new library launcher:** Confirm scriptlet support, reboot after successful installation, and check that `/mnt/us/documents/KindleWriter.sh` exists. It is not a Kindle ebook or APK.
- **Missing tools / existing installation:** The fresh installer stops rather than making assumptions. Do not delete an old working app. Use the upgrade procedure below for existing V3.2 or 1.0.0 installations.
- **Local bridge fails:** Check Wi-Fi, `/mnt/us/kindle-writer/bridge.log` locally, the helper architecture and CGI support. Do not post unreviewed logs.
- **Backend authentication fails:** Recheck the URL ends in `/exec`, the token matches Script Properties, access allows unauthenticated calls, and `verifySetup` succeeds. Deploy a new version after changing Apps Script source. Never use `curl -k` to bypass TLS certificate checks.
- **Installer fails before registration:** It may leave `/mnt/us/kindle-writer/install.incomplete` and files. If the message explicitly says the registry is unchanged, and this was a new install, reboot (to stop the temporary server) and move the incomplete `kindle-writer` directory to a private backup name before retrying. Do not delete it if it contains any drafts or credentials. Keep the registry backup on the device.
- **Installer fails during/after registry registration:** Stop. Keep the SQLite backup and check the registry with an experienced Kindle maintainer. Do not blindly restore a whole live database or remove unrelated app registrations.
- **Document conflicts:** Refresh only when ready to reconcile your local changes; consult the recovery copy before discarding anything. Google Drive Trash is recoverable subject to Google policy.
- **Keyboard doesn't type / native keyboard reappears:** Ensure HID input is already functioning in KindleOS, not just paired. This application does not provide Bluetooth drivers. Model/firmware differences may affect key events.
- **Unexpected modifier characters:** 1.1.0 filters stray X11 modifier keysyms. If it recurs, report the key, firmware, and keyboard layout without including private document text.
- **Shift+C or Shift+X opens/closes a native toolbar:** Some KindleOS firmware grabs these combinations before JavaScript sees them. See the optional native shortcut fix below; do not modify system files by hand.
- **Sleep while typing:** 1.2.0 sends a fixed local authenticated timer reset at most once every 15 seconds while typing or navigating with the keyboard. If your firmware ignores that property, normal sleep behavior remains; do not rely on the feature until you have physically tested it.
- **Volume knob has no effect:** Native media keys may be intercepted by the firmware. Use Ctrl+= / Ctrl+minus / Ctrl+0 instead.
- **Rotation does not work:** Native WAF orientation support varies by firmware. Report the Kindle model and firmware; do not change unrelated system orientation settings.

## Upgrading an existing installation

The 1.2.0 upgrade supports the working V3.2 prototype and public 1.0.0/1.1.0 layouts, as well as reapplying 1.2.0. Sync or back up unsaved drafts first.

1. Download the new release and extract it as `kindle-writer-public` at the Kindle USB root. No new private config or HTTP helper is needed in this staging folder.
2. Copy [`scriptlets/KindleWriter-Update.sh`](../scriptlets/KindleWriter-Update.sh) into the Kindle's `documents` folder.
3. Eject and launch **Update Kindle Writer**. Check `kindle-writer-update.txt` for `UPDATE COMPLETE`, then reboot.
4. Check the house button, rotation, and editor features.

Alternatively, from a root shell:

```sh
sh /mnt/us/kindle-writer-public/update.sh --upgrade
```

The upgrade backs up the existing UI and local bridge; it modifies only the writer's registry orientation mask if needed. It never remaps system shortcuts. It preserves the installed Google credentials, bridge key, launcher, WebKit cache and backend. Legacy plain or quoted config values are read as literal data, never sourced as shell code. No Google Apps Script redeployment is required if the existing backend already works.

To update the Apps Script independently in the future, edit your existing project, save it, and use **Deploy → Manage deployments → Edit → New version → Deploy** to retain the deployment URL.


## Optional fix: native Shift+C and Shift+X shortcuts

**Do not run the system fix unless you actually encounter this issue and accept a system-wide change.** On some Kindle firmware, the Awesome window manager intercepts Shift+C to raise the built-in toolbar and Shift+X to lower it. The app cannot intercept a key that KindleOS has already consumed. The guarded remapping was verified on Paperwhite 10th generation (PW4), firmware 5.18.1; it is not yet physically verified on Kindle Basic 8th generation (KT3), firmware 5.14.1. Other layouts are untested.

The optional fix remaps those two native actions to **Ctrl+Alt+Shift+C** and **Ctrl+Alt+Shift+X**, freeing uppercase C and X for normal typing system-wide. It does not disable the chrome actions. It edits only the known matching bindings in `/etc/xdg/awesome/rc.lua`, validates the Lua syntax, creates original and patched backups in `/mnt/us/kindle-writer/system-shortcut-backup`, and restores the initial root filesystem mount mode. An unrecognized configuration causes the script to stop. Because this changes a system file, have a recovery method and adequate battery before proceeding.

1. Save and sync your documents. First use the normal install/upgrade above.
2. Optionally copy [KindleWriter-Shift-C-Check.sh](../scriptlets/KindleWriter-Shift-C-Check.sh) into `documents`, launch it, and check `kindle-writer-shift-c-check.txt` for the two native bindings. It is read-only apart from the report; it does not log typing.
3. Copy [KindleWriter-System-Shortcut-Fix.sh](../scriptlets/KindleWriter-System-Shortcut-Fix.sh) and [KindleWriter-Restore-System-Shortcuts.sh](../scriptlets/KindleWriter-Restore-System-Shortcuts.sh) into `documents`.
4. Eject USB, then launch **Kindle Writer System Shortcut Fix**. Read `kindle-writer-system-shortcut-fix.txt`; only reboot after a successful, verified report. If the report says `FAILED`, stop and review it before rebooting.
5. Reboot and test Shift+C/X in the editor. No reinstallation or Google account change is needed.

To undo the change, launch **Kindle Writer Restore System Shortcuts**, check `kindle-writer-system-shortcut-restore.txt` for success, and reboot. The restore script refuses to overwrite system configuration that has changed in other ways. Keep both backup files; the recovery scriptlet requires a working scriptlet launcher. If the device cannot start normally, follow your device-specific recovery procedure.

The release may also provide a single-file all-in-one updater for known previous Kindle Writer installations, including the optional system remap. Use it only if you accept the system-wide shortcut change. If its report indicates a partial update, review the system report and do not retry blindly. Normal installation/upgrade remains the recommended path for everyone else.
