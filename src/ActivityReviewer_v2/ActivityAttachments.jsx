import React, { useEffect, useRef, useState } from "react";
import { Paperclip, Upload, Trash2, Download, Eye } from "lucide-react";
import { getUserFilter } from "./useJobActivityData";
import DocumentViewer from "./docviewer/DocumentViewer";
import {
  uploadAttachment,
  deleteAttachment,
  viewAttachment,
  downloadAttachment,
  MAX_ATTACHMENT_BYTES,
} from "./AttachmentApi_V2";
import "./ActivityAttachments.css";

/**
 * Sidebar section for the attachment of one activity (one file per activity, as in v1). The detail panel renders it
 * only when the activity has an attachment; adding the first file is done from the Actions column. The listing only
 * tells us the name; the file is fetched from the server (MinIO) when View / Download is clicked.
 *
 * `canModify` (activity Started, job open, activity is mine) adds Replace and Delete.
 * `onChanged` lets the board refresh so the activity row/detail carries the new name.
 */
export default function ActivityAttachments({ activity, canModify, onChanged }) {
  const [name, setName] = useState(activity.attachmentName ?? null);
  const [busy, setBusy] = useState(null);
  const [viewing, setViewing] = useState(false); // per-button spinners, as in Assignee (viewingId / downloadingId)
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);
  const documentViewerRef = useRef(null);

  // The board refetches the job after a change; follow whatever it now says.
  useEffect(() => {
    setName(activity.attachmentName ?? null);
  }, [activity.attachmentName, activity.activityId]);

  const makeRef = async () => {
    const user = await getUserFilter();
    return {
      tenantId: user.tenantId,
      userId: user.userId,
      groups: user.groups,
      jobId: activity.jobId ?? activity.jobID,
      activityId: activity.activityId,
    };
  };

  const run = async (label, work) => {
    setError(null);
    setBusy(label);
    try {
      await work(await makeRef());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const handleFile = (fileList) => {
    const file = fileList?.[0];
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    run(`Uploading ${file.name}…`, async (ref) => {
      const result = await uploadAttachment(ref, file, (p) => setBusy(`Uploading ${file.name}… ${p}%`));
      setName(result.attachmentName);
      onChanged?.({ attachmentName: result.attachmentName ?? null });
    });
  };

  const handleDelete = () => {
    if (!window.confirm(`Delete "${name}"?`)) return;
    run("Deleting…", async (ref) => {
      await deleteAttachment(ref);
      setName(null);
      onChanged?.({ attachmentName: null });
    });
  };

  const handleView = async () => {
    if (viewing || downloading) return;
    setError(null);
    setViewing(true);
    try {
      await viewAttachment(await makeRef(), name, documentViewerRef);
    } catch (e) {
      setError(e.message || "Unable to open file");
    } finally {
      setViewing(false);
    }
  };

  const handleDownload = async () => {
    if (viewing || downloading) return;
    setError(null);
    setDownloading(true);
    try {
      await downloadAttachment(await makeRef(), name);
    } catch (e) {
      setError(e.message || "Unable to download file");
    } finally {
      setDownloading(false);
    }
  };

  const disabled = Boolean(busy) || viewing || downloading;

  if (!name) return null; // deleted just now (or nothing attached): the section disappears

  return (
    <div className="jab-attachments">
      <div className="jab-attachments__head">
        <p className="jab-attachments__label">
          <Paperclip size={12} /> Attachment
        </p>
        {canModify && (
          <>
            <input ref={inputRef} type="file" hidden onChange={(e) => handleFile(e.target.files)} />
            <button type="button" className="jab-attachments__add" disabled={disabled} onClick={() => inputRef.current?.click()}>
              <Upload size={12} /> Replace
            </button>
          </>
        )}
      </div>

      {busy && <p className="jab-attachments__note" role="status">{busy}</p>}
      {error && <p className="jab-attachments__note jab-attachments__note--error" role="alert">{error}</p>}

      {name ? (
        <div className="jab-attachments__item">
          <div className="jab-attachments__meta">
            <span className="jab-attachments__name" title={name}>{name}</span>
          </div>
          <button type="button" className="jab-attachments__icon" aria-label={`View ${name}`} title="View" disabled={disabled}
            onClick={handleView}>
            {viewing ? <span className="jab-attachments__spinner" /> : <Eye size={14} />}
          </button>
          <button type="button" className="jab-attachments__icon" aria-label={`Download ${name}`} title="Download" disabled={disabled}
            onClick={handleDownload}>
            {downloading ? <span className="jab-attachments__spinner" /> : <Download size={14} />}
          </button>
          {canModify && (
            <button type="button" className="jab-attachments__icon jab-attachments__icon--danger" aria-label="Delete"
              disabled={disabled} onClick={handleDelete}>
              <Trash2 size={14} />
            </button>
          )}
        </div>
      ) : null}

      {canModify && (
        <p className="jab-attachments__note">Max {Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB. Replacing overwrites the current file.</p>
      )}

      {/* Mounted once, driven by ref (same pattern as the Assignee comments / documentation dialogs). */}
      <DocumentViewer ref={documentViewerRef} hideTrigger />
    </div>
  );
}
