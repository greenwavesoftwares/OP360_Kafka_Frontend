import React from "react";
import { MessageSquare, Info, ClipboardCheck, UserCheck } from "lucide-react";
import StatusBadge from "../shared/StatusBadge";
import { ActivityActions } from "./ActivityRow";
import { formatDateTime, isAbortableActivity, isLogbookOpenable, isResettableActivity } from "../shared/formatters";
import { isInReview } from "./reviewerRules";
import "./ActivityCard.css";
import Avatar from "../shared/Avatar";

// One card = one ActivityDetails record of the selected job: the phone counterpart of ActivityRow.
//
// Reading order, top to bottom: which activity -> what state it is in (and whether it is mine) -> who/where/when
// -> the buttons. The details are a label/value list so long e-mail addresses truncate instead of pushing the card
// wider, and the action buttons are full-width thumb targets. Hover tooltips are not used here (they do nothing on
// touch); everything they used to carry is visible text.
export default function ActivityCard({ activity, onAdvance, onShowDetail, onLogbookClick, isReviewer, canAbort = isReviewer, canReset = false, busy = false, locked = false }) {
  const performerName = activity.groupOrDeptName?.length > 0 ? activity.groupOrDeptName : activity.performer;
  const performerType = activity.groupOrDeptName?.length > 0 ? "Group" : "Individual";

  const awaiting = Boolean(isReviewer) && isInReview(activity.activityStatus);
  const hasActual = Boolean(activity.actualActivityStartTime || activity.actualActivityEndTime);
  // The footer only exists when there is something to press (approve / reject / abort, or an attachment to open).
  const showFooter = (!locked && (awaiting || (canAbort && isAbortableActivity(activity)))) || (canReset && isResettableActivity(activity)) || Boolean(activity.attachmentName);
  const logbookOpenable = activity.logbook && !locked && isLogbookOpenable(activity);

  const cls = ["jab-activity-card", isReviewer && "jab-activity-card--mine", awaiting && "jab-activity-card--awaiting"]
    .filter(Boolean)
    .join(" ");

  return (
    <article className={cls}>
      <header className="jab-activity-card__top">
        <span className="jab-activity-card__seq">{String(activity.sequence).padStart(2, "0")}</span>
        <h3 className="jab-activity-card__name">{activity.activityName}</h3>
        <button
          type="button"
          className="jab-activity-card__detail-btn"
          aria-label={`View details of ${activity.activityName}`}
          onClick={() => onShowDetail(activity)}
        >
          <Info size={16} />
        </button>
      </header>

      <div className="jab-activity-card__badges">
        <StatusBadge status={activity.activityStatus} />
        {awaiting ? (
          <span className="jab-activity-card__tag jab-activity-card__tag--awaiting">
            <ClipboardCheck size={12} />
            Needs your decision
          </span>
        ) : isReviewer ? (
          <span className="jab-activity-card__tag jab-activity-card__tag--mine">
            <UserCheck size={12} />
            You review
          </span>
        ) : null}
      </div>

      {/* Remarks used to hide behind a hover tooltip. A rejection reason is exactly what a reviewer wants to see. */}
      {activity.remarks && (
        <p className="jab-activity-card__remarks">
          <MessageSquare size={13} />
          <span>{activity.remarks}</span>
        </p>
      )}

      <dl className="jab-activity-card__details">
        <div className="jab-activity-card__row">
          <dt>Performer</dt>
          <dd>
            <Avatar name={performerName} type={performerType} size={22} tooltip={false} />
            <span className="jab-activity-card__ellipsis" title={performerName || "Unassigned"}>
              {performerName || "Unassigned"}
            </span>
            {performerType === "Group" && <span className="jab-activity-card__group-tag">Group</span>}
          </dd>
        </div>

        <div className="jab-activity-card__row">
          <dt>Reviewer</dt>
          <dd>
            <Avatar name={activity.approver} type="Individual" size={22} tooltip={false} />
            <span className="jab-activity-card__ellipsis" title={activity.approver || "Not assigned"}>
              {activity.approver || "Not assigned"}
            </span>
          </dd>
        </div>

        <div className="jab-activity-card__row">
          <dt>Logbook</dt>
          <dd>
            {logbookOpenable ? (
              <button
                type="button"
                className="jab-activity-card__logbook-link jab-activity-card__ellipsis"
                onClick={(e) => {
                  e.stopPropagation();
                  onLogbookClick?.(activity);
                }}
              >
                {activity.logbook}
              </button>
            ) : (
              <span className="jab-activity-card__ellipsis">{activity.logbook || "—"}</span>
            )}
          </dd>
        </div>

        <div className="jab-activity-card__row jab-activity-card__row--top">
          <dt>Scheduled</dt>
          <dd className="jab-activity-card__when">
            <span>{formatDateTime(activity.scheduledActivityStartTime)}</span>
            <span aria-hidden="true">–</span>
            <span>{formatDateTime(activity.scheduledActivityEndTime)}</span>
            {activity.duration ? <span className="jab-activity-card__duration">{activity.duration} min</span> : null}
          </dd>
        </div>

        {hasActual && (
          <div className="jab-activity-card__row jab-activity-card__row--top">
            <dt>Actual</dt>
            <dd className="jab-activity-card__when">
              <span>{formatDateTime(activity.actualActivityStartTime)}</span>
              <span aria-hidden="true">–</span>
              <span>{formatDateTime(activity.actualActivityEndTime)}</span>
            </dd>
          </div>
        )}
      </dl>

      {showFooter && (
        <footer className="jab-activity-card__footer">
          <ActivityActions
            activity={activity}
            isReviewer={isReviewer}
            canAbort={canAbort}
            canReset={canReset}
            busy={busy}
            locked={locked}
            labelled
            onShowDetail={onShowDetail}
            onAdvance={(action) => onAdvance(activity, action)}
          />
        </footer>
      )}
    </article>
  );
}
