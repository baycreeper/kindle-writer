# Install Kindle Writer 1.0.0

> The V3.2 prototype works on the Kindle Paperwhite 10th generation (PW4), firmware 5.18.1. This new public fresh installer has been simulated but not run on a clean physical Kindle. Back up and use a spare device where possible. Do not run the installer on an existing Kindle Writer installation.

## 1. Prepare your Kindle

You need:

- A compatible, already jailbroken Kindle with working scriptlet support and Mesquite.
- A root SSH or local terminal session, working Wi-Fi, and USB file transfer.
- A Bluetooth keyboard already able to type on the Kindle (try it in a terminal). [Kindle HID Passthrough](https://github.com/zampierilucas/kindle-hid-passthrough) may help on supported hardware. Follow that project's instructions for your specific model and firmware.
- `curl`, `sqlite3`, `lipc-set-prop`, and BusyBox shell utilities.
- A backup and a known recovery procedure for your specific Kindle. Do not proceed if you cannot recover the device.

In the Kindle root shell, check:

```sh
uname -m
uname -r
command -v curl sqlite3 lipc-set-prop
ls -l /usr/bin/mesquite /var/local/appreg.db
busybox --list | grep -x httpd
```

On the tested PW4, the CPU reports `armv7l`. If `httpd` prints nothing, see step 4. This app does not require remounting the system root filesystem writable.

## 2. Create your own Google backend

Use a dedicated personal Google account for this writer if possible. The web app executes with the deploying account's authorization, not a restricted filesystem sandbox; the code checks the designated folder before accessing documents. A separate account with only the intended writing folder minimizes exposure.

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
2. Set it to **Execute as: Me** (the account dedicated to Kindle Writer).
3. Set access to **Anyone** (including unauthenticated callers, not just users with Google accounts). The Kindle calls this endpoint with its private token instead of browser sign-in. If your Google Workspace policy does not permit this option, use a suitable personal account or stop; do not weaken organizational protections.
4. Click **Deploy**, authorize as required, then copy the **Web app URL** ending in `/exec`. Do not copy the deployment ID by itself or the development/test URL.

See Google's [web app deployment guide](https://developers.google.com/apps-script/guides/web). Web app access allows anonymous requests; the backend's token comparison and folder checks are essential. Read [SECURITY.md](../SECURITY.md).

## 3. Prepare the release folder

1. Download this repository's ZIP from GitHub or the release page and extract it on your computer.
2. Rename the extracted top-level folder to `kindle-writer-public`. Its immediate contents must include `install.sh`, `frontend/`, `bridge/`, `backend/` and `assets/`.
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

For the tested ARMv7 device, a historical upstream 1.31.0 ARMv7 binary was compatible. It is old and not a current security-supported release; use a current compatible build if one works. If you specifically need the previously tested fallback, the upstream [binary directory](https://busybox.net/downloads/binaries/1.31.0-defconfig-multiarch-musl/) includes `busybox-armv7l`. Verify its provenance and architecture before use. Rename your chosen file to `busybox-writer` and put it next to `install.sh` in the extracted release folder.

The installer tests the executable on a temporary filesystem before using it. It copies it to a project-private path and binds HTTP to device loopback only. It does not download or install external software automatically.

## 5. Install

Ensure the Kindle is no longer attached in USB mass-storage mode, is connected to Wi-Fi, and no old Kindle Writer installation exists. From your root Kindle shell:

```sh
sh /mnt/us/kindle-writer-public/install.sh --register
```

This command explicitly authorizes the creation of one registry entry for `com.kindle.writer`. It makes a consistent on-device SQLite backup under `/var/local/`, installs the app under `/mnt/us/kindle-writer`, creates a unique local bridge key, and tests an authenticated list request. Only after a successful connectivity check does it register the app and install its library launcher. It refuses to overwrite an existing app or registry ID.

Expected messages:

```text
App registry backed up on-device.
PASS: authenticated Google Docs list through the localhost bridge.
Kindle Writer 1.0.0 installed. Reboot then launch Kindle Writer from your library.
```

After successful installation, remove the extra `config` copy from the extracted release folder (and any PC copies you do not need), **not** the installed `/mnt/us/kindle-writer/config` file. Do not share the installed credential file. Reboot the Kindle, find **Kindle Writer** in the library, and open it. Scriptlet support must already be installed for the library item to work.

## 6. Verify your installation

Start with a disposable document.

1. Tap the large **+** button; type two sentences with your physical keyboard.
2. Wait for Last Synced to show a successful time. Confirm the text in Google Drive.
3. Tap the title, enter a new name and press Enter. Verify the name on Drive.
4. Edit the document on another device, then tap the writing area and choose **Refresh**.
5. Tap the writing area to reveal **Home**, **Save**, and **Refresh**. Use Home to return to the document list.
6. Test deleting a disposable document. Confirm that it moves to Drive Trash rather than being permanently deleted.
7. Disconnect Wi-Fi, type something in a cached test document, then reconnect and tap **Save**. Confirm the complete text from another device.

See [USAGE.md](USAGE.md) for recovery behavior.

## Troubleshooting

- **No new library launcher:** Confirm scriptlet support, reboot after successful installation, and check that `/mnt/us/documents/KindleWriter.sh` exists. It is not a Kindle ebook or APK.
- **Missing tools / existing installation:** The fresh installer stops rather than making assumptions. Do not delete an old working app. Existing V3.2 users should keep their installation; a migration path is not included in this release.
- **Local bridge fails:** Check Wi-Fi, `/mnt/us/kindle-writer/bridge.log` locally, the helper architecture and CGI support. Do not post unreviewed logs.
- **Backend authentication fails:** Recheck the URL ends in `/exec`, the token matches Script Properties, access allows unauthenticated calls, and `verifySetup` succeeds. Deploy a new version after changing Apps Script source. Never use `curl -k` to bypass TLS certificate checks.
- **Installer fails before registration:** It may leave `/mnt/us/kindle-writer/install.incomplete` and files. If the message explicitly says the registry is unchanged, and this was a new install, reboot (to stop the temporary server) and move the incomplete `kindle-writer` directory to a private backup name before retrying. Do not delete it if it contains any drafts or credentials. Keep the registry backup on the device.
- **Installer fails during/after registry registration:** Stop. Keep the SQLite backup and check the registry with an experienced Kindle maintainer. Do not blindly restore a whole live database or remove unrelated app registrations.
- **Document conflicts:** Refresh only when ready to reconcile your local changes; consult the recovery copy before discarding anything. Google Drive Trash is recoverable subject to Google policy.
- **Keyboard doesn't type / native keyboard reappears:** Ensure HID input is already functioning in KindleOS, not just paired. This application does not provide Bluetooth drivers. Model/firmware differences may affect key events.
- **Unexpected first character:** A transient fullwidth pound sign was observed once on the prototype and could not be reproduced. If it recurs, provide keyboard layout, firmware, and reproduction steps without including private document text.

## Updating

This is the first public release. Back up your documents, local drafts, and your own device configuration before any future update. The included fresh installer intentionally refuses existing installs. To update only the Apps Script, edit your existing project, save it, and choose **Deploy → Manage deployments → Edit → New version → Deploy** so your existing deployment URL remains intact.
