/**
 * Kindle Writer — Google Docs backend, compatible with public releases 1.0.0 and 1.1.0.
 * Configure KINDLE_FOLDER_ID in Script Properties and run setupSecret once.
 * Text-only editing; format outside the changed range remains untouched.
 */
const MAX_CONTENT_LENGTH = 100000;
const MAX_TITLE_LENGTH = 200;
const MAX_DOCUMENTS = 50;
const MAX_REQUEST_LENGTH = 1300000;

function setupSecret() {
  const properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty("KINDLE_API_TOKEN")) {
    properties.setProperty("KINDLE_API_TOKEN", Utilities.getUuid() + Utilities.getUuid());
  }
  Logger.log("API token already configured or generated.");
}

// Run in the editor (not exposed as a web API action) to check folder access.
function verifySetup() {
  const folder = getWritingFolder();
  if (!PropertiesService.getScriptProperties().getProperty("KINDLE_API_TOKEN")) {
    throw new Error("Run setupSecret first");
  }
  Logger.log("Writing folder accessible. Enable the Advanced Google Docs service before deployment.");
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return respond({ success: false, error: "Missing request" });
    }
    if (e.postData.contents.length > MAX_REQUEST_LENGTH) {
      return respond({ success: false, error: "Request too large" });
    }

    const request = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty("KINDLE_API_TOKEN");
    if (!token || request.token !== token) {
      return respond({ success: false, error: "Unauthorized" });
    }

    switch (request.action) {
      case "list": return listDocuments();
      case "create": return createDocument(request);
      case "get": return getDocument(request);
      case "update": return updateDocument(request);
      case "rename": return renameDocument(request);
      case "trash": return trashDocument(request);
      default: return respond({ success: false, error: "Operation not permitted" });
    }
  } catch (error) {
    return respond({ success: false, error: String(error) });
  }
}

function getFolderId_() {
  const folderId = PropertiesService.getScriptProperties().getProperty("KINDLE_FOLDER_ID");
  if (!folderId || !/^[A-Za-z0-9_-]+$/.test(folderId)) {
    throw new Error("Configure KINDLE_FOLDER_ID in Script Properties");
  }
  return folderId;
}

function getWritingFolder() {
  return DriveApp.getFolderById(getFolderId_());
}

function getScopedFile(id) {
  if (!id) throw new Error("Missing document ID");
  const file = DriveApp.getFileById(id);
  if (file.isTrashed()) throw new Error("Document is in the trash");
  if (file.getMimeType() !== MimeType.GOOGLE_DOCS) {
    throw new Error("Only Google Docs are supported");
  }
  const folderId = getFolderId_();
  const parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === folderId) return file;
  }
  throw new Error("Document is outside the Kindle Writing folder");
}

function metadata_(file) {
  return {
    id: file.getId(),
    title: file.getName(),
    modifiedTime: file.getLastUpdated().getTime(),
    url: file.getUrl()
  };
}

function listDocuments() {
  const files = getWritingFolder().getFilesByType(MimeType.GOOGLE_DOCS);
  const documents = [];
  while (files.hasNext()) {
    const file = files.next();
    if (!file.isTrashed()) documents.push(metadata_(file));
  }
  documents.sort((a, b) => b.modifiedTime - a.modifiedTime);
  return respond({ success: true, documents: documents.slice(0, MAX_DOCUMENTS) });
}

function extractPlainText_(document) {
  if (!document.body || !document.body.content) throw new Error("Document body is unavailable");
  let result = "";
  for (const element of document.body.content) {
    if (element.paragraph) {
      for (const part of element.paragraph.elements || []) {
        if (!part.textRun) {
          throw new Error("This document contains embedded content not yet supported");
        }
        result += part.textRun.content || "";
      }
    } else if (element.table || element.tableOfContents) {
      throw new Error("Tables and table of contents are not yet supported");
    } else if (!element.sectionBreak) {
      throw new Error("Unsupported document structure");
    }
  }
  return result;
}

// Docs always has a structural final newline. Never delete it.
function normalizeText_(value) {
  let text = String(value == null ? "" : value).replace(/\r\n?/g, "\n");
  if (!text.endsWith("\n")) text += "\n";
  return text;
}

function getData_(file) {
  const document = Docs.Documents.get(file.getId());
  const content = normalizeText_(extractPlainText_(document));
  if (content.length > MAX_CONTENT_LENGTH) throw new Error("Document content too large");
  return Object.assign({ success: true }, metadata_(file), {
    content: content,
    revisionId: document.revisionId
  });
}

function getDocument(request) {
  return respond(getData_(getScopedFile(String(request.id || ""))));
}

function createDocument(request) {
  const title = String(request.title || "Untitled Kindle Document").slice(0, MAX_TITLE_LENGTH);
  // V3 clients send text with one structural newline, whereas legacy
  // clients send just writing text. Interpret either without adding a blank line.
  const content = request.wireContent === true
    ? normalizeText_(request.content)
    : String(request.content || "").replace(/\r\n?/g, "\n") + "\n";
  if (content.length > MAX_CONTENT_LENGTH) throw new Error("Document content too large");
  const clientId = String(request.clientId || "");
  if (clientId && !/^[A-Za-z0-9_-]{1,100}$/.test(clientId)) throw new Error("Invalid creation ID");

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("Server busy; try again");
  try {
    const props = PropertiesService.getScriptProperties();
    const property = clientId ? "KINDLE_CREATE_" + clientId : "";
    const prior = property && props.getProperty(property);
    // Retry of a create whose response was lost: return the existing file.
    if (prior) return respond(getData_(getScopedFile(prior)));

    const doc = DocumentApp.create(title);
    doc.saveAndClose();
    const file = DriveApp.getFileById(doc.getId());
    file.moveTo(getWritingFolder());
    // Record identity before inserting. A retry must never create
    // another file if insertion succeeded but the response was lost.
    if (property) props.setProperty(property, file.getId());

    const body = content.slice(0, -1);
    if (body.length) {
      const emptyDocument = Docs.Documents.get(file.getId());
      Docs.Documents.batchUpdate({
        requests: [{ insertText: { location: { index: 1 }, text: body } }],
        writeControl: { requiredRevisionId: emptyDocument.revisionId }
      }, file.getId());
    }
    return respond(getData_(file));
  } finally {
    lock.releaseLock();
  }
}

