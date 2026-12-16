import { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { getJobsByReviewer } from "./ReviewerApi";
import { getUserFilter, pushedToSummary, fetchCurrentUser } from "./performerShared";
import { isReviewerOf, isInReview } from "./formatters";

// Wide fallback window used when no date preset is active (or one side is open): same as the performer board.
const DEFAULT_WINDOW_MONTHS = 12;

/**
 * The reviewer's job list: GET /jobactivity/reviewer/jobs for the given { start, end } range. It offers the same
 * functions as the performer's useJobs (reload in the background, upsertJob, patchJob) plus removeJob.
 * Either side of `range` may be null/undefined; that side falls back to the default window. Stale responses are
 * ignored, so quick filter changes cannot overwrite newer data with older data.
 * @returns {{ jobs: Array, loading: boolean, error: string|null, refreshing: boolean, reload: () => void,
 *            upsertJob: Function, removeJob: Function, patchJob: Function }}
 */
export function useReviewerJobs(range) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [tick, setTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false); // a background reload is in flight
  const silentRef = useRef(false);

  useEffect(() => {
    const silent = silentRef.current; // a reload() keeps the current data on screen (no loading flash)
    silentRef.current = false;
    let cancelled = false;
    if (!silent) setState({ data: null, loading: true, error: null });
    setRefreshing(silent);

    (async () => {
      const startRange = range?.start ?? dayjs().subtract(DEFAULT_WINDOW_MONTHS, "month").toDate();
      const endRange = range?.end ?? dayjs().add(DEFAULT_WINDOW_MONTHS, "month").toDate();
      return (await getJobsByReviewer({ ...(await getUserFilter()), startRange, endRange })) ?? [];
    })()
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
  }, [range, tick]);

  const reload = useCallback(() => {
    silentRef.current = true;
    setTick((t) => t + 1);
  }, []);

  // Change the loaded list in place (no request): `update(prevList) -> nextList`.
  const setData = useCallback((update) => setState((prev) => ({ ...prev, data: update(prev.data) })), []);

  // Add a job to the list (or refresh it if it is already there) without reloading the whole list.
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

  return { jobs: state.data ?? [], loading: state.loading, error: state.error, refreshing, reload, upsertJob, removeJob, patchJob };
}

/**
 * A pushed job -> the reviewer's list card, or null when the signed-in user reviews none of its activities.
 * The reviewer's counters are counted here from the pushed activities (totalActivities = activities I review,
 * remainingActivities = those waiting for my decision), so the card is right whatever the server put in those two
 * fields. A push without an activities array cannot be judged and passes through as it came.
 */
export function pushedToReviewerSummary(job) {
  const summary = pushedToSummary(job);
  const activities = job.task?.activities;
  if (!Array.isArray(activities)) return summary;
  const me = fetchCurrentUser();
  const mine = activities.filter((a) => isReviewerOf(a, me));
  if (mine.length === 0) return null;
  return {
    ...summary,
    totalActivities: mine.length,
    remainingActivities: mine.filter((a) => isInReview(a.status ?? a.activityStatus)).length,
  };
}
