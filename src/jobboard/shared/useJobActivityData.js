import { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { getJobById } from "./JobActivityApi_V2";
import { getTenantID, getUserDetailsByUserID } from "../../UserModuleUpdated/UsermoduleApi";
import { fetchCurrentUser } from "./currentUser_V2";

// Wide fallback window used when no date preset is active (or one side is open).
const DEFAULT_WINDOW_MONTHS = 12;

const IDLE = { data: null, loading: false, error: null };

/** Backend ActivityDetails -> the field names the UI components read. */
function mapActivity(a) {
  console.log("Map activity:",a)
  return {
    ...a,
    jobID: a.jobId,
    activityStatus:a.status||a.activityStatus
  };
}

/** Backend JobDetails (activities live under `task.activities`) -> job with a flat `activities` array. */
function mapJobDetail(job) {
  return {
    ...job,
    activities: (job.task?.activities ?? []).map(mapActivity),
    // Edges of the activity flow (source must finish before target starts); empty when the task has none.
    connections: job.task?.connections ?? [],
  };
}

/** List item: same flattening, but `activities` stays undefined when the list payload has none, so "no data" != "0 activities". */
export function mapJobSummary(job) {
  const raw = job.task?.activities;
  return Array.isArray(raw) ? { ...job, activities: raw.map(mapActivity) } : job;
}

/**
 * A job pushed over the WebSocket (REST shape, activities under task.activities) -> the list-card shape: the same
 * fields as a list item (status, progress, the user's own counters ...) without the activities, so "no data" stays
 * different from "0 activities" in the list.
 */
export function pushedToSummary(job) {
  const { task, ...summary } = job; // eslint-disable-line no-unused-vars
  return summary;
}

// userId -> Promise<string[]> of group names (one lookup per user per page load).
const groupsCache = new Map();

function getUserGroups(userId) {
  if (!groupsCache.has(userId)) {
    groupsCache.set(
      userId,
      getUserDetailsByUserID(userId)
        .then((d) => (d?.group ?? []).map((g) => g.groupName).filter(Boolean))
        .catch((e) => {
          groupsCache.delete(userId); // retry next time
          console.error("Could not load user groups:", e);
          return [];
        }),
    );
  }
  return groupsCache.get(userId);
}

/**
 * Identity fields every job endpoint expects (UserDataFilter on the Java side).
 * Groups are needed both for the `mine` flag on group-assigned activities and for acting on them.
 */
export async function getUserFilter() {
  const userId = fetchCurrentUser();
  return {
    userId,
    tenantId: await getTenantID(),
    groups: await getUserGroups(userId),
  };
}

/**
 * Runs `loader` whenever `deps` change while `enabled` is true.
 * Stale responses are ignored, so quick filter/selection changes can't
 * overwrite newer data with older data.
 *
 * `reload()` refetches in the background: the current data stays on screen (no loading flash)
 * and is replaced when the new response arrives. Used after an update such as start/stop.
 */
export function useAsyncData(loader, enabled, deps) {
  const [state, setState] = useState(IDLE);
  const [tick, setTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false); // a background reload is in flight
  const silentRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setState(IDLE);
      setRefreshing(false);
      return undefined;
    }

    const silent = silentRef.current;
    silentRef.current = false;
    let cancelled = false;
    if (!silent) setState({ data: null, loading: true, error: null });
    setRefreshing(silent);

    loader()
      .then((data) => {
        if (cancelled) return;
        setState({ data, loading: false, error: null });
        setRefreshing(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setRefreshing(false);
        if (silent) console.error("Background refresh failed:", e); // keep what is on screen
        setState((prev) => (silent ? prev : { data: null, loading: false, error: e.message }));
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, tick, ...deps]);

  const reload = useCallback(() => {
    silentRef.current = true;
    setTick((t) => t + 1);
  }, []);

  // Change the loaded data in place (no request): `update(prevData) -> nextData`.
  const setData = useCallback((update) => setState((prev) => ({ ...prev, data: update(prev.data) })), []);

  return { ...state, refreshing, reload, setData };
}

/**
 * The job list of a page for the given { start, end } range. `fetchJobs` is the page's own endpoint call: it gets the
 * user filter plus { startRange, endRange } and returns the jobs (performer/usePerformerData.js and
 * reviewer/useReviewerData.js pass theirs). Either side of `range` may be null/undefined; that side falls back to the
 * default window.
 * @returns {{ jobs: Array, loading: boolean, error: string|null, refreshing: boolean, reload: () => void,
 *            upsertJob: Function, removeJob: Function, patchJob: Function }}
 */
export function useJobList(fetchJobs, range) {
  const { data, loading, error, refreshing, reload, setData } = useAsyncData(
    async () => {
      const startRange = range?.start ?? dayjs().subtract(DEFAULT_WINDOW_MONTHS, "month").toDate();
      const endRange = range?.end ?? dayjs().add(DEFAULT_WINDOW_MONTHS, "month").toDate();
      return (await fetchJobs({ ...(await getUserFilter()), startRange, endRange })) ?? [];
    },
    true,
    [range],
  );

  // Add a job to the loaded list (or refresh it if it is already there) without reloading the whole list.
  const upsertJob = useCallback(
    (job) =>
      setData((prev) => {
        const list = prev ?? [];
        const i = list.findIndex((j) => j.jobID === job.jobID);
        if (i < 0) return [job, ...list];
        const next = [...list];
        next[i] = { ...list[i], ...job };
        return next;
      }),
    [setData],
  );

  // Take a job out of the list (no request), e.g. when the user stopped being the reviewer of any of its activities.
  const removeJob = useCallback((jobId) => setData((prev) => (prev ?? []).filter((j) => j.jobID !== jobId)), [setData]);

  // Change a few fields of a job that is already in the list (no request); does nothing for an unknown job.
  const patchJob = useCallback(
    (jobId, patch) => setData((prev) => (prev ?? []).map((j) => (j.jobID === jobId ? { ...j, ...patch } : j))),
    [setData],
  );

  return { jobs: data ?? [], loading, error, refreshing, reload, upsertJob, removeJob, patchJob };
}

/**
 * Asks the server (GET /jobactivity/jobs/{jobId}, which applies the same per-user rules as the list: the user's own
 * activities and those of the user's groups) whether this job belongs to the current user.
 * @returns {Promise<Object|null>} the job in list shape, or null when it is not this user's
 */
export async function fetchVisibleJob(jobId) {
  const job = await getJobById({ source: "performer", jobId, ...(await getUserFilter()) });
  return job ? mapJobSummary(job) : null;
}

/**
 * GET /jobactivity/jobs/{jobId}/{source}. `source` is the page asking ("performer" | "activityreviewer", see role.source).
 * Idle while `jobId` is falsy.
 * @returns {{ jobDetail: Object|null, loading: boolean, error: string|null, refreshing: boolean, reload: () => void }}
 */
export function useJobDetail(source, jobId) {
  const { data, loading, error, refreshing, reload, setData } = useAsyncData(
    async () => {
      const job = await getJobById({ source, jobId, ...(await getUserFilter()) });
      if (job === null) throw new Error("Job not found");
      return mapJobDetail(job);
    },
    Boolean(jobId),
    [jobId],
  );

  // A job pushed over the WebSocket replaces the loaded one in place (no request). Ignored when it is not the open job.
  // Pushes carry no flow connections (they never change with a status), so the loaded ones are kept.
  const applyPushed = useCallback(
    (pushed) =>
      setData((prev) => {
        if (!prev || prev.jobID !== pushed.jobID) return prev;
        const next = mapJobDetail(pushed);
        const connections = pushed.task?.connections ?? prev.connections;
        return { ...prev, ...next, connections, task: { ...prev.task, ...pushed.task, connections } };
      }),
    [setData],
  );

  // Change one activity / the job itself with what an action's reply already says (no request).
  const patchActivity = useCallback(
    (activityId, patch) =>
      setData((prev) =>
        prev ? { ...prev, activities: prev.activities.map((a) => (a.activityId === activityId ? { ...a, ...patch } : a)) } : prev,
      ),
    [setData],
  );
  const patchJobDetail = useCallback((patch) => setData((prev) => (prev ? { ...prev, ...patch } : prev)), [setData]);

  return { jobDetail: data, loading, error, refreshing, reload, applyPushed, patchActivity, patchJobDetail };
}