function splitsSurrogate_(text, index) {
  return index > 0 && index < text.length &&
    text.charCodeAt(index - 1) >= 0xD800 && text.charCodeAt(index - 1) <= 0xDBFF &&
    text.charCodeAt(index) >= 0xDC00 && text.charCodeAt(index) <= 0xDFFF;
}

// Compare only editable text, excluding the final structural newline.
function calculateEdit_(oldWire, newWire) {
  const oldText = oldWire.slice(0, -1);
  const newText = newWire.slice(0, -1);
  let prefix = 0;
  while (prefix < oldText.length && prefix < newText.length &&
         oldText.charAt(prefix) === newText.charAt(prefix)) prefix++;
  while (splitsSurrogate_(oldText, prefix) || splitsSurrogate_(newText, prefix)) prefix--;

  let suffix = 0;
  while (suffix < oldText.length - prefix && suffix < newText.length - prefix &&
         oldText.charAt(oldText.length - 1 - suffix) === newText.charAt(newText.length - 1 - suffix)) suffix++;
  while (suffix > 0 &&
         (splitsSurrogate_(oldText, oldText.length - suffix) ||
          splitsSurrogate_(newText, newText.length - suffix))) suffix--;

  return {
    prefix: prefix,
    removed: oldText.slice(prefix, oldText.length - suffix),
    inserted: newText.slice(prefix, newText.length - suffix)
  };
}

function updateDocument(request) {
  const id = String(request.id || "");
  if (!id || typeof request.baseContent !== "string" || typeof request.content !== "string" || !request.revisionId) {
    throw new Error("Missing ID, original content, new content, or revision ID");
  }
  const oldText = normalizeText_(request.baseContent);
  const newText = normalizeText_(request.content);
  if (oldText.length > MAX_CONTENT_LENGTH || newText.length > MAX_CONTENT_LENGTH) {
    throw new Error("Document content too large");
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("Server busy; try again");
  try {
    const file = getScopedFile(id);
    const document = Docs.Documents.get(id);
    const actual = normalizeText_(extractPlainText_(document));

    if (actual !== oldText || document.revisionId !== request.revisionId) {
      return respond({
        success: false, conflict: true,
        error: "Document changed since it was opened",
        revisionId: document.revisionId,
        modifiedTime: file.getLastUpdated().getTime()
      });
    }

    const edit = calculateEdit_(oldText, newText);
    if (!edit.removed.length && !edit.inserted.length) {
      return respond(Object.assign({ success: true, unchanged: true, revisionId: document.revisionId }, metadata_(file)));
    }

    const index = 1 + edit.prefix;
    const requests = [];
    if (edit.removed.length) requests.push({
      deleteContentRange: { range: { startIndex: index, endIndex: index + edit.removed.length } }
    });
    if (edit.inserted.length) requests.push({
      insertText: { location: { index: index }, text: edit.inserted }
    });

    const result = Docs.Documents.batchUpdate({
      requests: requests,
      writeControl: { requiredRevisionId: request.revisionId }
    }, id);

    const updatedFile = DriveApp.getFileById(id);
    let revision = result.writeControl && result.writeControl.requiredRevisionId;
    if (!revision) {
      const latest = Docs.Documents.get(id);
      if (normalizeText_(extractPlainText_(latest)) !== newText) {
        return respond({ success: false, conflict: true, error: "Document changed after save; refresh" });
      }
      revision = latest.revisionId;
    }
    return respond(Object.assign({ success: true, revisionId: revision }, metadata_(updatedFile)));

  } catch (error) {
    const message = String(error).toLowerCase();
    if (message.includes("revision") || message.includes("writecontrol")) {
      return respond({ success: false, conflict: true, error: "Document revision changed; refresh before saving" });
    }
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function renameDocument(request) {
  if (typeof request.title !== "string" || typeof request.expectedTitle !== "string") {
    throw new Error("Missing document name");
  }
  const title = request.title.trim();
  if (!title || title.length > MAX_TITLE_LENGTH || /[\x00-\x1f\x7f]/.test(title)) {
    throw new Error("Invalid document name (maximum 200 characters)");
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("Server busy; try again");
  try {
    const file = getScopedFile(String(request.id || ""));
    const current = file.getName();
    // Idempotent retry after an interrupted response; never silently
    // overwrite a name changed by another client.
    if (current !== title && current !== request.expectedTitle) {
      return respond({ success: false, conflict: true, error: "Document name changed; refresh and retry" });
    }
    if (current !== title) file.setName(title);
    return respond(Object.assign({ success: true }, metadata_(file)));
  } finally {
    lock.releaseLock();
  }
}

function trashDocument(request) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("Server busy; try again");
  try {
    const file = getScopedFile(String(request.id || ""));
    if (typeof request.expectedModifiedTime !== "number" ||
        file.getLastUpdated().getTime() !== request.expectedModifiedTime) {
      return respond({ success: false, conflict: true, error: "Document changed; refresh the list before deleting" });
    }
    // Recoverable in Google Drive Trash; no permanent deletion.
    file.setTrashed(true);
    return respond({ success: true, id: file.getId() });
  } finally {
    lock.releaseLock();
  }
}

function respond(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
