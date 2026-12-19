# Kindle Writer

**A distraction-free Google Docs writing terminal for jailbroken Kindle e-readers.**

Turn an E Ink Kindle and a physical keyboard into a dedicated writing device. Kindle Writer opens from the Kindle library, displays a minimal document editor, and syncs text with Google Docs in a folder you control.

<img src="assets/kindle-writer-cover.png" alt="Kindle Writer library launcher cover" width="180">

## Features

- Physical Bluetooth keyboard input without an on-screen keyboard.
- Open, create, rename and trash Google Docs from the Kindle.
- Save explicitly or let edits autosave after a short pause.
- Edit plain text while preserving Google Docs formatting outside the changed text range.
- Detect conflicting revisions instead of silently overwriting edits from another device.
- Retain local cached drafts when offline, with recovery copies on conflicting refreshes.
- A minimal monochrome interface, solid cursor, undo/redo and keyboard selection.
- Relative sync timestamps, manual refresh, and a library launcher with custom cover art.
- Portrait and landscape writing modes, adjustable text size, and a direct return to the Kindle library.
- Filtering of stray Bluetooth modifier-key characters without disabling capitalization or shortcuts.
- A toggleable, live word count centered between refresh and sync timestamps; visibility is remembered.
- Keyboard-triggered inactivity resets for compatible firmware, with normal sleep when idle.
- An optional, reversible remedy for KindleOS intercepting Shift+C and Shift+X.

## Compatibility

| Kindle | Firmware | Validation |
| --- | --- | --- |
| Paperwhite (10th generation / PW4) | 5.18.1 | Editor and Google Docs sync tested; native Shift+C/X remapping verified on device |
| Kindle Basic (8th generation / KT3) | 5.14.1 | Public 1.0.0 fresh install and Google Docs authentication tested; new system remapping not yet physically verified |
| Other models / firmware | — | Untested |

Both tested devices are ARMv7 with a working Bluetooth keyboard, jailbreak, Mesquite/WAF, and root scriptlet support. The 1.2.0 release has passed offline regression tests. Native shortcut remapping has been verified on PW4 but the complete upgrade and all features have not been independently tested on both devices. The normal installer never remaps system shortcuts. Volume-knob support depends on whether the firmware forwards media-key events to the editor.

Kindle Writer does not jailbreak the device or install Bluetooth drivers.

## Get started

1. Check the [installation guide](docs/INSTALL.md) and verify the prerequisites.
2. Set up your own Google Apps Script deployment and designated Drive writing folder.
3. Download and extract the release, create your private `config` file, and supply a compatible HTTP helper if necessary.
4. Copy the folder and the provided installation scriptlet to your Kindle over USB. **No SSH is required** if root scriptlets work on your device.
5. Run the installer with Wi-Fi connected, reboot, and open Kindle Writer from the library.

Already installed? Follow the [upgrade instructions](docs/INSTALL.md#upgrading-an-existing-installation) instead. Existing Google Docs deployments, credentials, and local drafts are kept. The fresh installer refuses to overwrite an installed copy.

If Shift+C or Shift+X opens/closes the native toolbar instead of typing, see the [optional system shortcut fix](docs/INSTALL.md#optional-fix-native-shiftc-and-shiftx-shortcuts). This is a system-wide configuration change, not a standard installation step.

## How it works

```text
Physical keyboard
       |
Kindle Writer (ES5 HTML/CSS/JS in Mesquite)
       |
Local HTTP bridge (127.0.0.1 only)
       |
HTTPS + private token
       |
Your Google Apps Script
       |
Your designated Google Drive folder
```

No project-hosted service, third-party cloud endpoint, API key shared between users, or separate computer is needed during normal use. The Apps Script deploys under an account you control. It uses Google's advanced Docs API rather than rendering the Google Docs website on the Kindle.

## Important limitations

- This is a **plain-text editor**, not a full Google Docs client. It does not display rich formatting or provide collaborative live editing.
- A save replaces one contiguous changed region. Formatting inside that region can change or inherit nearby formatting. Formatting elsewhere is not intentionally replaced.
- Use simple, single-tab documents with ordinary paragraphs; tables, images, embedded elements, and complex structures are not supported. Do not rely on this for multi-tab documents or complex layouts. Keep originals backed up.
- Lists display the 50 most recently modified documents. Text is limited to 99,999 editable UTF-16 code units.
- Offline caches are local to the Kindle and limited by its WebKit storage quota. They are a recovery aid, not a backup guarantee.
- The app uses explicit revision checks rather than automatic merging. For conflicting edits, preserve local text and refresh carefully.
- Root access and device modifications have risks. Test with disposable documents first; do not manually overwrite Kindle system files, disable TLS validation, or assume compatibility on another model. The optional shortcut script modifies one narrowly matched system configuration with a backup and separate restore process.

## Project layout

| Path | Purpose |
| --- | --- |
| `frontend/` | E Ink editor, HTML/CSS/ES5 JavaScript, WAF configuration |
| `bridge/` | Loopback-only HTTP/CGI bridge and library launcher |
| `backend/Code.gs` | Google Apps Script web API |
| `assets/` | Original launcher cover |
| `install.sh` / `update.sh` | Fresh installation and existing-install upgrade |
| `scriptlets/` | Compatibility check, installation, upgrade, and optional shortcut fix/restore scriptlets |
| `config.example` | Placeholder-only private configuration template |
| `docs/` | Setup, usage and security notes |
| `tests/` | Offline regression tests |

## Development and support

Run the [tests](tests/README.md) from the repository root. No Google account or actual Kindle is needed for the mock tests.

If reporting a bug, include Kindle model, firmware, installation stage and reproducible steps. Never attach your private configuration, document text, deployment URL, API token, bridge key, or app-registry backup.

## Credits and licensing

Kindle Writer's original source is released under the [MIT License](LICENSE).

This independent community project builds on existing Kindle tooling:

- [Kindle HID Passthrough](https://github.com/zampierilucas/kindle-hid-passthrough) for compatible physical keyboards.
- [Penguins' Kindle Wiki — Illusion guide](https://github.com/penguins184/Penguins-Kindle-Wiki/blob/main/Illusion-Guide.md) and Kindle Mesquite/WAF research for the app framework and registration approach.
- [BusyBox](https://busybox.net/) for the optional local HTTP server.
- [Google Apps Script](https://developers.google.com/apps-script) and [Advanced Docs service](https://developers.google.com/apps-script/advanced/docs) for document access.

The jailbreak, optional BusyBox binary, firmware and Bluetooth tools are not bundled. They remain subject to their own licenses. Kindle and Google Docs are product names of their respective owners; this project is not affiliated with or endorsed by Amazon or Google.
