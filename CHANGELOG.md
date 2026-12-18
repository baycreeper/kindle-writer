# Changelog

## 1.1.0

- Confirmed public 1.0.0 fresh installation on Kindle Basic 8th generation (5.14.1); documented it alongside the tested PW4 prototype.
- Added USB-only compatibility check, install and upgrade scriptlets.
- Fixed stray X11 modifier key symbols from Shift, Ctrl, Caps Lock, Alt and Windows keys in both the editor and rename field.
- Added native portrait/landscape switching, including the opposite landscape direction.
- Added persistent editor text sizing via supported volume events and Ctrl+plus/minus/0.
- Added a house button returning to the Kindle library through an authenticated fixed local bridge action.
- Consolidated upgrades while preserving the Google backend, credentials, and local cache.
- Expanded simulated tests. Native media-key delivery and the full consolidated release still need broader hardware testing.

## 1.0.0 — first public release

Derived from the hardware-tested Kindle Writer V3.2 prototype.

- Library launcher and monochrome E Ink editor with physical keyboard input.
- Google Docs list, create, read, revision-aware update, rename and trash.
- Autosave, relative sync timestamps, local draft cache and conflict recovery.
- Per-user Google Apps Script configuration and private loopback bridge.
- Fresh-install script with registry backup, compatibility checks and authenticated list preflight.
- Documentation, original cover, MIT license and simulated regression tests.

The public fresh installer and configurable backend require real-device validation. Existing working V3.2 installs are not modified.
