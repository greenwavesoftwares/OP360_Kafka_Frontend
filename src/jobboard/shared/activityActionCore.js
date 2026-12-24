import { isJobLocked } from "./formatters";
import { getUserFilter } from "./useJobActivityData";
import { updateActivityStatus } from "./JobActivityApi_V2";

/**
 * The part of "do something to one activity" that is identical for performers and reviewers:
 *
 *   locked-job check -> (role validation) -> PUT .../status (the server decides the new status, stamps the times and
 *   rolls the job up) -> mails / push notifications, best effort.
 *
 * What differs is passed in by performer/activityActions.jsx and reviewer/activityActions.jsx:
 *   allowedActions   actions this page may send (omit to allow all)
 *   validate         ({ job, activity, action }) => void | Promise<void>; throw ActionBlockedError to stop
 *                    (performer: logbook guards on STOP, reviewer: reason required on REJECT)
 *   remarks          text stored on the activity (the reviewer's rejection reason); undefined sends nothing
 *   notify           ({ job, activity, result, action }) => Promise<void>, run after the status is saved
 */

export const ACTION = Object.freeze({
  START: "START",
  STOP: "STOP",
  REVIEW_START: "REVIEW_START",
  APPROVE: "APPROVE",
  REJECT: "REJECT",
  ABORT: "ABORT",
  RESET: "RESET",
});

/** Thrown when a client-side check stops the action. The message is safe to show to the user. */
export class ActionBlockedError extends Error {}

/**
 * @returns {Promise<Object>} the server's ActivityStatusResult (new status + actual times + job status)
 * @throws {ActionBlockedError | Error} message is safe to show to the user
 */
export async function runActivityAction({
  job,
  activity,
  action,
  remarks,
  allowedActions,
  notAllowedMessage = "This action is not available on this page",
  validate,
  notify,
}) {
  if (isJobLocked(job)) {
    throw new ActionBlockedError(`No actions are allowed on a ${job.jobStatus} job`);
  }
  if (allowedActions && !allowedActions.includes(action)) {
    throw new ActionBlockedError(notAllowedMessage);
  }
  if (validate) await validate({ job, activity, action });

  const user = await getUserFilter();

  const result = await updateActivityStatus({
    tenantId: user.tenantId,
    jobId: activity.jobId ?? activity.jobID ?? job.jobID,
    activityId: activity.activityId,
    action,
    userId: user.userId,
    groups: user.groups,
    remarks,
  });

  // The status is saved. Mails are best-effort: a mail failure must not look like a failed update.
  if (notify) notify({ job, activity, result, action }).catch((e) => console.error("Notification failed:", e));
  return result;
}
