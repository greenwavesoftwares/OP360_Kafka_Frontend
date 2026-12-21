// Rules that only make sense on the job reviewer page. (Everything both pages need is in shared/formatters.js.)

const norm = (s) => (s ?? "").trim().toLowerCase();

/** The one job status in which the job waits for its approver's decision. */
export const JOB_REVIEW_STATUS = "sent for approval";

/** True while the job waits for a decision (Sent For Approval). Approved / rejected / running jobs do not. */
export const isAwaitingJobReview = (job) => norm(job?.jobStatus) === JOB_REVIEW_STATUS;

/** Same comparison the backend uses for "is this the approver": trimmed, case-insensitive, never empty. */
export const isSameUser = (a, b) => {
  const x = norm(a);
  return x !== "" && x === norm(b);
};

/** True when `userId` is the approver (job reviewer) of the job. */
export const isJobApproverOf = (job, userId) => isSameUser(job?.approver, userId);

/** True when `userId` may approve / reject this job right now. */
export const canDecideJob = (job, userId) => isAwaitingJobReview(job) && isJobApproverOf(job, userId);
