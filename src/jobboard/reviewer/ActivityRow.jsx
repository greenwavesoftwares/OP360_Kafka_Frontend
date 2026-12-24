import React from "react";
import { ClipboardCheck, Check, X, MessageSquare, Info, UserCheck, Paperclip, Ban, RotateCcw } from "lucide-react";
import StatusBadge from "../shared/StatusBadge";
import { formatDateTime, isAbortableActivity, isLogbookOpenable, isResettableActivity } from "../shared/formatters";
import { isInReview } from "./reviewerRules";
import "../shared/ActivityRow.css";
import Avatar from "../shared/Avatar";
import Tooltip from "../shared/Tooltip";

/**
 * Review buttons for one activity. `onAdvance` receives the action to perform
 * ("REVIEW_START" | "APPROVE" | "REJECT"); the server decides the resulting status and stamps the times.
 *
 *   Sent For Approval  ->  Start review, Approve, Reject
 *   Review Started     ->  Approve, Reject
 *   anything else      ->  "—"
 *
 * Abort is separate: shown on every activity that is not Completed / Aborted when `canAbort` is set (defaults to
 * `isReviewer`; the job reviewer page passes it on its own).
 * Reset (job reviewer page only, `canReset`): shown on a Completed activity, also on a Rejected job.
 *
 * Shown only to the activity's own reviewer (`isReviewer`). Approve and Reject open a confirmation first (the board
 * handles that); Reject also asks for the reason. `busy` disables the buttons while a request is in flight and
 * `locked` (a Rejected / Aborted job) removes them.
 *
 * `labelled` adds the word next to each icon (used on the roomier mobile cards; the table row and the flow node stay
 * icon-only with a tooltip).
 *
 * An attachment is read-only here: the paperclip is only a mark that opens the detail panel, where the file can be
 * viewed or downloaded. A reviewer never adds or replaces files.
 */
export function ActivityActions({ activity, onAdvance, isReviewer, canAbort = isReviewer, canReset = false, busy = false, locked = false, labelled = false, onShowDetail }) {
  const s = (activity.activityStatus || "").trim().toLowerCase();
  const canAct = !locked && Boolean(isReviewer) && isInReview(s);
  const canStartReview = canAct && s === "sent for approval";
  const showAbort = !locked && Boolean(canAbort) && isAbortableActivity(activity);
  const showReset = Boolean(canReset) && isResettableActivity(activity); // not tied to `locked`: a Rejected job can be reset
  const hasAttachment = Boolean(activity.attachmentName);
  const cls = (tone) => `jab-activity-action jab-activity-action--${tone} ${labelled ? "jab-activity-action--labelled" : ""}`;

  // Labelled buttons already say what they do, and a hover tooltip means nothing on a touch screen.
  const tip = (content, el) => (labelled ? el : <Tooltip content={content}>{el}</Tooltip>);

  if (!canAct && !showAbort && !showReset && !hasAttachment) return <span className="jab-activity-action-none">—</span>;

  return (
    <span className="jab-activity-action-group">
      {/* {canStartReview && (
        <Tooltip content="Start review">
          <button
            className={cls("review")}
            aria-label="Start review"
            disabled={busy}
            onClick={() => onAdvance("REVIEW_START")}
          >
            <ClipboardCheck size={12} />
            {labelled && <span>Start review</span>}
          </button>
        </Tooltip>
      )} */}
      {canAct && (
        <>
          {tip(
            "Approve",
            <button className={cls("approve")} aria-label="Approve activity" disabled={busy} onClick={() => onAdvance("APPROVE")}>
              <Check size={labelled ? 15 : 13} />
              {labelled && <span>Approve</span>}
            </button>,
          )}
          {tip(
            "Reject",
            <button className={cls("reject")} aria-label="Reject activity" disabled={busy} onClick={() => onAdvance("REJECT")}>
              <X size={labelled ? 15 : 13} />
              {labelled && <span>Reject</span>}
            </button>,
          )}
        </>
      )}
      {showAbort &&
        tip(
          "Abort",
          <button type="button" className={cls("abort")} aria-label="Abort activity" disabled={busy} onClick={() => onAdvance("ABORT")}>
            <Ban size={labelled ? 15 : 13} />
            {labelled && <span>Abort</span>}
          </button>,
        )}
      {showReset &&
        tip(
          "Reset",
          <button type="button" className={cls("abort")} aria-label="Reset activity" disabled={busy} onClick={() => onAdvance("RESET")}>
            <RotateCcw size={labelled ? 15 : 13} />
            {labelled && <span>Reset</span>}
          </button>,
        )}
      {hasAttachment && (
        tip(
          `Attachment: ${activity.attachmentName}`,
          <button
            type="button"
            className="jab-activity-action jab-activity-action--attach jab-activity-action--attached"
            aria-label={`Open details, attachment: ${activity.attachmentName}`}
            title={`Attachment: ${activity.attachmentName}`}
            onClick={() => onShowDetail?.(activity)}
          >
            <Paperclip size={labelled ? 15 : 12} />
          </button>,
        )
      )}
    </span>
  );
}

