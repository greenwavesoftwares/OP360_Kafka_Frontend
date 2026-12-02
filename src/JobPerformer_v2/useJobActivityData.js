import { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { getJobsByPerformer, getJobById } from "./JobActivityApi_V2";
import { getTenantID, getUserDetailsByUserID } from "../UserModuleUpdated/UsermoduleApi";
import { fetchCurrentUser } from "./currentUser_V2";

// Wide fallback window used when no date preset is active (or one side is open).
const DEFAULT_WINDOW_MONTHS = 12;

const IDLE = { data: null, loading: false, error: null };

/** Backend ActivityDetails -> the field names the UI components read. */
function mapActivity(a) {
  return {
    ...a,
    jobID: a.jobId,
    activityStatus: a.status,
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
function mapJobSummary(job) {
  const raw = job.task?.activities;
  return Array.isArray(raw) ? { ...job, activities: raw.map(mapActivity) } : job;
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
function useAsyncData(loader, enabled, deps) {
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

  return { ...state, refreshing, reload };
}

/**
 * GET /jobactivity/performer/jobs for the given { start, end } range.
 * Either side of `range` may be null/undefined; that side falls back to the default window.
 * @returns {{ jobs: Array, loading: boolean, error: string|null, refreshing: boolean, reload: () => void }}
 */
export function useJobs(range) {
  const { data, loading, error, refreshing, reload } = useAsyncData(
    async () => {
      const startRange = range?.start ?? dayjs().subtract(DEFAULT_WINDOW_MONTHS, "month").toDate();
      const endRange = range?.end ?? dayjs().add(DEFAULT_WINDOW_MONTHS, "month").toDate();
      const jobs = await getJobsByPerformer({ ...(await getUserFilter()), startRange, endRange });
      return (jobs ?? []).map(mapJobSummary);
    },
    true,
    [range],
  );

  return { jobs: data ?? [], loading, error, refreshing, reload };
}

/**
 * GET /jobactivity/jobs/{jobId}. Idle while `jobId` is falsy.
 * @returns {{ jobDetail: Object|null, loading: boolean, error: string|null, refreshing: boolean, reload: () => void }}
 */
export function useJobDetail(jobId) {
  const { data, loading, error, refreshing, reload } = useAsyncData(
    async () => {
      const job = await getJobById({ jobId, ...(await getUserFilter()) });
      if (job === null) throw new Error("Job not found");
      return mapJobDetail(job);
    },
    Boolean(jobId),
    [jobId],
  );

  return { jobDetail: data, loading, error, refreshing, reload };
}