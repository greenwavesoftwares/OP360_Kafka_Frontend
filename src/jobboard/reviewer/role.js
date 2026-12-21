import { ClipboardCheck } from "lucide-react";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import { ActivityActions } from "./ActivityRow";
import { reviewerConfirm } from "./confirmConfig";
import { isInReview, isReviewerOf } from "./reviewerRules";

/**
 * Everything the shared job-board components need to know about the REVIEWER page.
 * Provided by reviewer/JobActivityBoard.jsx through <BoardRoleContext.Provider>.
 * See shared/BoardRoleContext.js for what each field means.
 */

// Colour = what the reviewer needs to know at a glance. Amber wins: something is waiting for MY decision.
function jobTone(job) {
  if ((job.remainingActivities ?? 0) > 0) return "attention";
  const s = (job.jobStatus || "").trim().toLowerCase();
  if (s === "completed") return "success";
  if (s === "rejected" || s === "aborted") return "danger";
  if (s === "not started") return "neutral";
  return "info";
}

export const reviewerRole = {
  id: "reviewer",
  source: "activityreviewer",

  statusFilters: ["All", "Awaiting review", "Running", "Pending", "Completed", "Rejected", "Aborted"],

  jobTone,
  waitingCount: (job) => job.remainingActivities ?? 0,
  waitingLabel: "to decide",

  jobCard: {
    totalLabel: "to review",
    remainingLabel: "awaiting review",
    attention: (stats) => (stats ? stats.remaining > 0 : false), // activities waiting for MY decision
    attentionBadge: "Needs review",
    AttentionIcon: ClipboardCheck,
  },

  flow: {
    Actions: ActivityActions,
    getMe: fetchCurrentUser, // on this page "mine" means: I am this activity's reviewer
    nodeState: (activity, me) => {
      const mine = isReviewerOf(activity, me);
      return {
        mine,
        awaiting: mine && isInReview(activity.activityStatus), // waiting for my decision
        waiting: false, // the "waiting for previous activities" lock is a performer concept; reviewers have no start
        mineTooltip: "You review this activity",
      };
    },
    actionProps: (activity, mine) => ({ isReviewer: mine }),
  },

  confirm: reviewerConfirm,
};
