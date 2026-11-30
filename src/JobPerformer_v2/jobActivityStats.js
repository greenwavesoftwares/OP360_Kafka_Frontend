// Activity counts for a job card.
//
// The list endpoint (GET /jobactivity/performer/jobs) sends the counts as properties on each job:
//   totalActivities, remainingActivities (remaining = not Completed / Aborted), progress (% completed).
// When the job also carries its activities (the single-job fetch), those are counted instead, since they
// are the freshest data on screen.

const FINISHED = new Set(["completed", "aborted"]);
const norm = (s) => (s || "").trim().toLowerCase();
const isNum = (n) => typeof n === "number" && Number.isFinite(n);

/**
 * @returns {{ total:number, completed:number, remaining:number, percent:number } | null}
 *          null when the job has neither activities nor backend counts, so the UI shows "—", not a false 0.
 */
export function getActivityStats(job) {
  if (Array.isArray(job?.activities)) {
    const list = job.activities;
    const status = (a) => norm(a.activityStatus ?? a.status);
    const total = list.length;
    const completed = list.filter((a) => status(a) === "completed").length;
    const remaining = list.filter((a) => !FINISHED.has(status(a))).length;
    return { total, completed, remaining, percent: total ? Math.round((completed / total) * 100) : 0 };
  }

  if (isNum(job?.totalActivities) && isNum(job?.remainingActivities)) {
    const total = job.totalActivities;
    const remaining = job.remainingActivities;
    return {
      total,
      completed: Math.max(total - remaining, 0),
      remaining,
      percent: isNum(job.progress) ? job.progress : total ? Math.round(((total - remaining) / total) * 100) : 0,
    };
  }

  return null;
}
