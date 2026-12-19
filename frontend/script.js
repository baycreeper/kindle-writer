(function () {
    "use strict";

    var home = document.getElementById("home");
    var editor = document.getElementById("editor");
    var titleDisplay = document.getElementById("document-title-display");
    var syncStatus = document.getElementById("sync-status");
    var wordCountButton = document.getElementById("word-count-button");
    var wordCountDisplay = document.getElementById("word-count-display");
    var wordCountVisible = false;
    var lastCountedText = null;
    var WORD_COUNT_KEY = "kindle-writer-word-count-visible";
    var content = document.getElementById("document-content");
    var toolbar = document.getElementById("toolbar");
    var beforeText = document.getElementById("writing-before");
    var selectedText = document.getElementById("writing-selected");
    var afterText = document.getElementById("writing-after");
    var caretBefore = document.getElementById("caret-before");
    var caretAfter = document.getElementById("caret-after");
    var placeholder = document.getElementById("writing-placeholder");
    var homeStatus = document.getElementById("home-status");
    var exitWriterButton = document.getElementById("exit-writer");
    var leavingWriter = false;
    var documentList = document.getElementById("document-list");
    var refreshStatus = document.getElementById("refresh-status");
    var saveStatus = document.getElementById("save-status");
    var rotateButton = document.getElementById("rotate-document");
    var displayNotice = document.getElementById("display-notice");
    var displayNoticeTimer = null;
    var rotationPending = false;
    var fontSize = 20;
    var FONT_SIZE_KEY = "kindle-writer-font-size";

    var renameOverlay = document.getElementById("rename-overlay");
    var renameField = document.getElementById("rename-field");
    var renameBefore = document.getElementById("rename-before");
    var renameSelected = document.getElementById("rename-selected");
    var renameAfter = document.getElementById("rename-after");
    var renameCaretBefore = document.getElementById("rename-caret-before");
    var renameCaretAfter = document.getElementById("rename-caret-after");
    var renameStatus = document.getElementById("rename-status");
    var renameSession = null;

    var editorOpen = false;
    var toolbarVisible = false;
    var currentDraft = null;
    var drafts = [];
    var STORAGE_KEY = "kindle-writer-v3-cache";
    var MAX_TEXT = 99999;
    var listStatus = "Connecting to Google Docs...";
    var listing = false;
    var lastListSerial = 0;
    var cacheWarning = false;
    var cacheTimer = null;
    var removedRemoteIds = {};
    var pendingDelete = null;
    var deleteRequestedAt = 0;

    // A non-editable, focusable DOM element never asks WebKit for a
    // software input method. Capture Bluetooth key events ourselves.
    var writing = "";
    var caret = 0;
    var anchor = 0;
    var preferredColumn = null;
    var undo = [];
    var redo = [];
    var internalClipboard = "";
    var handledKeyDown = false;
    var lastTypingActivity = null;
    var TYPING_ACTIVITY_INTERVAL = 15000;

    var HEADER_HEIGHT = 49;
    var TOOLBAR_HEIGHT = 58;
    var FOOTER_HEIGHT = 34;

    // Close any keyboard left open by another app. We don't focus any
    // editable native input in Kindle Writer.
    function hideNativeKeyboard() {
        try {
            if (window.nativeBridge &&
                typeof window.nativeBridge.hideKb === "function") {
                window.nativeBridge.hideKb();
            }
        } catch (e) {
            // The regular browser preview has no Kindle native bridge.
        }
    }

    function resizeWritingField() {
        if (!editorOpen) {
            return;
        }

        var top = HEADER_HEIGHT +
            (toolbarVisible ? TOOLBAR_HEIGHT : 0);

        var height = editor.clientHeight - top - FOOTER_HEIGHT;

        if (height > 0) {
            content.style.height = height + "px";
        }
    }

    function focusWritingField() {
        if (!editorOpen) {
            return;
        }
        try {
            var target = renameSession ? renameField : content;
            if (document.activeElement !== target) {
                target.focus();
            }
        } catch (e) {
            // Document-level keyboard handlers also work if the
            // focusable element itself cannot be focused.
        }
    }

    function openKeyboardOnlyMode() {
        hideNativeKeyboard();
        focusWritingField();
        // The native close request can finish asynchronously.
        window.setTimeout(function () {
            if (editorOpen) {
                focusWritingField();
                resizeWritingField();
            }
        }, 180);
    }

    function showDisplayNotice(message) {
        if (displayNoticeTimer !== null) {
            window.clearTimeout(displayNoticeTimer);
        }
        displayNotice.textContent = message;
        displayNotice.style.display = "block";
        displayNoticeTimer = window.setTimeout(function () {
            displayNotice.style.display = "none";
            displayNoticeTimer = null;
        }, 1800);
    }

    function landscapeViewport() {
        var root = document.documentElement;
        var width = window.innerWidth || (root && root.clientWidth) || 0;
        var height = window.innerHeight || (root && root.clientHeight) || 0;
        return width > height;
    }

    function updateRotateButton() {
        var target = landscapeViewport() ? "portrait" : "landscape";
        rotateButton.title = "Switch to " + target;
        rotateButton.textContent = target === "portrait" ? "Portrait" : "Rotate";
        if (rotateButton.setAttribute) {
            rotateButton.setAttribute("aria-label", rotateButton.title);
        }
    }

    function displayResized() {
        preferredColumn = null;
        updateRotateButton();
        resizeWritingField();
        if (editorOpen) { keepCaretVisible(); }
    }

    // Use the WAF's own device API. No cloud call, shell command,
    // extra bridge endpoint, or browser fullscreen is involved.
    function requestNativeOrientation(target) {
        var kindle = window.kindle;
        if (!kindle) { return false; }
        var providers = [kindle.device, kindle.dev];
        for (var i = 0; i < providers.length; i++) {
            try {
                if (providers[i] && typeof providers[i].setOrientation === "function" &&
                    providers[i].setOrientation(target) !== false) {
                    return true;
                }
            } catch (e) {
                // Device API names differ among firmware versions.
            }
        }
        return false;
    }

    function toggleOrientation() {
        if (!editorOpen || renameSession || rotationPending) { return; }
        var landscape = !landscapeViewport();
        rememberCurrentDraft();
        persistCache();
        rotationPending = true;
        if (!requestNativeOrientation(landscape ? "landscapeRight" : "portraitUp")) {
            rotationPending = false;
            showDisplayNotice("Screen rotation is unavailable on this firmware.");
            focusWritingField();
            return;
        }
        // A native orientation request finishes asynchronously. The
        // resize listener handles geometry immediately; verify the result.
        window.setTimeout(function () {
            displayResized();
            rotationPending = false;
            if (landscapeViewport() !== landscape) {
                showDisplayNotice("Screen did not rotate. Try again.");
            }
            focusWritingField();
        }, 1600);
        focusWritingField();
    }

    function loadFontSize() {
        try {
            var raw = window.localStorage.getItem(FONT_SIZE_KEY);
            if (raw && /^\d+$/.test(raw)) {
                fontSize = Math.max(14, Math.min(36, Number(raw)));
            }
        } catch (e) {
            // In-memory preference still works when storage is unavailable.
        }
        content.style.fontSize = fontSize + "px";
    }

    function adjustFontSize(delta) {
        fontSize = delta === 0 ? 20 : Math.max(14, Math.min(36, fontSize + delta));
        content.style.fontSize = fontSize + "px";
        preferredColumn = null;
        try { window.localStorage.setItem(FONT_SIZE_KEY, String(fontSize)); } catch (e) {}
        resizeWritingField();
        keepCaretVisible();
        showDisplayNotice("Text size: " + fontSize);
        focusWritingField();
    }

    function isVolumeMute(event, keypress) {
        var key = event.key || "";
        var code = event.keyCode || event.which || 0;
        return /^(AudioVolumeMute|VolumeMute|XF86AudioMute)$/.test(key) ||
            /^(AudioVolumeMute|VolumeMute)$/.test(event.code || "") ||
            code === 0x1008FF12 || event.charCode === 0x1008FF12 ||
            (!keypress && key.length !== 1 && (code === 173 || code === 0xFF12));
    }

    function fontSizeCommand(event, keypress) {
        var key = event.key || "";
        var physical = event.code || "";
        var identifier = event.keyIdentifier || "";
        var code = event.keyCode || event.which || 0;
        var charCode = event.charCode || 0;
        // Standard DOM media key names, Windows virtual-key values on
        // keydown, and full X11 XF86 media keysyms on older Kindles.
        if (/^(AudioVolumeUp|VolumeUp|XF86AudioRaiseVolume)$/.test(key) ||
            /^(AudioVolumeUp|VolumeUp)$/.test(physical) ||
            /^(AudioVolumeUp|VolumeUp|XF86AudioRaiseVolume)$/.test(identifier) ||
            code === 0x1008FF13 || charCode === 0x1008FF13 ||
            (!keypress && key.length !== 1 && (code === 175 || code === 0xFF13))) {
            return 2;
        }
        if (/^(AudioVolumeDown|VolumeDown|XF86AudioLowerVolume)$/.test(key) ||
            /^(AudioVolumeDown|VolumeDown)$/.test(physical) ||
            /^(AudioVolumeDown|VolumeDown|XF86AudioLowerVolume)$/.test(identifier) ||
            code === 0x1008FF11 || charCode === 0x1008FF11 ||
            (!keypress && key.length !== 1 && (code === 174 || code === 0xFF11))) {
            return -2;
        }
        // An ordinary keyboard shortcut provides the same control if
        // KindleOS handles the knob before the event reaches WebKit.
        if (!keypress && (event.ctrlKey || event.metaKey) && !event.altKey) {
            if (key === "+" || key === "=" || code === 187 || code === 107) { return 2; }
            if (key === "-" || key === "_" || code === 189 || code === 109) { return -2; }
            if (key === "0" || code === 48 || code === 96) { return 0; }
        }
        return null;
    }

    // Lightweight, whitespace-delimited local count. No request to Drive.
    // Recount only when the body actually changes and the count is visible.
    function updateWordCount() {
        if (!wordCountVisible || writing === lastCountedText) { return; }
        lastCountedText = writing;
        var matches = writing.match(/\S+/g);
        var count = matches ? matches.length : 0;
        var label = String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
            (count === 1 ? " word" : " words");
        if (wordCountDisplay.textContent !== label) {
            wordCountDisplay.textContent = label;
        }
    }

    function setWordCountVisible(visible) {
        wordCountVisible = Boolean(visible);
        syncStatus.className = wordCountVisible ? "word-count-visible" : "";
        wordCountDisplay.style.display = wordCountVisible ? "block" : "none";
        wordCountButton.className = wordCountVisible ? "active" : "";
        wordCountButton.title = wordCountVisible ? "Hide word count" : "Show word count";
        if (wordCountButton.setAttribute) {
            wordCountButton.setAttribute("aria-pressed", wordCountVisible ? "true" : "false");
        }
        updateWordCount();
    }

    function loadWordCountPreference() {
        var visible = false;
        try { visible = window.localStorage.getItem(WORD_COUNT_KEY) === "true"; } catch (e) {}
        setWordCountVisible(visible);
    }

    function toggleWordCount() {
        if (!editorOpen || renameSession) { return; }
        setWordCountVisible(!wordCountVisible);
        try { window.localStorage.setItem(WORD_COUNT_KEY, String(wordCountVisible)); } catch (e) {}
        focusWritingField();
    }

    function setToolbarVisible(visible) {
        toolbarVisible = Boolean(visible);
        toolbar.style.display = toolbarVisible ? "block" : "none";
        if (toolbarVisible) { updateRotateButton(); }
        editor.className = toolbarVisible ? "toolbar-visible" : "";
        resizeWritingField();
    }

    // Support ordinary clicks and a touchend fallback. Ignore the
    // compatibility click which some touch engines emit after touchend.
    // Only buttons suppress the default action; writing-area taps can
    // position the custom caret and reveal the toolbar.
    function bindTap(element, action, isButton) {
        var lastTouch = 0;
        var startX = 0;
        var startY = 0;
        var startTime = 0;
        var tracking = false;

        element.addEventListener("touchstart", function (event) {
            if (!event.touches || event.touches.length !== 1) {
                tracking = false;
                return;
            }

            tracking = true;
            startX = event.touches[0].clientX;
            startY = event.touches[0].clientY;
            startTime = new Date().getTime();
        }, false);

        element.addEventListener("touchcancel", function () {
            tracking = false;
        }, false);

        element.addEventListener("touchend", function (event) {
            if (!tracking || !event.changedTouches ||
                event.changedTouches.length !== 1) {
                tracking = false;
                return;
            }

            tracking = false;
            var touch = event.changedTouches[0];
            var now = new Date().getTime();

            if (Math.abs(touch.clientX - startX) > 20 ||
                Math.abs(touch.clientY - startY) > 20 ||
                now - startTime > 700) {
                return;
            }

            lastTouch = now;
            if (isButton) {
                event.preventDefault();
                event.stopPropagation();
            }

            action(event, touch);
        }, false);

        element.addEventListener("click", function (event) {
            if (isButton) {
                event.preventDefault();
                event.stopPropagation();
            }

            if (new Date().getTime() - lastTouch < 750) {
                return;
            }

            action(event, event);
        }, false);
    }

    function rememberCurrentDraft() {
        if (currentDraft) {
            currentDraft.text = writing;
            currentDraft.caret = caret;
        }
    }

    function updateHomeStatus() {
        if (pendingDelete) {
            homeStatus.textContent = pendingDelete.id
                ? "Move this Google Doc to Drive Trash? Confirm or Cancel."
                : "Delete this local draft? Confirm or Cancel.";
        } else {
            homeStatus.textContent = listStatus + (cacheWarning ? " | Local storage unavailable" : "");
        }
    }

    function renderDocumentList() {
        var i;
        while (documentList.firstChild) {
            documentList.removeChild(documentList.firstChild);
        }

        if (drafts.length === 0) {
            var empty = document.createElement("p");
            empty.textContent = "Your documents will appear here.";
            documentList.appendChild(empty);
        } else {
            for (i = drafts.length - 1; i >= 0; i--) {
                addDraftRow(drafts[i]);
            }
        }
        updateHomeStatus();
    }

    function makeRowButton(label, className, callback) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = className;
        button.textContent = label;
        bindTap(button, callback, true);
        return button;
    }

    function addDraftRow(draft) {
        var row = document.createElement("div");
        var preview = (draft.text || "").replace(/\s+/g, " ").substr(0, 34);
        var confirming = (pendingDelete === draft);
        var tag = draft.conflict ? " [Conflict]" : (draft.dirty ? " *" : "");
        if (draft.recovery) { tag += " [Local copy]"; }

        row.className = confirming ? "document-row confirming" : "document-row";
        row.appendChild(makeRowButton(draft.title + tag +
            (preview ? " - " + preview : ""),
            "document-open", function () {
                pendingDelete = null;
                openDocument(draft);
            }));
        if (confirming) {
            row.appendChild(makeRowButton("Cancel", "document-cancel", function () {
                pendingDelete = null;
                renderDocumentList();
            }));
        }
        row.appendChild(makeRowButton(confirming ? "Confirm" : "Delete",
            "document-delete", function () {
                if (draft.busy || draft.loading || draft.deleting) {
                    listStatus = "Document is syncing; please wait.";
                    updateHomeStatus();
                    return;
                }
                if (pendingDelete !== draft) {
                    pendingDelete = draft;
                    deleteRequestedAt = new Date().getTime();
                    renderDocumentList();
                } else {
                    if (new Date().getTime() - deleteRequestedAt < 750) { return; }
                    pendingDelete = null;
                    deleteDraft(draft);
                }
            }));
        documentList.appendChild(row);
    }

    function showHome() {
        if (renameSession) { return; }
        if (editorOpen) {
            rememberCurrentDraft();
            persistCache();
            if (currentDraft && currentDraft.dirty && !currentDraft.conflict && !currentDraft.recovery) {
                saveDraft(currentDraft);
            }
        }

        editorOpen = false;
        displayNotice.style.display = "none";

        // Explicit display styles work even on WebKit versions that
        // don't reliably implement the HTML hidden property.
        editor.style.display = "none";
        home.style.display = "block";
        setToolbarVisible(false);

        try {
            content.blur();
        } catch (e) {
            // Home navigation must work even if blur is unsupported.
        }

        hideNativeKeyboard();
        pendingDelete = null;
        renderDocumentList();
        currentDraft = null;
        refreshList();
    }

    function showEditor(draft) {
        currentDraft = draft;
        editorOpen = true;

        // Hide the home screen before showing the editor. No overlays.
        home.style.display = "none";
        editor.style.display = "block";

        titleDisplay.textContent = draft.title;
        writing = draft.text;
        caret = typeof draft.caret === "number" ? draft.caret : writing.length;
        anchor = caret;
        preferredColumn = null;
        undo = [];
        redo = [];
        content.scrollTop = 0;

        updateEditorStatus(draft);

        setToolbarVisible(false);
        renderWriting();
        openKeyboardOnlyMode();
    }

    function exitToKindleLibrary() {
        if (editorOpen || leavingWriter) { return; }

        // Home navigation already saved the draft to local storage; flush
        // again so pending offline drafts survive pausing/exiting the WAF.
        persistCache();
        if (cacheWarning) {
            for (var i = 0; i < drafts.length; i++) {
                if (drafts[i].dirty || drafts[i].recovery || !drafts[i].id) {
                    listStatus = "Cannot exit safely: sync your unsaved drafts first.";
                    updateHomeStatus();
                    return;
                }
            }
        }

        leavingWriter = true;
        exitWriterButton.disabled = true;
        hideNativeKeyboard();
        // The local authenticated bridge recognizes precisely this one
        // request. It never sends the command to Google Apps Script.
        api({action: "kindleHome"}, function (result) {
            leavingWriter = false;
            exitWriterButton.disabled = false;
            if (!result.success) {
                listStatus = result.error || "Unable to open Kindle library.";
                updateHomeStatus();
            }
        }, 5000);
    }

    function newDocument() {
        if (editorOpen || leavingWriter) { return; }
        var draft = makeLocalDraft("Untitled Kindle Document", "", false);
        drafts.unshift(draft);
        persistCache();
        pendingDelete = null;
        showEditor(draft);
        saveDraft(draft);
    }

    function toggleToolbar() {
        if (!editorOpen) {
            return;
        }

        setToolbarVisible(!toolbarVisible);
        focusWritingField();
    }

    bindTap(exitWriterButton, exitToKindleLibrary, true);
    bindTap(document.getElementById("new-document"), newDocument, true);

    bindTap(document.getElementById("home-button"), function () {
        if (editorOpen) {
            showHome();
        }
    }, true);

    bindTap(document.getElementById("refresh-list"), refreshList, true);

    bindTap(document.getElementById("save-document"), function () {
        if (!editorOpen || !currentDraft) { return; }
        rememberCurrentDraft();
        persistCache();
        setToolbarVisible(false);
        focusWritingField();
        saveDraft(currentDraft, true);
    }, true);

    bindTap(document.getElementById("refresh-document"), function () {
        if (!editorOpen || !currentDraft) { return; }
        setToolbarVisible(false);
        focusWritingField();
        fetchDraft(currentDraft, true);
    }, true);

    bindTap(rotateButton, toggleOrientation, true);
    bindTap(wordCountButton, toggleWordCount, true);

    bindTap(content, function (event, point) {
        placeCaretAtPoint(point);
        toggleToolbar();
    }, false);
    bindTap(titleDisplay, beginRename, true);
    bindTap(document.getElementById("rename-cancel"), cancelRename, true);
    bindTap(document.getElementById("rename-submit"), submitRename, true);
    bindTap(renameField, function () { focusWritingField(); }, false);

    // ---- Bluetooth-only document title editor ----
    function beginRename() {
        if (!editorOpen || !currentDraft || renameSession) { return; }
        renameSession = {
            draft: currentDraft, original: currentDraft.title, value: currentDraft.title,
            caret: currentDraft.title.length, anchor: 0, pending: false
        };
        setToolbarVisible(false);
        renameStatus.textContent = "Type the new name, then press Enter.";
        renameOverlay.style.display = "block";
        renderRename();
        focusWritingField();
    }

    function renderRename() {
        var r = renameSession;
        if (!r) { return; }
        var left = Math.min(r.caret, r.anchor);
        var right = Math.max(r.caret, r.anchor);
        renameBefore.textContent = r.value.slice(0, left);
        renameSelected.textContent = r.value.slice(left, right);
        renameAfter.textContent = r.value.slice(right);
        renameCaretBefore.style.display = r.caret === left ? "inline-block" : "none";
        renameCaretAfter.style.display = r.caret !== left ? "inline-block" : "none";
    }

    function closeRename() {
        renameSession = null;
        renameOverlay.style.display = "none";
        focusWritingField();
    }

    function cancelRename() {
        if (renameSession && !renameSession.pending) { closeRename(); }
    }

    function renameReplace(value) {
        var r = renameSession;
        if (!r || r.pending) { return; }
        var left = Math.min(r.caret, r.anchor);
        var right = Math.max(r.caret, r.anchor);
        value = String(value).replace(/[\x00-\x1f\x7f]/g, " ");
        var inserted = value.slice(0, Math.max(0, 200 - r.value.length + right - left));
        // Do not truncate a supplementary character halfway through.
        if (/[\uD800-\uDBFF]$/.test(inserted)) { inserted = inserted.slice(0, -1); }
        r.value = r.value.slice(0, left) + inserted + r.value.slice(right);
        r.caret = r.anchor = left + inserted.length;
        renderRename();
    }

    function renameMove(position, extend) {
        var r = renameSession;
        r.caret = Math.max(0, Math.min(r.value.length, position));
        if (!extend) { r.anchor = r.caret; }
        renderRename();
    }

    function renameStep(r, direction) {
        var position = r.caret;
        if (direction < 0) {
            if (position <= 0) { return 0; }
            return position - (position > 1 && /[\uDC00-\uDFFF]/.test(r.value.charAt(position - 1)) ? 2 : 1);
        }
        if (position >= r.value.length) { return r.value.length; }
        return position + (position + 1 < r.value.length && /[\uD800-\uDBFF]/.test(r.value.charAt(position)) ? 2 : 1);
    }

    function handleRenameKey(event) {
        var r = renameSession;
        if (!r) { return; }
        handledKeyDown = false;
        var code = event.keyCode || event.which || 0;
        var key = event.key || "";
        var ctrl = event.ctrlKey || event.metaKey;
        var left = Math.min(r.caret, r.anchor);
        var right = Math.max(r.caret, r.anchor);
        if (r.pending) { consume(event); return; }
        if (code === 13 || key === "Enter") { consume(event); submitRename(); return; }
        if (code === 27 || key === "Escape") { consume(event); cancelRename(); return; }
        if (ctrl && !event.altKey) {
            var letter = key.toLowerCase() || String.fromCharCode(code).toLowerCase();
            if (letter === "a") { r.anchor = 0; r.caret = r.value.length; renderRename(); }
            else if (letter === "c" || letter === "x") {
                if (right > left) {
                    internalClipboard = r.value.slice(left, right);
                    if (letter === "x") { renameReplace(""); }
                }
            } else if (letter === "v") { if (internalClipboard) { renameReplace(internalClipboard); } }
            consume(event); return;
        }
        if (code === 8 || key === "Backspace") {
            if (left === right) { r.anchor = renameStep(r, -1); }
            renameReplace("");
        } else if (code === 46 || key === "Delete") {
            if (left === right) { r.anchor = renameStep(r, 1); }
            renameReplace("");
        } else if (code === 37 || key === "ArrowLeft" || key === "Left") {
            renameMove(!event.shiftKey && left !== right ? left : renameStep(r, -1), event.shiftKey);
        } else if (code === 39 || key === "ArrowRight" || key === "Right") {
            renameMove(!event.shiftKey && left !== right ? right : renameStep(r, 1), event.shiftKey);
        } else if (code === 36 || key === "Home") { renameMove(0, event.shiftKey); }
        else if (code === 35 || key === "End") { renameMove(r.value.length, event.shiftKey); }
        else if (typeof key === "string" && key.length === 1 && !event.altKey) { renameReplace(key); }
        else { return; }
        consume(event);
    }

    function submitRename() {
        var r = renameSession;
        if (!r || r.pending) { return; }
        var draft = r.draft;
        var title = r.value.replace(/^\s+|\s+$/g, "");
        if (!title) { renameStatus.textContent = "Enter a document name."; return; }
        if (title === draft.title) { closeRename(); return; }
        if (draft.busy || draft.loading) {
            renameStatus.textContent = "Sync in progress. Wait a moment, then retry.";
            focusWritingField();
            return;
        }
        if (!draft.id) {
            draft.title = title;
            titleDisplay.textContent = title;
            persistCache();
            closeRename();
            if (!draft.recovery) { saveDraft(draft); }
            return;
        }
        r.pending = true;
        draft.busy = true;
        renameStatus.textContent = "Renaming in Google Docs...";
        updateEditorStatus(draft);
        api({ action: "rename", id: draft.id, title: title, expectedTitle: r.original }, function (result) {
            r.pending = false;
            draft.busy = false;
            if (!result.success) {
                renameStatus.textContent = result.conflict ? "Name changed elsewhere. Cancel, refresh, and retry." :
                    (result.error || "Rename failed. Try again.");
                updateEditorStatus(draft);
                if (draft.dirty && !draft.recovery) { scheduleSave(draft); }
                focusWritingField();
                return;
            }
            draft.title = String(result.title || title);
            if (result.modifiedTime) {
                draft.modifiedTime = result.modifiedTime;
                draft.listModifiedTime = result.modifiedTime;
            }
            if (!draft.dirty) { draft.syncedAt = new Date().getTime(); draft.syncStatus = ""; }
            titleDisplay.textContent = draft.title;
            persistCache();
            closeRename();
            // Reconcile revision before sending any further body changes.
            fetchDraft(draft, false);
        });
    }

    // The underlying plain text is independent of the visual caret.
    // The cursor is solid (not animated) to avoid e-ink refresh cycles.
    function renderWriting() {
        var left = Math.min(caret, anchor);
        var right = Math.max(caret, anchor);

        beforeText.textContent = writing.slice(0, left);
        selectedText.textContent = writing.slice(left, right);
        afterText.textContent = writing.slice(right);
        caretBefore.style.display = caret <= anchor ? "inline-block" : "none";
        caretAfter.style.display = caret > anchor ? "inline-block" : "none";
        placeholder.style.display = writing.length === 0 ? "inline" : "none";
        updateWordCount();
        keepCaretVisible();
    }

    function keepCaretVisible() {
        var marker = caret <= anchor ? caretBefore : caretAfter;
        if (!marker.getBoundingClientRect || !content.getBoundingClientRect) {
            return;
        }
        var c = marker.getBoundingClientRect();
        var area = content.getBoundingClientRect();
        if (c.bottom > area.bottom - 12) {
            content.scrollTop += c.bottom - area.bottom + 22;
        } else if (c.top < area.top + 8 && content.scrollTop > 0) {
            content.scrollTop -= area.top + 12 - c.top;
        }
    }

    function rangeOffset(range) {
        if (!range) {
            return null;
        }
        var node = range.startContainer;
        var owner = node.nodeType === 3 ? node.parentNode : node;
        var left = Math.min(caret, anchor);
        var right = Math.max(caret, anchor);
        var offset = node.nodeType === 3 ? range.startOffset : 0;
        if (owner === beforeText) { return offset; }
        if (owner === selectedText) { return left + offset; }
        if (owner === afterText) { return right + offset; }
        if (owner === caretBefore) { return left; }
        if (owner === caretAfter) { return right; }
        if (owner === placeholder) { return 0; }
        return null;
    }

    function offsetAtPoint(x, y) {
        if (typeof document.caretRangeFromPoint !== "function" ||
            typeof x !== "number" || typeof y !== "number") {
            return null;
        }
        try {
            return rangeOffset(document.caretRangeFromPoint(x, y));
        } catch (e) {
            return null;
        }
    }

    function placeCaretAtPoint(point) {
        if (!point) {
            return;
        }
        var next = offsetAtPoint(point.clientX, point.clientY);
        if (next !== null) {
            moveCaret(next, false);
        }
    }

    function snapshot() {
        return { text: writing, caret: caret, anchor: anchor };
    }

    function noteChange() {
        currentDraft.text = writing;
        currentDraft.caret = caret;
        currentDraft.dirty = !currentDraft.id || wireText(writing) !== currentDraft.baseContent;
        currentDraft.syncStatus = currentDraft.conflict ? "Conflict - Refresh" : (currentDraft.dirty ? "Unsaved changes" : "");
        scheduleCacheWrite();
        updateEditorStatus(currentDraft);
        if (toolbarVisible) { setToolbarVisible(false); }
        renderWriting();
        if (!currentDraft.recovery && !currentDraft.conflict) { scheduleSave(currentDraft); }
    }

    function recordUndo() {
        undo.push(snapshot());
        if (undo.length > 50) {
            undo.shift();
        }
        redo = [];
    }

    function replaceSelection(text) {
        var left = Math.min(caret, anchor);
        var right = Math.max(caret, anchor);
        if (left === right && !text) { return; }
        if (writing.length - (right - left) + text.length > MAX_TEXT) {
            saveStatus.textContent = "Document size limit reached";
            return;
        }
        recordUndo();
        writing = writing.slice(0, left) + text + writing.slice(right);
        caret = left + text.length;
        anchor = caret;
        preferredColumn = null;
        noteChange();
    }

    function removeText(left, right) {
        if (left >= right) {
            return;
        }
        recordUndo();
        writing = writing.slice(0, left) + writing.slice(right);
        caret = left;
        anchor = caret;
        preferredColumn = null;
        noteChange();
    }

    function restoreSnapshot(state) {
        writing = state.text;
        caret = state.caret;
        anchor = state.anchor;
        preferredColumn = null;
        noteChange();
    }

    function moveCaret(position, extend) {
        caret = Math.max(0, Math.min(writing.length, position));
        if (!extend) {
            anchor = caret;
        }
        renderWriting();
    }

    function wordLeft(position) {
        while (position > 0 && /\s/.test(writing.charAt(position - 1))) {
            position--;
        }
        while (position > 0 && !/\s/.test(writing.charAt(position - 1))) {
            position--;
        }
        return position;
    }

    function wordRight(position) {
        while (position < writing.length && !/\s/.test(writing.charAt(position))) {
            position++;
        }
        while (position < writing.length && /\s/.test(writing.charAt(position))) {
            position++;
        }
        return position;
    }

    function previousCharacter(position) {
        if (position <= 0) { return 0; }
        var code = writing.charCodeAt(position - 1);
        if (code >= 0xDC00 && code <= 0xDFFF && position > 1) {
            return position - 2;
        }
        return position - 1;
    }

    function nextCharacter(position) {
        if (position >= writing.length) { return writing.length; }
        var code = writing.charCodeAt(position);
        if (code >= 0xD800 && code <= 0xDBFF && position + 1 < writing.length) {
            return position + 2;
        }
        return position + 1;
    }

    function lineStart(position) {
        return position === 0 ? 0 : writing.lastIndexOf("\n", position - 1) + 1;
    }

    function lineEnd(position) {
        var end = writing.indexOf("\n", position);
        return end === -1 ? writing.length : end;
    }

    function verticalMove(direction, extend) {
        // Prefer the actual displayed (wrapped) line when supported.
        var marker = caret <= anchor ? caretBefore : caretAfter;
        if (marker.getBoundingClientRect && content.getBoundingClientRect) {
            var rect = marker.getBoundingClientRect();
            var box = content.getBoundingClientRect();
            var x = preferredColumn === null ? rect.left + 1 : preferredColumn;
            var y = rect.top + direction * (fontSize * 1.45) + rect.height / 2;
            if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
                var next = offsetAtPoint(x, y);
                if (next !== null && next !== caret &&
                    (direction < 0 ? next < caret : next > caret)) {
                    preferredColumn = x;
                    moveCaret(next, extend);
                    return;
                }
            }
        }
        // Fallback: navigate logical newline-separated lines.
        var start = lineStart(caret);
        var col = caret - start;
        var target;
        if (direction < 0) {
            if (start === 0) { target = 0; }
            else {
                var prev = lineStart(start - 1);
                target = Math.min(prev + col, start - 1);
            }
        } else {
            var end = lineEnd(caret);
            if (end === writing.length) { target = writing.length; }
            else { target = Math.min(end + 1 + col, lineEnd(end + 1)); }
        }
        moveCaret(target, extend);
    }

    // Some Kindle Bluetooth stacks deliver X11 modifier keysyms as
    // printable Unicode (e.g. Shift_L 0xFFE1 becomes a fullwidth pound).
    // Never insert them as text. Modifier flags on ordinary keys are
    // left alone, so capitalization, punctuation and shortcuts still work.
    function isModifierKeysym(code) {
        return code >= 0xFFE1 && code <= 0xFFEE;
    }

    function isModifierEvent(event, keypress) {
        var key = event.key || "";
        var code = event.keyCode || event.which || 0;
        var identifier = event.keyIdentifier || "";
        if (/^(Shift|Control|Ctrl|Alt|AltGraph|Meta|OS|Super|Hyper|Win|Windows|CapsLock|ShiftLock|NumLock|ScrollLock|Fn|FnLock)(Left|Right)?$/.test(key) ||
            /^(Shift|Control|Alt|AltGraph|Meta|OS|CapsLock|NumLock|ScrollLock)$/.test(identifier)) {
            return true;
        }
        if ((key.length === 1 && isModifierKeysym(key.charCodeAt(0))) ||
            isModifierKeysym(code) ||
            isModifierKeysym(event.charCode || 0) ||
            isModifierKeysym(event.which || 0) ||
            /^U\+FFE[1-9A-E]$/i.test(identifier)) {
            return true;
        }
        // Virtual-key codes are only meaningful on keydown. In keypress
        // code 91, for example, can be a real "[" character.
        if (!keypress &&
            (code === 16 || code === 17 || code === 18 || code === 20 ||
             code === 91 || code === 92 || code === 144 || code === 145 ||
             code === 224 || code === 225 ||
             (code >= 160 && code <= 165))) {
            // An explicitly printable modern key takes precedence over
            // a legacy numeric virtual code (including Ctrl+printable).
            return key.length !== 1;
        }
        return false;
    }

    function consume(event) {
        if (event.preventDefault) { event.preventDefault(); }
        if (event.stopPropagation) { event.stopPropagation(); }
        handledKeyDown = true;
    }

    // Old Kindle WebKit may expose C only as a virtual key on keydown.
    // Claim Shift+C here, before the native chrome can act on it; do not
    // infer other printable characters from virtual keys or alter Ctrl+C.
    function shiftedC(event) {
        if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
            return null;
        }
        var key = event.key || "";
        if (key === "C" || key === "c") { return key; }
        // If modern WebKit supplied some other actual character, respect it.
        if (key.length === 1) { return null; }
        if (event.code === "KeyC" || event.keyCode === 67 ||
            event.which === 67 || /^U\+0043$/i.test(event.keyIdentifier || "")) {
            return "C";
        }
        return null;
    }

    function consumeShiftedC(event) {
        consume(event);
        if (event.stopImmediatePropagation) { event.stopImmediatePropagation(); }
    }

    // Reset the normal native inactivity timer on actual keyboard input,
    // not on autosaves or an interval. No background keep-awake heartbeat.
    function recordTypingActivity() {
        if (leavingWriter || document.hidden || document.webkitHidden) { return; }
        var now = new Date().getTime();
        if (lastTypingActivity !== null && now >= lastTypingActivity &&
            now - lastTypingActivity < TYPING_ACTIVITY_INTERVAL) { return; }
        lastTypingActivity = now;
        // Local-only; failure must never interrupt typing or document sync.
        api({ action: "typingActivity" }, function () {}, 3000);
    }

    function handleSpecialKey(event) {
        var code = event.keyCode || event.which || 0;
        var key = event.key || "";
        var ctrl = event.ctrlKey || event.metaKey;
        var shift = event.shiftKey;
        var left = Math.min(caret, anchor);
        var right = Math.max(caret, anchor);

        if (ctrl && !event.altKey) {
            var letter = key.toLowerCase() || String.fromCharCode(code).toLowerCase();
            if (letter === "a") {
                anchor = 0;
                caret = writing.length;
                renderWriting();
                consume(event);
                return true;
            }
            if (letter === "c" || letter === "x") {
                // Internal clipboard works on old WebKit as well.
                if (right > left) {
                    internalClipboard = writing.slice(left, right);
                    if (letter === "x") { removeText(left, right); }
                }
                consume(event);
                return true;
            }
            if (letter === "v") {
                if (internalClipboard) { replaceSelection(internalClipboard); }
                consume(event);
                return true;
            }
            if (letter === "z" && !shift) {
                if (undo.length) {
                    redo.push(snapshot());
                    restoreSnapshot(undo.pop());
                }
                consume(event);
                return true;
            }
            if (letter === "y" || (letter === "z" && shift)) {
                if (redo.length) {
                    undo.push(snapshot());
                    restoreSnapshot(redo.pop());
                }
                consume(event);
                return true;
            }
        }

        if (code === 8 || key === "Backspace") {
            removeText(left !== right ? left : (ctrl ? wordLeft(caret) : previousCharacter(caret)), right);
        } else if (code === 46 || key === "Delete") {
            removeText(left, left !== right ? right : (ctrl ? wordRight(caret) : nextCharacter(caret)));
        } else if (code === 13 || key === "Enter") {
            replaceSelection("\n");
        } else if (code === 9 || key === "Tab") {
            replaceSelection("    ");
        } else if (code === 37 || key === "ArrowLeft" || key === "Left") {
            preferredColumn = null;
            moveCaret(!shift && left !== right ? left : (ctrl ? wordLeft(caret) : previousCharacter(caret)), shift);
        } else if (code === 39 || key === "ArrowRight" || key === "Right") {
            preferredColumn = null;
            moveCaret(!shift && left !== right ? right : (ctrl ? wordRight(caret) : nextCharacter(caret)), shift);
        } else if (code === 38 || key === "ArrowUp" || key === "Up") {
            verticalMove(-1, shift);
        } else if (code === 40 || key === "ArrowDown" || key === "Down") {
            verticalMove(1, shift);
        } else if (code === 36 || key === "Home") {
            preferredColumn = null;
            moveCaret(ctrl ? 0 : lineStart(caret), shift);
        } else if (code === 35 || key === "End") {
            preferredColumn = null;
            moveCaret(ctrl ? writing.length : lineEnd(caret), shift);
        } else if (code === 33 || key === "PageUp" || code === 34 || key === "PageDown") {
            var direction = (code === 33 || key === "PageUp") ? -1 : 1;
            var lines = Math.max(1, Math.floor(content.clientHeight / (fontSize * 1.45)) - 1);
            for (var i = 0; i < lines; i++) {
                var last = caret;
                verticalMove(direction, shift);
                if (last === caret) { break; }
            }
        } else {
            return false;
        }
        consume(event);
        return true;
    }

    // Capture events at document level; toolbar focus or loss of the
    // native text cursor cannot disable Bluetooth typing.
    document.addEventListener("keydown", function (event) {
        if ((renameSession || (editorOpen && currentDraft)) &&
            isModifierEvent(event, false)) {
            consume(event);
            return;
        }
        if (renameSession) {
            if (isVolumeMute(event, false) || fontSizeCommand(event, false) !== null) {
                consume(event); return;
            }
            recordTypingActivity();
            var renameC = shiftedC(event);
            if (renameC !== null) {
                consumeShiftedC(event);
                renameReplace(renameC);
                return;
            }
            handleRenameKey(event); return;
        }
        if (!editorOpen || !currentDraft) { return; }
        if (!currentDraft.loaded) { consume(event); return; }
        handledKeyDown = false;
        if (isVolumeMute(event, false)) { consume(event); return; }
        var fontCommand = fontSizeCommand(event, false);
        if (fontCommand !== null) {
            adjustFontSize(fontCommand);
            consume(event);
            return;
        }
        recordTypingActivity();
        var capitalC = shiftedC(event);
        if (capitalC !== null) {
            consumeShiftedC(event);
            replaceSelection(capitalC);
            return;
        }
        if (handleSpecialKey(event)) { return; }

        // Modern engines expose the printable character on keydown.
        var key = event.key;
        if (typeof key === "string" && key.length === 1 &&
            !event.ctrlKey && !event.metaKey && !event.altKey) {
            replaceSelection(key);
            consume(event);
        }
    }, true);

    // Older Kindle WebKit may only expose printable text on keypress.
    document.addEventListener("keypress", function (event) {
        if ((renameSession || (editorOpen && currentDraft)) &&
            isModifierEvent(event, true)) {
            consume(event);
            return;
        }
        if (renameSession) {
            if (isVolumeMute(event, true) || fontSizeCommand(event, true) !== null) {
                consume(event); return;
            }
            if (!handledKeyDown && !event.ctrlKey && !event.metaKey && !event.altKey) {
                var renameCode = event.charCode || event.which || 0;
                if (renameCode >= 32 && renameCode !== 127) {
                    recordTypingActivity();
                    renameReplace(String.fromCharCode(renameCode));
                }
            }
            consume(event); return;
        }
        if (!editorOpen || !currentDraft) { return; }
        if (!currentDraft.loaded) { consume(event); return; }
        if (handledKeyDown) {
            consume(event);
            return;
        }
        if (isVolumeMute(event, true)) { consume(event); return; }
        var fontCommand = fontSizeCommand(event, true);
        if (fontCommand !== null) {
            adjustFontSize(fontCommand);
            consume(event);
            return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) { return; }
        var code = event.charCode || event.which || 0;
        if (code >= 32 && code !== 127) {
            recordTypingActivity();
            replaceSelection(String.fromCharCode(code));
            consume(event);
        }
    }, true);

    document.addEventListener("keyup", function () {
        handledKeyDown = false;
    }, true);

    document.addEventListener("paste", function (event) {
        if (renameSession) {
            if (event.clipboardData) { renameReplace(event.clipboardData.getData("text/plain")); }
            consume(event); return;
        }
        if (!editorOpen || !currentDraft || !currentDraft.loaded || !event.clipboardData) { return; }
        var text = event.clipboardData.getData("text/plain");
        if (text) {
            replaceSelection(text.replace(/\r\n?/g, "\n"));
            consume(event);
        }
    }, true);

    // ---- Cloud service and durable local cache ----
    // The only credential visible to JS is a random local bridge key.
    // The Google token stays in /mnt/us/kindle-writer/config.
    function api(request, callback, timeoutMs) {
        var cfg = window.KINDLE_WRITER_BRIDGE;
        if (!cfg || !cfg.url || !cfg.key) {
            callback({ success: false, error: "Local bridge configuration missing" });
            return;
        }
        var xhr, finished = false, timer;
        function finish(result) {
            if (finished) { return; }
            finished = true;
            if (timer) { window.clearTimeout(timer); }
            callback(result);
        }
        try {
            xhr = new XMLHttpRequest();
            xhr.open("POST", cfg.url, true);
            // A simple CORS request: no preflight, no Google credential in JS.
            xhr.setRequestHeader("Content-Type", "text/plain");
            xhr.onreadystatechange = function () {
                if (xhr.readyState !== 4 || finished) { return; }
                if (xhr.status !== 200) {
                    finish({ success: false, error: "Bridge/network error (" + xhr.status + ")" });
                    return;
                }
                try {
                    var result = JSON.parse(xhr.responseText);
                    if (!result || typeof result.success !== "boolean") { throw new Error("Invalid reply"); }
                    finish(result);
                } catch (e) {
                    finish({ success: false, error: "Invalid bridge/API reply" });
                }
            };
            xhr.onerror = function () { finish({ success: false, error: "Bridge unreachable" }); };
            timer = window.setTimeout(function () {
                finish({ success: false, error: "Request timed out" });
                try { xhr.abort(); } catch (e) {}
            }, timeoutMs || 75000);
            xhr.send(cfg.key + "\n" + JSON.stringify(request));
        } catch (e) {
            finish({ success: false, error: "Unable to reach local bridge" });
        }
    }

    function newLocalId() {
        return "kw-" + new Date().getTime() + "-" + Math.floor(Math.random() * 1000000000);
    }

    function wireText(text) {
        // The editor hides the Docs structural newline, not the user's
        // intentional final newline. Always append exactly one sentinel.
        return String(text || "").replace(/\r\n?/g, "\n") + "\n";
    }

    function fromWire(text) {
        text = String(text || "").replace(/\r\n?/g, "\n");
        return text.charAt(text.length - 1) === "\n" ? text.slice(0, -1) : text;
    }

    function stamp(time) {
        var d = time ? new Date(time) : new Date();
        function pad(n) { return n < 10 ? "0" + n : String(n); }
        return (d.getHours() % 12 || 12) + ":" + pad(d.getMinutes()) + (d.getHours() < 12 ? " AM" : " PM");
    }

    function relativeStamp(time) {
        if (!time) { return "Never"; }
        var elapsed = Math.max(0, new Date().getTime() - time);
        if (elapsed < 60000) { return "Just now"; }
        if (elapsed <= 300000) {
            var minutes = Math.floor(elapsed / 60000);
            return minutes + (minutes === 1 ? " min ago" : " mins ago");
        }
        return stamp(time);
    }

    function makeLocalDraft(title, text, recovery) {
        return {
            localId: newLocalId(), id: null, title: title, text: text, caret: text.length,
            dirty: true, loaded: true, recovery: Boolean(recovery),
            conflict: false, baseContent: null, revisionId: null, modifiedTime: 0,
            refreshStatus: "Last Refreshed: Never", syncedAt: 0, refreshedAt: 0
        };
    }

    function scheduleCacheWrite() {
        if (cacheTimer) { return; }
        cacheTimer = window.setTimeout(function () {
            cacheTimer = null;
            persistCache();
            if (editorOpen && currentDraft) { updateEditorStatus(currentDraft); }
        }, 300);
    }

    function persistCache() {
        if (cacheTimer) { window.clearTimeout(cacheTimer); cacheTimer = null; }
        try {
            var cache = [];
            for (var i = 0; i < drafts.length; i++) {
                var d = drafts[i];
                if (d.deleted) { continue; }
                cache.push({
                    localId: d.localId, id: d.id || null, title: d.title, text: d.text || "",
                    caret: d.caret || 0, dirty: Boolean(d.dirty), loaded: Boolean(d.loaded),
                    recovery: Boolean(d.recovery), conflict: Boolean(d.conflict),
                    baseContent: d.baseContent || null, revisionId: d.revisionId || null,
                    modifiedTime: d.modifiedTime || 0, refreshStatus: d.refreshStatus,
                    syncedAt: d.syncedAt || 0, refreshedAt: d.refreshedAt || 0
                });
            }
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
            cacheWarning = false;
        } catch (e) { cacheWarning = true; }
    }

    function loadCache() {
        try {
            var raw = window.localStorage.getItem(STORAGE_KEY);
            if (raw) {
                var cache = JSON.parse(raw);
                if (Object.prototype.toString.call(cache) === "[object Array]") {
                    for (var i = 0; i < cache.length; i++) {
                        var d = cache[i];
                        if (d && typeof d.localId === "string" && typeof d.text === "string" &&
                            typeof d.title === "string") {
                            drafts.push(d);
                        }
                    }
                }
            }
        } catch (e) { cacheWarning = true; }
    }

    function updateEditorStatus(draft) {
        if (!editorOpen || currentDraft !== draft) { return; }
        var refreshLabel = draft.refreshStatus || ("Last Refreshed: " + relativeStamp(draft.refreshedAt));
        if (refreshStatus.textContent !== refreshLabel) { refreshStatus.textContent = refreshLabel; }
        var status = draft.syncStatus;
        if (draft.loading && !draft.loaded) { status = "Opening..."; }
        else if (draft.conflict) { status = "Conflict - Refresh"; }
        else if (draft.busy) { status = "Syncing..."; }
        else if (!status) {
            if (draft.recovery) { status = "Local copy - Save to Drive"; }
            else if (draft.dirty) { status = "Unsaved changes"; }
            else { status = relativeStamp(draft.syncedAt); }
        }
        if (cacheWarning && draft.dirty) { status = "Local cache unavailable"; }
        var saveLabel = "Last Synced: " + status;
        if (saveStatus.textContent !== saveLabel) { saveStatus.textContent = saveLabel; }
    }

    function findRemote(id) {
        for (var i = 0; i < drafts.length; i++) {
            if (drafts[i].id === id && !drafts[i].deleted) { return drafts[i]; }
        }
        return null;
    }

    function refreshList() {
        if (listing) { return; }
        listing = true;
        var serial = ++lastListSerial;
        var listStartedAt = new Date().getTime();
        listStatus = "Loading Google Docs...";
        if (!editorOpen) { updateHomeStatus(); }

        api({ action: "list" }, function (result) {
            if (serial !== lastListSerial) { return; }
            listing = false;
            if (!result.success || !result.documents || typeof result.documents.length !== "number") {
                listStatus = "Offline - " + (result.error || "Unable to list Docs");
                if (!editorOpen) { renderDocumentList(); }
                return;
            }
            var seen = {};
            for (var i = 0; i < result.documents.length; i++) {
                var item = result.documents[i];
                if (!item || typeof item.id !== "string" || removedRemoteIds[item.id]) { continue; }
                seen[item.id] = true;
                var d = findRemote(item.id);
                if (!d) {
                    d = makeLocalDraft(String(item.title || "Untitled"), "", false);
                    d.id = item.id;
                    d.dirty = false;
                    d.loaded = false;
                    d.modifiedTime = item.modifiedTime;
                    drafts.push(d);
                } else if (!d.busy && !d.loading && !d.deleting) {
                    d.title = String(item.title || d.title);
                    // Keep the revision/base used for editing; only update
                    // the list's observed timestamp for explicitly confirmed trash.
                    d.listModifiedTime = item.modifiedTime;
                }
            }
            // An uncapped list is authoritative. Remove only clean,
            // idle entries absent from it, never unsaved local data.
            if (result.documents.length < 50) {
                for (var j = drafts.length - 1; j >= 0; j--) {
                    var missing = drafts[j];
                    if (missing.id && !seen[missing.id] && !missing.dirty &&
                        !missing.busy && !missing.loading && !missing.deleting &&
                        missing !== currentDraft && (missing.createdAt || 0) < listStartedAt) {
                        drafts.splice(j, 1);
                    }
                }
            }
            drafts.sort(function (a, b) {
                if (!a.id && b.id) { return -1; }
                if (a.id && !b.id) { return 1; }
                return (b.listModifiedTime || b.modifiedTime || 0) - (a.listModifiedTime || a.modifiedTime || 0);
            });
            listStatus = result.documents.length + " Google Docs | " + stamp();
            persistCache();
            if (!editorOpen) { renderDocumentList(); }
        });
    }

    function openDocument(draft) {
        if (leavingWriter) { return; }
        showEditor(draft);
        if (draft.id) { fetchDraft(draft, false); }
    }

    function applyFetched(draft, result, manual) {
        var remoteWire = result.content;
        var remoteText = fromWire(remoteWire);
        var wasDirty = draft.dirty;
        // If the server has text changes and local writing is unsynced,
        // an ordinary open never replaces that writing.
        if (wasDirty && draft.baseContent !== remoteWire && draft.text !== remoteText) {
            if (!manual) {
                draft.conflict = true;
                draft.syncStatus = "Conflict - Refresh";
                draft.refreshStatus = "Last Refreshed: Conflict";
                return;
            }
            // Manual Refresh creates a recoverable LOCAL copy first.
            var recovery = makeLocalDraft("Recovery - " + draft.title, draft.text, true);
            drafts.unshift(recovery);
            persistCache();
            if (cacheWarning) {
                // Do not risk replacing local text unless the recovery
                // could be stored durably on this device.
                drafts.shift();
                draft.conflict = true;
                draft.refreshStatus = "Last Refreshed: Local cache failed";
                return;
            }
            draft.text = remoteText;
            draft.caret = Math.min(draft.caret || 0, remoteText.length);
            draft.dirty = false;
            draft.refreshStatus = "Last Refreshed: Local copy kept";
        } else {
            if (!wasDirty || draft.text === remoteText) {
                draft.text = remoteText;
                draft.caret = Math.min(draft.caret || 0, remoteText.length);
            }
            draft.dirty = wireText(draft.text) !== remoteWire;
            draft.refreshStatus = "";
        }
        draft.refreshedAt = new Date().getTime();
        draft.title = String(result.title || draft.title);
        draft.id = result.id || draft.id;
        draft.baseContent = remoteWire;
        draft.revisionId = result.revisionId;
        draft.modifiedTime = result.modifiedTime;
        draft.listModifiedTime = result.modifiedTime;
        draft.loaded = true;
        draft.conflict = false;
        draft.syncStatus = "";
        if (!draft.dirty) { draft.syncedAt = new Date().getTime(); }

        if (editorOpen && currentDraft === draft) {
            // Never reset undo/history while retaining unsaved local text.
            if (writing !== draft.text) {
                writing = draft.text;
                caret = Math.min(draft.caret || 0, writing.length);
                anchor = caret;
                undo = []; redo = [];
                renderWriting();
            }
            titleDisplay.textContent = draft.title;
        }
        if (draft.dirty && !draft.recovery) { scheduleSave(draft); }
    }

    function fetchDraft(draft, manual) {
        if (!draft || draft.deleted || draft.deleting) { return; }
        if (!draft.id) {
            draft.refreshStatus = "Last Refreshed: Local draft";
            updateEditorStatus(draft);
            return;
        }
        if (draft.busy || draft.loading) {
            draft.refreshStatus = "Last Refreshed: Sync in progress";
            updateEditorStatus(draft);
            return;
        }
        draft.loading = true;
        draft.refreshStatus = "Last Refreshed: Loading...";
        updateEditorStatus(draft);
        api({ action: "get", id: draft.id }, function (result) {
            draft.loading = false;
            if (draft.deleted) { return; }
            if (result.success && typeof result.content === "string" && result.revisionId) {
                applyFetched(draft, result, manual);
            } else {
                draft.refreshStatus = "Last Refreshed: " + (result.error || "Invalid document");
            }
            persistCache();
            updateEditorStatus(draft);
            if (!editorOpen) { renderDocumentList(); }
        });
    }

    function scheduleSave(draft) {
        if (!draft || draft.deleted || !draft.dirty || draft.conflict || draft.recovery) { return; }
        if (draft.saveTimer) { window.clearTimeout(draft.saveTimer); }
        draft.saveTimer = window.setTimeout(function () {
            draft.saveTimer = null;
            saveDraft(draft);
        }, 2000);
    }

    function saveDraft(draft, explicit) {
        if (!draft || draft.deleted || draft.deleting || !draft.loaded) { return; }
        if (draft.saveTimer) { window.clearTimeout(draft.saveTimer); draft.saveTimer = null; }
        if (draft.conflict) {
            draft.syncStatus = "Conflict - Refresh";
            updateEditorStatus(draft);
            return;
        }
        if (draft.busy || draft.loading) {
            if (draft.dirty && !draft.recovery) { scheduleSave(draft); }
            return;
        }
        if (draft.recovery && !explicit) { return; }
        if (!draft.dirty && draft.id) { updateEditorStatus(draft); return; }
        var sent = wireText(draft.text);
        var creating = !draft.id;
        var request;
        if (creating) {
            request = { action: "create", title: draft.title, content: sent, wireContent: true, clientId: draft.localId };
        } else {
            if (!draft.revisionId || typeof draft.baseContent !== "string") {
                draft.syncStatus = "Refresh before saving";
                updateEditorStatus(draft);
                return;
            }
            request = { action: "update", id: draft.id, baseContent: draft.baseContent,
                content: sent, revisionId: draft.revisionId };
        }
        draft.busy = true;
        draft.syncStatus = "Syncing...";
        updateEditorStatus(draft);
        persistCache();

        api(request, function (result) {
            draft.busy = false;
            if (draft.deleted) { return; }
            if (!result.success) {
                draft.dirty = true;
                draft.conflict = Boolean(result.conflict);
                draft.syncStatus = draft.conflict ? "Conflict - Refresh" : (result.error || "Offline - draft retained");
                persistCache();
                updateEditorStatus(draft);
                if (!editorOpen) { renderDocumentList(); }
                return;
            }

            if (creating) {
                if (!result.id) {
                    draft.syncStatus = "Invalid create reply";
                    updateEditorStatus(draft);
                    return;
                }
                draft.id = result.id;
                draft.createdAt = new Date().getTime();
                draft.title = String(result.title || draft.title);
                draft.recovery = false;
            }
            if (result.modifiedTime) {
                draft.modifiedTime = result.modifiedTime;
                draft.listModifiedTime = result.modifiedTime;
            }

            // The updated backend returns content+revision for create;
            // the old backend returns ID only, so fetch and compare.
            if (!result.revisionId || (creating && typeof result.content !== "string")) {
                draft.dirty = true;
                draft.busy = true;
                draft.syncStatus = "Verifying saved revision...";
                api({ action: "get", id: draft.id }, function (verified) {
                    draft.busy = false;
                    if (!verified.success || typeof verified.content !== "string" || !verified.revisionId) {
                        draft.conflict = true;
                        draft.syncStatus = "Refresh to verify save";
                    } else if (verified.content !== sent) {
                        draft.conflict = true;
                        draft.syncStatus = "Conflict - Refresh";
                        draft.baseContent = sent;
                    } else {
                        finalizeSave(draft, sent, verified.revisionId, verified.modifiedTime);
                    }
                    persistCache();
                    updateEditorStatus(draft);
                });
                return;
            }
            if (creating && result.content !== sent) {
                // An idempotent create retry may return an earlier version.
                // Adopt an empty base, but don't overwrite nonempty unexpected writing.
                draft.baseContent = result.content;
                draft.revisionId = result.revisionId;
                draft.dirty = true;
                if (fromWire(result.content)) {
                    draft.conflict = true;
                    draft.syncStatus = "Conflict - Refresh";
                } else {
                    draft.syncStatus = "Unsaved changes";
                    scheduleSave(draft);
                }
                persistCache();
                updateEditorStatus(draft);
                return;
            }
            finalizeSave(draft, sent, result.revisionId, result.modifiedTime);
        });
    }

    function finalizeSave(draft, sent, revision, modified) {
        draft.baseContent = sent;
        draft.revisionId = revision;
        if (modified) { draft.modifiedTime = modified; draft.listModifiedTime = modified; }
        draft.syncedAt = new Date().getTime();
        draft.dirty = wireText(draft.text) !== sent;
        draft.conflict = false;
        draft.syncStatus = draft.dirty ? "Unsaved changes" : "";
        persistCache();
        updateEditorStatus(draft);
        if (draft.dirty && !draft.recovery) { scheduleSave(draft); }
        if (!editorOpen) { renderDocumentList(); }
    }

    function removeDraft(draft) {
        draft.deleted = true;
        if (draft.saveTimer) { window.clearTimeout(draft.saveTimer); }
        var index = drafts.indexOf(draft);
        if (index !== -1) { drafts.splice(index, 1); }
        persistCache();
        renderDocumentList();
    }

    function deleteDraft(draft) {
        if (!draft.id) {
            listStatus = "Local draft deleted.";
            removeDraft(draft);
            return;
        }
        draft.deleting = true;
        listStatus = "Moving document to Drive Trash...";
        updateHomeStatus();
        api({ action: "trash", id: draft.id,
            expectedModifiedTime: draft.listModifiedTime || draft.modifiedTime }, function (result) {
            draft.deleting = false;
            if (result.success) {
                removedRemoteIds[draft.id] = true;
                listStatus = "Document moved to Drive Trash.";
                removeDraft(draft);
            } else {
                listStatus = result.error || "Unable to trash document";
                renderDocumentList();
            }
        });
    }

    window.addEventListener("resize", displayResized, false);
    window.addEventListener("orientationchange", displayResized, false);
    // Update labels without needless e-ink repaints.
    window.setInterval(function () {
        if (editorOpen && currentDraft) { updateEditorStatus(currentDraft); }
    }, 10000);

    // Always start at the document list on a fresh process launch.
    loadCache();
    loadFontSize();
    loadWordCountPreference();
    updateRotateButton();
    showHome();
})();
