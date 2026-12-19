# Using Kindle Writer

- **New:** Tap + at the top right.
- **Kindle library:** Tap the outlined house beside + to leave the app. This works offline if the local bridge is running.
- **Open:** Tap a document row.
- **Write:** Use the connected physical keyboard. Tap the document to position the custom caret and toggle the toolbar.
- **Rename:** Tap the title, type the new name and press Enter. Escape or Cancel closes the title editor. Rename requires a successful remote request for cloud documents.
- **Save:** Autosave runs shortly after changes. Tap the writing area then **Save** for explicit synchronization, especially after reconnecting.
- **Refresh:** Fetch the latest Google Docs revision. This is not a live collaborative editor.
- **Home:** Tap the writing area and then Home. A dirty document is scheduled for save when possible.
- **Words:** Tap Words in the editor toolbar to show or hide the live word count between the refresh and sync labels. The preference persists across restarts. Counts are whitespace-delimited and may differ slightly from Google Docs.
- **Rotate:** In the editor toolbar, tap Rotate to turn the entire app to landscape; tap Portrait to return.
- **Text size:** Turn the keyboard volume knob up or down if the Kindle forwards its media keys. Alternatively use Ctrl+= (or Ctrl+plus), Ctrl+minus, and Ctrl+0 to reset. The editor saves the text-size preference locally; it does not change Google Docs formatting.
- **Delete:** On the document list, tap Delete and then Confirm. Remote documents go to Drive Trash; local drafts are removed locally.

While typing or using keyboard editing/navigation keys, Kindle Writer sends a rate-limited request to reset the normal inactivity countdown on supported firmware. It does not send a keep-awake heartbeat while you are idle, and does not permanently disable sleep.

Physical keyboard shortcuts: arrows, Home, End, Backspace, Delete; Shift+movement selects; Ctrl+A selects all; Ctrl+C/X/V use the app's internal clipboard; Ctrl+Z/Y undo/redo.

## Conflicts and recovery

If a document changes in Google Docs while a Kindle edit is pending, a revision check prevents the Kindle from blindly overwriting it. The app shows **Conflict - Refresh**. A manual refresh attempts to retain a local recovery copy before adopting the remote text. Open the recovery item from Home and preserve it as a new document or reconcile it manually. Avoid deleting recovery items until you have verified your writing elsewhere.

Local storage can fail, fill up, or be cleared by firmware changes. Check Last Synced before rebooting or relying on a saved copy; the timestamp represents a successful fetch/save, not an independent guarantee of future availability. Offline editing works on cached documents/drafts; uncached documents require a connection.

Modifier keys by themselves should not insert characters. Existing characters and pasted text are not rewritten by the keyboard filter.

If KindleOS intercepts Shift+C/X to control the native toolbar, see the [optional system shortcut fix](INSTALL.md#optional-fix-native-shiftc-and-shiftx-shortcuts).
