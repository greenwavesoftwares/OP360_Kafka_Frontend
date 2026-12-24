import axios from "axios";
import dayjs from "dayjs";

const BASE_URL = process.env.REACT_APP_JOBAPI;

const client = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: { "Content-Type": "application/json" },
  // Spring binds List<String> from repeated keys (groups=a&groups=b),
  // not from axios's default "groups[]=a". Requires axios >= 1.x.
  paramsSerializer: { indexes: null },
});

// Replace with your real token source, same as your other API helpers
client.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** Backend messages are lower-case sentences ("buffer time ... not over"); show them capitalised. */
function capitalize(text) {
  const t = String(text ?? "").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

/**
 * Messages for statuses whose body may carry no text (Spring Boot hides ResponseStatusException messages unless
 * server.error.include-message is set), so the user still gets a meaningful sentence.
 */
const STATUS_MESSAGES = {
  503: "The service is temporarily unavailable, please try again",
  504: "The change is queued but not confirmed yet; refresh in a moment",
};

/**
 * Normalize axios errors into a single Error with a readable message.
 * The Error carries `status` (HTTP status, undefined when the server was unreachable) and `queued`:
 * true for a 504 from a status change, meaning the command is in Kafka and WILL still be applied.
 */
function toError(error) {
  const status = error.response?.status;
  const data = error.response?.data;
  const message =
    data?.error ||
    data?.message ||
    STATUS_MESSAGES[status] ||
    (error.response ? `Request failed (${status})` : "Cannot reach the server");
  const e = new Error(capitalize(message));
  e.status = status;
  e.queued = status === 504;
  return e;
}

/**
 * Accepts a Date, dayjs object, or string; returns "yyyy-MM-dd" (or undefined).
 * The backend binds startRange / endRange with @DateTimeFormat("yyyy-MM-dd") and compares whole days (the end day is
 * inclusive), so a full ISO timestamp would be rejected with 400. Formatted in local time on purpose:
 * toISOString() is UTC and can move the date by a day in IST.
 */
function toDateParam(value) {
  if (!value) return undefined;
  const d = dayjs(value);
  return d.isValid() ? d.format("YYYY-MM-DD") : undefined;
}

/** Query params matching the Java UserDataFilter POJO. */
function buildUserParams({ userId, tenantId, groups, startRange, endRange }) {
  return {
    userId,
    tenantId: tenantId || "",
    groups: groups || [],
    startRange: toDateParam(startRange),
    endRange: toDateParam(endRange),
  };
}

/**
 * GET /jobactivity/performer/jobs
 * @param {Object} filter  fields of UserDataFilter
 * @returns {Promise<Array>} list of JobDetails
 */
export async function getJobsByPerformer(filter) {
  try {
    const { data } = await client.get("/jobactivity/performer/jobs", {
      params: buildUserParams(filter),
    });
    return data;
  } catch (error) {
    throw toError(error);
  }
}

/**
 * GET /jobactivity/activityreviewer/jobs
 * Jobs in which the user is the approver (reviewer) of at least one activity, scheduled within the date range.
 * Same shape as the performer list, but the counters are the reviewer's: totalActivities = activities this user
 * reviews in the job, remainingActivities = those waiting for the user's decision (Sent For Approval / Review Started).
 * @param {Object} filter  fields of UserDataFilter
 * @returns {Promise<Array>} list of JobDetails
 */
export async function getJobsByReviewer(filter) {
  try {
    const { data } = await client.get("/jobactivity/activityreviewer/jobs", {
      params: buildUserParams(filter),
    });
    return data;
  } catch (error) {
    if (error.response?.status === 404) {
      const e = new Error("The reviewer job list is not available on this server yet");
      e.status = 404;
      throw e;
    }
    throw toError(error);
  }
}

/**
 * GET /jobactivity/jobreviewer/jobs
 * Jobs whose approver (job reviewer) is the user, scheduled within the date range. Same shape as the other lists;
 * jobStatus tells which of them wait for the user's decision ("Sent For Approval").
 * @param {Object} filter  fields of UserDataFilter
 * @returns {Promise<Array>} list of JobDetails
 */
export async function getJobsByJobReviewer(filter) {
  try {
    const { data } = await client.get("/jobactivity/jobreviewer/jobs", {
      params: buildUserParams(filter),
    });
    return data;
  } catch (error) {
    if (error.response?.status === 404) {
      const e = new Error("The job reviewer list is not available on this server yet");
      e.status = 404;
      throw e;
    }
    throw toError(error);
  }
}

/**
 * GET /jobactivity/jobs/{jobId}
 * Returns null when the job isn't found (controller responds 404).
 * @returns {Promise<Object|null>} JobDetails
 */
export async function getJobById({ source, jobId, ...filter }) {
  try {
    const { data } = await client.get(
      `/jobactivity/jobs/${encodeURIComponent(jobId)}/${encodeURIComponent(source)}`,
      { params: buildUserParams(filter) }
    );
    return data;
  } catch (error) {
    if (error.response?.status === 404) return null;
    throw toError(error);
  }
}

/**
 * PUT /jobactivity/{tenantId}/jobs/{jobId}/activities/{activityId}/status
 * The server decides the new status and stamps actual start/stop (IST); the client never sends times.
 * @param {"START"|"STOP"|"REVIEW_START"|"APPROVE"|"REJECT"|"ABORT"} params.action
 * @returns {Promise<Object>} { jobId, activityId, activityStatus, actualActivityStartTime,
 *   actualActivityEndTime, jobStatus, actualJobStartTime, actualJobEndTime, reviewerIntimationTime }
 * A refused action (wrong state, not your activity, previous activities pending) rejects with the server's message.
 */
export async function updateActivityStatus({ tenantId, jobId, activityId, action, userId, groups, remarks }) {
  try {
    const { data } = await client.put(
      `/jobactivity/${encodeURIComponent(tenantId)}/jobs/${encodeURIComponent(jobId)}` +
        `/activities/${encodeURIComponent(activityId)}/status`,
      { action, userId, groups: groups || [], remarks }
    );
    return data;
  } catch (error) {
    throw toError(error);
  }
}

/**
 * PUT /jobactivity/{tenantId}/jobs/{jobId}/status
 * The job reviewer's decision on a job: APPROVE / REJECT when it is Sent For Approval, ABORT while it is not closed.
 * The server checks that the caller is the job's
 * approver, decides the new job status and stamps the times; the client never sends them.
 * @param {"APPROVE"|"REJECT"|"ABORT"} params.action
 * @param {string} [params.remarks]  the reason; required for REJECT and ABORT
 * @param {"Completed"} [params.jobStatus]  sent with APPROVE
 * @returns {Promise<Object>} { jobId, jobStatus, actualJobStartTime, actualJobEndTime, reviewerIntimationTime }
 * A refused decision (wrong state, not your job) rejects with the server's message.
 */
export async function updateJobStatus({ tenantId, jobId, action, userId, groups, remarks, jobStatus }) {
  try {
    const { data } = await client.put(
      `/jobactivity/${encodeURIComponent(tenantId)}/jobs/${encodeURIComponent(jobId)}/status`,
      { action, userId, groups: groups || [], remarks, jobStatus }
    );
    return data;
  } catch (error) {
    throw toError(error);
  }
}

/**
 * PUT /jobactivity/{tenantId}/jobs/{jobId}/reset (job approver only). Give `activityId` (one Completed activity) or
 * `fromSequence` (every activity from that sequence on); `remarks` is the reason and is required.
 * @returns {Promise<Object>} { jobId, jobStatus, activityIds }
 */
export async function resetJob({ tenantId, jobId, userId, activityId, fromSequence, remarks }) {
  try {
    const { data } = await client.put(
      `/jobactivity/${encodeURIComponent(tenantId)}/jobs/${encodeURIComponent(jobId)}/reset`,
      { userId, activityId, fromSequence, remarks }
    );
    return data;
  } catch (error) {
    throw toError(error);
  }
}

/**
 * PUT /jobactivity/addUpdateJobDetails/{tenantId}
 * v4 add/update of a job with its activities under task.activities. Not used by the performer board's
 * start/stop (use updateActivityStatus); meant for create/edit screens.
 */
export async function addUpdateJobDetails(tenantId, job) {
  try {
    const { data } = await client.put(`/jobactivity/addUpdateJobDetails/${encodeURIComponent(tenantId)}`, job);
    return data;
  } catch (error) {
    throw toError(error);
  }
}

/**
 * POST /jobactivity/{tenantId}/jobs/{jobId}/notify-next-performers
 * Mails (and push-notifies) the performers, or the members of the group, of the job's activities that can be
 * started now. Call it after an activity became Completed. The server works out who to tell; no body is needed
 * and identity comes from the bearer token.
 * @returns {Promise<number>} how many activities were mailed
 */
export async function sendMailForNextActivities({ tenantId, jobId }) {
  try {
    const { data } = await client.post(
      `/jobactivity/${encodeURIComponent(tenantId)}/jobs/${encodeURIComponent(jobId)}/notify-next-performers`,
    );
    return data?.notified ?? 0;
  } catch (error) {
    throw toError(error);
  }
}

/**
 * POST /jobactivity/ws-ticket
 * Short-lived ticket for the live-update WebSocket. A browser cannot send an Authorization header on a WebSocket,
 * so the page asks for a ticket here (authenticated like any other call) and puts it in the socket URL.
 * Rejects with an Error that carries `status`; 404 / 503 mean the backend has live updates switched off.
 * @returns {Promise<{ticket: string, expiresInSeconds: number}>}
 */
export async function getWsTicket(tenantId) {
  try {
    const { data } = await client.post("/jobactivity/ws-ticket", null, { params: { tenantId: tenantId || "" } });
    return data;
  } catch (error) {
    throw toError(error); // carries `status`; 404 / 503 mean live updates are off
  }
}

/**
 * ws:// or wss:// URL of the live-update socket. REACT_APP_JOBAPI_WS, if set, is a BASE URL only (e.g. wss://host/jobapi_op360);
 * "/jobactivity/ws" is appended here. Leave it unset to derive the base from REACT_APP_JOBAPI.
 */
export function jobEventsUrl(ticket, view) {
  const override = process.env.REACT_APP_JOBAPI_WS;
  let base;
  if (override) {
    base = override;
  } else {
    const u = new URL(BASE_URL || "/", window.location.href);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    base = u.toString();
  }
  // view="jobreviewer": the job reviewer page; it receives the jobs whose approver is this user.
  // view="assigner": the socket is opened from the assigner page and receives the whole job whenever a job this user
  // assigned changes. Without it (the performer page) nothing changes. It only selects the feed, it grants no access.
  const VIEWS = ["assigner", "performer", "activityreviewer", "jobreviewer"];
  const viewParam = VIEWS.includes(view) ? `&view=${view}` : "";
  return `${base.replace(/\/$/, "")}/jobactivity/ws?ticket=${encodeURIComponent(ticket)}${viewParam}`;
}

/**
 * GET /selfjobsV4/{tenantId}/pendingApprovals/{userId}
 * @returns {Promise<Array>} self jobs (AutoJob) waiting for this reviewer
 */
export async function getPendingSelfJobs({ tenantId, userId }) {
  try {
    const { data } = await client.get(
      `/selfjobsV4/${encodeURIComponent(tenantId)}/pendingApprovals/${encodeURIComponent(userId)}`,
    );
    return data ?? [];
  } catch (error) {
    throw toError(error);
  }
}

/**
 * PUT /selfjobsV4/{tenantId}/jobs/{jobId}/activities/{activityId}/status
 * The server checks the reviewer and the current status, and stamps the review times.
 * @param {"REVIEW_START"|"APPROVE"|"REJECT"} params.action
 * @param {string} [params.remarks]  the reason; required for REJECT
 */
export async function reviewSelfJob({ tenantId, jobId, activityId, action, userId, remarks }) {
  try {
    const { data } = await client.put(
      `/selfjobsV4/${encodeURIComponent(tenantId)}/jobs/${encodeURIComponent(jobId)}` +
        `/activities/${encodeURIComponent(activityId)}/status`,
      { action, userId, remarks },
    );
    return data;
  } catch (error) {
    throw toError(error);
  }
}
