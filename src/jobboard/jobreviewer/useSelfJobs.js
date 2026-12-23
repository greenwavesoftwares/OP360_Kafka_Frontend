import { useCallback } from "react";
import { getPendingSelfJobs } from "../shared/JobActivityApi_V2";
import { getUserFilter, useAsyncData } from "../shared/useJobActivityData";
import { fetchCurrentUser } from "../shared/currentUser_V2";

const norm = (v) => (v ?? "").trim().toLowerCase();
const PENDING = ["sent for approval", "review started"];

/** Self jobs waiting for the signed-in reviewer. Loaded once, then kept current by the records the server sends. */
export function useSelfJobs() {
  const { data, loading, error, refreshing, reload, setData } = useAsyncData(
    async () => getPendingSelfJobs(await getUserFilter()),
    true,
    [],
  );

  // Put one changed record into the list, or take it out once it no longer waits for this reviewer.
  const apply = useCallback(
    (job) => {
      const mine = norm(job.reviewer) === norm(fetchCurrentUser()) && PENDING.includes(norm(job.status));
      setData((rows) => {
        if (!rows) return rows;
        const same = (r) => r.jobid === job.jobid && r.activityid === job.activityid;
        if (!mine) return rows.filter((r) => !same(r));
        return rows.some(same) ? rows.map((r) => (same(r) ? job : r)) : [job, ...rows];
      });
    },
    [setData],
  );

  return { selfJobs: data ?? [], loading, error, refreshing, reload, apply };
}
