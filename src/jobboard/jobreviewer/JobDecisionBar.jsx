import React from "react";
import { ClipboardCheck, Check, X, Lock, CircleCheck, Hourglass, Loader2, Ban, RotateCcw } from "lucide-react";
import { isAwaitingJobReview } from "./jobReviewerRules";
import { isAbortableJob, isResettableJob, resetPoints } from "../shared/formatters";
import "./JobDecisionBar.css";

/**
 * The job reviewer's one place to decide: Approve / Reject / Abort / Reset the whole job.
 *
 *   Sent For Approval + I am the approver  ->  amber bar with the three buttons
 *   Completed / Rejected / Aborted         ->  quiet bar that says where the job ended
 *   Not Started / Started                  ->  quiet bar: not ready for a decision yet; the approver can Abort
 *
 * The approver also gets Reset (any job that is not Aborted and has something to reset).
 *
 * The buttons only call `onDecide(action)`; the board opens the confirmation dialog (reject and abort also ask for
 * the reason) and sends the request.
 */
export default function JobDecisionBar({ job, canDecide, canAbort = false, busy = false, onDecide }) {
  const abortButton = canAbort && isAbortableJob(job) && (
    <button type="button" className="jab-job-decision__btn jab-job-decision__btn--abort" disabled={busy} onClick={() => onDecide("ABORT")}>
      <Ban size={15} />
      Abort job
    </button>
  );
  const resetButton = canAbort && isResettableJob(job) && resetPoints(job.activities).length > 0 && (
    <button type="button" className="jab-job-decision__btn jab-job-decision__btn--abort" disabled={busy} onClick={() => onDecide("RESET")}>
      <RotateCcw size={15} />
      Reset job
    </button>
  );

  if (canDecide) {
    return (
      <div className="jab-job-decision jab-job-decision--attention" role="region" aria-label="Job decision">
        <span className="jab-job-decision__icon">
          <ClipboardCheck size={18} />
        </span>
        <div className="jab-job-decision__text">
          <p className="jab-job-decision__title">This job is waiting for your approval</p>
          <p className="jab-job-decision__sub">Check the activities below, then approve, reject or abort the job.</p>
        </div>
        <div className="jab-job-decision__buttons">
          {resetButton}
          {abortButton}
          <button type="button" className="jab-job-decision__btn jab-job-decision__btn--reject" disabled={busy} onClick={() => onDecide("REJECT")}>
            <X size={15} />
            Reject
          </button>
          <button type="button" className="jab-job-decision__btn jab-job-decision__btn--approve" disabled={busy} onClick={() => onDecide("APPROVE")}>
            {busy ? <Loader2 size={15} className="jab-spin" /> : <Check size={15} />}
            Approve
          </button>
        </div>
      </div>
    );
  }

  const status = (job.jobStatus || "").trim();
  const s = status.toLowerCase();
  let Icon = Hourglass;
  let text = `This job is ${status || "not sent for approval"}. It can be decided once it is Sent For Approval.`;
  if (s === "completed") {
    Icon = CircleCheck;
    text = "This job is Completed. No further decision is needed.";
  } else if (s === "rejected" || s === "aborted") {
    Icon = Lock;
    text = `This job is ${status}. ${s === "rejected" ? "Reset it to have the work done again." : "It is view-only."}`;
  } else if (isAwaitingJobReview(job)) {
    // Sent For Approval, but the signed-in user is not its approver.
    text = "This job is waiting for its approver. Only the approver can approve or reject it.";
  }
  return (
    <div className="jab-job-decision" role="status">
      <span className="jab-job-decision__icon">
        <Icon size={16} />
      </span>
      <p className="jab-job-decision__sub">{text}</p>
      {(resetButton || abortButton) && (
        <div className="jab-job-decision__buttons jab-job-decision__buttons--end">
          {resetButton}
          {abortButton}
        </div>
      )}
    </div>
  );
}
