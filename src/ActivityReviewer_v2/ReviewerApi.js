import axios from "axios";
import dayjs from "dayjs";

/**
 * The one job-API call that exists only for the reviewer: the list of jobs the user reviews.
 * Everything else (a single job, the status update, the mails, the live-update socket) is the performer's and comes
 * from "./performerShared". This file has its own small axios client because the performer's one is private to its
 * module; it uses the same base URL and the same bearer token.
 */
const client = axios.create({
  baseURL: process.env.REACT_APP_JOBAPI,
  timeout: 15000,
  headers: { "Content-Type": "application/json" },
  // Spring binds List<String> from repeated keys (groups=a&groups=b), not from axios's default "groups[]=a".
  paramsSerializer: { indexes: null },
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** "yyyy-MM-dd" in local time (the backend compares whole days; toISOString() would shift the day in IST). */
function toDateParam(value) {
  if (!value) return undefined;
  const d = dayjs(value);
  return d.isValid() ? d.format("YYYY-MM-DD") : undefined;
}

function toError(error) {
  const status = error.response?.status;
  const data = error.response?.data;
  const text = data?.error || data?.message || (error.response ? `Request failed (${status})` : "Cannot reach the server");
  const e = new Error(String(text).trim().replace(/^./, (c) => c.toUpperCase()));
  e.status = status;
  return e;
}

/**
 * GET /jobactivity/reviewer/jobs
 * Jobs in which the user is the approver (reviewer) of at least one activity, scheduled within the date range.
 * Same shape as the performer list, but the counters are the reviewer's: totalActivities = activities this user
 * reviews in the job, remainingActivities = those waiting for the user's decision (Sent For Approval / Review Started).
 * @param {{userId: string, tenantId: string, groups: string[], startRange?: Date, endRange?: Date}} filter
 * @returns {Promise<Array>} list of JobDetails
 */
export async function getJobsByReviewer({ userId, tenantId, groups, startRange, endRange }) {
  try {
    const { data } = await client.get("/jobactivity/activityreviewer/jobs", {
      params: {
        userId,
        tenantId: tenantId || "",
        groups: groups || [],
        startRange: toDateParam(startRange),
        endRange: toDateParam(endRange),
      },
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
