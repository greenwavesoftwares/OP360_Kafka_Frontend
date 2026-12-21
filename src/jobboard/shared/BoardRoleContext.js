import { createContext, useContext } from "react";

/**
 * The one place where the performer board and the reviewer board are allowed to differ inside a shared component.
 *
 * Each board wraps its page in <BoardRoleContext.Provider value={role}> (role = performer/role.js or reviewer/role.js).
 * Shared components (Toolbar, JobCard, JobsCalendar, JobFlowDialog, ActivityFlow, ConfirmActionDialog) read what they
 * need with useBoardRole() instead of receiving a dozen props or checking "am I the performer?" themselves.
 *
 * Shape of a role (every field is required):
 *
 *   id               "performer" | "reviewer"
 *   source           value sent to the job-detail endpoint and used for the live-update socket ("performer" | "activityreviewer")
 *   statusFilters    labels of the status chips in the toolbar; "All" first
 *   jobTone(job)     "attention" | "success" | "danger" | "neutral" | "info"   (colour of a job in the calendar)
 *   waitingCount(job)  number shown as "<n> <waitingLabel>" on a calendar item (0 = nothing shown)
 *   waitingLabel     "to do" | "to decide"
 *   jobCard          { totalLabel, remainingLabel, attention(stats) -> boolean, attentionBadge, AttentionIcon }
 *   flow             { Actions, getMe, nodeState(activity, me) -> {mine, awaiting, waiting, mineTooltip},
 *                      actionProps(activity, mine, ctx) -> props merged into <Actions /> }
 *   confirm          { describe, notes, rows, reason }  (see ConfirmActionDialog)
 */
export const BoardRoleContext = createContext(null);

export function useBoardRole() {
  const role = useContext(BoardRoleContext);
  if (!role) {
    throw new Error("A shared job-board component was rendered outside <BoardRoleContext.Provider>. Wrap the page in it.");
  }
  return role;
}
