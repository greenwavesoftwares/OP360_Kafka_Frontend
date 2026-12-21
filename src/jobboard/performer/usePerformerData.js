import { getJobsByPerformer } from "../shared/JobActivityApi_V2";
import { mapJobSummary, useJobList } from "../shared/useJobActivityData";

/**
 * GET /jobactivity/performer/jobs for the given { start, end } range.
 * Either side of `range` may be null/undefined; that side falls back to the default window.
 * @returns {{ jobs: Array, loading: boolean, error: string|null, refreshing: boolean, reload: () => void,
 *            upsertJob: Function, removeJob: Function, patchJob: Function }}
 */
export function useJobs(range) {
  return useJobList(async (filter) => ((await getJobsByPerformer(filter)) ?? []).map(mapJobSummary), range);
}
