import axios from "axios";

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

/** Normalize axios errors into a single Error with a readable message. */
function toError(error) {
  const data = error.response?.data;
  const message =
    data?.error ||
    data?.message ||
    (error.response
      ? `Request failed (${error.response.status})`
      : "Cannot reach the server");
  return new Error(capitalize(message));
}

/** Accepts a Date, dayjs object, or string; returns an ISO string (or undefined). */
function toIso(value) {
  if (!value) return undefined;
  return typeof value.toISOString === "function"
    ? value.toISOString()
    : String(value);
}

/** Query params matching the Java UserDataFilter POJO. */
function buildUserParams({ userId, tenantId, groups, startRange, endRange }) {
  return {
    userId,
    tenantId: tenantId || "",
    groups: groups || [],
    startRange: toIso(startRange),
    endRange: toIso(endRange),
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
 * GET /jobactivity/jobs/{jobId}
 * Returns null when the job isn't found (controller responds 404).
 * @returns {Promise<Object|null>} JobDetails
 */
export async function getJobById({ jobId, ...filter }) {
  try {
    const { data } = await client.get(
      `/jobactivity/jobs/${encodeURIComponent(jobId)}`,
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
 * POST /jobperform/sendMailForNextActivities
 * Mails (and push-notifies) the performers, or the members of the group, of the job's activities that are
 * available to start. Call it after an activity became Completed. The server works out who to tell.
 * @returns {Promise<string>} "Mail Sent Successfully"
 */
export async function sendMailForNextActivities({ tenantId, jobId }) {
  try {
    const { data } = await client.post("/jobperform/sendMailForNextActivities", {
      tenantid: tenantId,
      jobid: jobId,
      token: localStorage.getItem("token") ?? "",
    });
    return data;
  } catch (error) {
    throw toError(error);
  }
}