// One row = one ActivityDetails record belonging to the selected job.
// `isReviewer` marks a row whose reviewer is the signed-in user, so it can be highlighted in the list.
export default function ActivityRow({ activity, onAdvance, onShowDetail, onLogbookClick, isReviewer, canAbort, canReset, busy = false, locked = false }) {
  return (
    <tr className={`jab-activity-row ${isReviewer ? "jab-activity-row--mine" : ""} ${isReviewer && isInReview(activity.activityStatus) ? "jab-activity-row--awaiting" : ""}`}>
      <td className="jab-activity-row__seq">{String(activity.sequence).padStart(2, "0")}</td>

      <td>
        <div className="jab-activity-row__name">
          {activity.activityName}
          {activity.remarks && (
            <Tooltip content={activity.remarks}>
              <MessageSquare size={12} className="jab-activity-row__remark-icon" />
            </Tooltip>
          )}
        </div>
      </td>

      <td>
        <div className="jab-activity-row__people">
          <Avatar name={activity.groupOrDeptName?.length>0?activity.groupOrDeptName:activity.performer} type={activity.groupOrDeptName?.length>0?"Group":"Individual"} size={22} />
        </div>
      </td>
      <td>
        <div className="jab-activity-row__people">
          <Avatar name={activity.approver} type={"Individual"} size={22} />
          {isReviewer && (
            <Tooltip content="You review this activity">
              <span className="jab-activity-row__mine-badge">
                <UserCheck size={11} />
                You
              </span>
            </Tooltip>
          )}
        </div>
      </td>

      <td className="jab-activity-row__muted">
        {activity.logbook && !locked && isLogbookOpenable(activity) ? (
          <button
            type="button"
            className="jab-activity-row__logbook-link"
            onClick={(e) => {
              e.stopPropagation();
              onLogbookClick?.(activity);
            }}
          >
            {activity.logbook}
          </button>
        ) : activity.logbook ? (
          activity.logbook
        ) : (
          "—"
        )}
      </td>
      <td className="jab-activity-row__muted">{formatDateTime(activity.scheduledActivityStartTime)}</td>
      <td className="jab-activity-row__muted">{formatDateTime(activity.scheduledActivityEndTime)}</td>
      <td className="jab-activity-row__muted">{formatDateTime(activity.actualActivityStartTime)}</td>
      <td className="jab-activity-row__muted">{formatDateTime(activity.actualActivityEndTime)}</td>

      <td>
        <StatusBadge status={activity.activityStatus} />
      </td>

      <td>
        <ActivityActions activity={activity} isReviewer={isReviewer} canAbort={canAbort} canReset={canReset} busy={busy} locked={locked} onShowDetail={onShowDetail} onAdvance={(action) => onAdvance(activity, action)} />
      </td>

      <td>
        <Tooltip content="View activity details">
          <button className="jab-activity-row__detail-btn" aria-label="View activity details" onClick={() => onShowDetail(activity)}>
            <Info size={13} />
          </button>
        </Tooltip>
      </td>
    </tr>
  );
}
