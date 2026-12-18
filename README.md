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
- Relative sync timestamps; manual refresh; a library launcher with custom cover art.

## Compatibility

| Component | Status |
| --- | --- |
| Kindle Paperwhite (10th generation / PW4), firmware 5.18.1, ARMv7 | V3.2 prototype tested on a real device |
| Bluetooth physical keyboard | Required; must already send keystrokes to KindleOS |
| Kindle scriptlet support, Mesquite/WAF, SQLite and root shell | Required |
| Public 1.0.0 fresh installer | Tested with simulated system tools; **not yet verified on a clean physical Kindle** |
| Other Kindle models and firmware | Experimental / untested |

The public release is derived from the working V3.2 prototype. It keeps its editor and adds a configurable backend and fresh installation procedure. It does not jailbreak your Kindle or install Bluetooth support.

## Get started

1. Read the [installation guide](docs/INSTALL.md) and confirm your Kindle supports the prerequisites.
2. Set up your **own** Google Apps Script deployment and dedicated Drive writing folder.
3. Extract the complete release (or GitHub's **Code → Download ZIP**) and configure its private `config` file.
4. Follow the device installation steps, reboot, and select **Kindle Writer** from the library.

The fresh installer does not overwrite an existing Kindle Writer installation. It creates a single WAF registration after backing up the app registry and testing the local Google Docs connection.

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
- Root access and device modifications have risks. Test with disposable documents first; do not overwrite Kindle system files, disable TLS validation, or assume compatibility on another model.

## Project layout

| Path | Purpose |
| --- | --- |
| `frontend/` | E Ink editor, HTML/CSS/ES5 JavaScript, WAF configuration |
| `bridge/` | Loopback-only HTTP/CGI bridge and library launcher |
| `backend/Code.gs` | Google Apps Script web API |
| `assets/` | Original launcher cover |
| `install.sh` | Fresh-install script |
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
