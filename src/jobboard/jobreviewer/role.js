import { ClipboardCheck } from "lucide-react";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import { jobReviewerConfirm } from "./confirmConfig";
import { isAwaitingJobReview } from "./jobReviewerRules";
import { ActivityActions } from "../reviewer/ActivityRow";

/**
 * Everything the shared job-board components need to know about the JOB REVIEWER page.
 * Provided by jobreviewer/JobActivityBoard.jsx through <BoardRoleContext.Provider>.
 * See shared/BoardRoleContext.js for what each field means.
 *
 * Unlike the activity reviewer, the approval is on the job, so nothing here is about "my activities":
 * the colour, counter and attention badge of a job all follow ONE question - is the job Sent For Approval?
 */

// Amber wins: the job waits for MY decision.
function jobTone(job) {
  if (isAwaitingJobReview(job)) return "attention";
  const s = (job.jobStatus || "").trim().toLowerCase();
  if (s === "completed") return "success";
  if (s === "rejected" || s === "aborted") return "danger";
  if (s === "not started") return "neutral";
  return "info";
}

export const jobReviewerRole = {
  id: "jobreviewer",
  source: "jobreviewer",

  statusFilters: ["All", "Awaiting approval", "Running", "Pending", "Completed", "Rejected", "Aborted"],

  jobTone,
  waitingCount: (job) => (isAwaitingJobReview(job) ? 1 : 0),
  waitingLabel: "to decide",

  jobCard: {
    totalLabel: "activities",
    remainingLabel: "not completed",
    attention: (stats, job) => isAwaitingJobReview(job), // the job waits for MY decision
    attentionBadge: "Needs approval",
    AttentionIcon: ClipboardCheck,
  },

  flow: {
    Actions: ActivityActions, // with isReviewer false, the activity buttons are Abort and Reset
    getMe: fetchCurrentUser,
    nodeState: () => ({ mine: false, awaiting: false, waiting: false, mineTooltip: "" }),
    actionProps: (activity, mine, ctx) => ({ isReviewer: false, canAbort: Boolean(ctx?.canAbort), canReset: Boolean(ctx?.canReset) }),
  },

  confirm: jobReviewerConfirm,
};
