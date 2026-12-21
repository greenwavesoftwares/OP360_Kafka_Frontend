import axios from "axios";

/**
 * The one attachment of an activity - kept apart from JobActivityApi_V2.js, like its controller on the server.
 *
 * Everything goes through the main API (REACT_APP_JOBAPI); the browser never talks to MinIO. The server stores the
 * file in MinIO and keeps only its key in the database. Nothing is fetched from MinIO until view() / download()
 * is called, the activity listing carries just the file's name (`attachmentName`).
 *
 *   POST   /jobactivity/{tenant}/jobs/{job}/activities/{activity}/attachment   multipart: file, userId, groups
 *   GET    ...same url...?userId=..&inline=true|false                          streams the file
 *   DELETE ...same url...?userId=..&groups=..
 */

const client = axios.create({
  baseURL: process.env.REACT_APP_JOBAPI,
  timeout: 120000,
  paramsSerializer: { indexes: null }, // groups=a&groups=b, as Spring expects
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const MAX_ATTACHMENT_BYTES = Number(process.env.REACT_APP_MAX_ATTACHMENT_MB || 10) * 1024 * 1024;

/**
 * The in-app DocumentViewer (same one the Assignee screens use) picks its renderer from the file's MIME type, so a
 * blob that comes back untyped (octet-stream) is re-typed from the file name's extension.
 */
const MIME_BY_EXT = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  txt: "text/plain",
  log: "text/plain",
  json: "application/json",
  md: "text/markdown",
  eml: "message/rfc822",
};

function withKnownType(blob, fileName) {
  if (blob.type && !/^application\/octet-stream/i.test(blob.type)) return blob;
  const type = MIME_BY_EXT[String(fileName || "").split(".").pop()?.toLowerCase()];
  return type ? new Blob([blob], { type }) : blob;
}

const enc = encodeURIComponent;
const urlOf = ({ tenantId, jobId, activityId }) =>
  `/jobactivity/${enc(tenantId)}/jobs/${enc(jobId)}/activities/${enc(activityId)}/attachment`;

/** A failed blob download carries its JSON error as a Blob; read it so the user sees the real message. */
async function toError(error) {
  let data = error.response?.data;
  if (data instanceof Blob) {
    try {
      data = JSON.parse(await data.text());
    } catch {
      data = null;
    }
  }
  const status = error.response?.status;
  const fallback = {
    503: "The service is temporarily unavailable, please try again",
    504: "The change is queued but not confirmed yet; refresh in a moment",
  }[status];
  const message =
    data?.error || data?.message || fallback || (error.response ? `Request failed (${status})` : "Cannot reach the server");
  const t = String(message).trim();
  const e = new Error(t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  e.status = status;
  e.queued = status === 504; // queued in Kafka, will still be applied
  return e;
}

/**
 * Attach a file, replacing the current one (the server removes the old file from MinIO).
 * @param {{tenantId, jobId, activityId, userId, groups}} ref
 * @returns {Promise<{jobId, activityId, attachmentName}>}
 */
export async function uploadAttachment(ref, file, onProgress) {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(`"${file.name}" is larger than ${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB`);
  }
  const form = new FormData();
  form.append("file", file);
  form.append("userId", ref.userId);
  (ref.groups || []).forEach((g) => form.append("groups", g));
  try {
    const { data } = await client.post(urlOf(ref), form, {
      onUploadProgress: (e) => e.total && onProgress?.(Math.round((e.loaded / e.total) * 100)),
    });
    return data;
  } catch (error) {
    throw await toError(error);
  }
}

export async function deleteAttachment(ref) {
  try {
    const { data } = await client.delete(urlOf(ref), { params: { userId: ref.userId, groups: ref.groups || [] } });
    return data;
  } catch (error) {
    throw await toError(error);
  }
}

/** Fetches the file from the server (and so from MinIO) - call only when the user asks to view / download it. */
async function fetchAttachment(ref, inline) {
  try {
    const res = await client.get(urlOf(ref), {
      params: { userId: ref.userId, inline },
      responseType: "blob",
      timeout: 0,
    });
    return res.data; // Blob, typed from the response Content-Type
  } catch (error) {
    throw await toError(error);
  }
}

/**
 * Fetches the file and shows it in the shared in-app DocumentViewer dialog (PDF, Word, Excel, images, text, mail),
 * (the same viewer used in the Assignee project, copied into ./docviewer). The viewer's own header has Download for the opened file.
 * @param {React.RefObject} documentViewerRef ref to a mounted <DocumentViewer hideTrigger />
 */
export async function viewAttachment(ref, fileName, documentViewerRef) {
  const viewer = documentViewerRef?.current;
  if (!viewer?.openBlob) throw new Error("The document viewer is not available");
  const blob = withKnownType(await fetchAttachment(ref, true), fileName);
  try {
    await viewer.openBlob(blob, fileName);
  } catch {
    throw new Error("Unable to preview file");
  }
}

export async function downloadAttachment(ref, fileName) {
  saveBlob(await fetchAttachment(ref, false), fileName);
}

function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName || "attachment";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
