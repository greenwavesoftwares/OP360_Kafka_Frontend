import { ActivityActions } from "./ActivityRow";
import { performerConfirm } from "./confirmConfig";

/**
 * Everything the shared job-board components need to know about the PERFORMER page.
 * Provided by performer/JobActivityBoard.jsx through <BoardRoleContext.Provider>.
 * See shared/BoardRoleContext.js for what each field means.
 */

// Colour = what the performer needs to know at a glance. Amber wins: I still have activities to do in this job
// (remainingActivities counts MY activities that are not Completed / Aborted).
function jobTone(job) {
  const s = (job.jobStatus || "").trim().toLowerCase();
  const closed = s === "completed" || s === "rejected" || s === "aborted";
  if (!closed && (job.remainingActivities ?? 0) > 0) return "attention";
  if (s === "completed") return "success";
  if (s === "rejected" || s === "aborted") return "danger";
  if (s === "not started") return "neutral";
  return "info";
}

export const performerRole = {
  id: "performer",
  source: "performer",

  // "To do" = jobs in which I still have activities to perform.
  statusFilters: ["All", "To do", "Running", "Pending", "Completed", "Rejected", "Aborted"],

  jobTone,
  waitingCount: (job) => (jobTone(job) === "attention" ? job.executableActivities ?? 0 : 0),
  waitingLabel: "to do",

  jobCard: {
    totalLabel: "assigned",
    remainingLabel: "remaining",
    attention: () => false,
    attentionBadge: null,
    AttentionIcon: null,
  },

  flow: {
    Actions: ActivityActions,
    getMe: null,
    nodeState: (activity) => {
      const status = (activity.activityStatus || "").trim().toLowerCase();
      return {
        mine: activity.mine ?? false,
        awaiting: false,
        waiting: !activity.enableActivityPerformance && status === "not started",
        mineTooltip: "Assigned to you",
      };
    },
    actionProps: (activity, mine, ctx) => ({ isMine: mine, attachLocked: ctx?.attachLocked, onAttachFile: ctx?.onAttachFile }),
  },

  confirm: performerConfirm,
};
