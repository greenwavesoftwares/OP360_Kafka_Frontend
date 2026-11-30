import React from "react";
import { Play, Square, MessageSquare, Info, UserCheck } from "lucide-react";
import Tooltip from "./Tooltip";
import StatusBadge from "./StatusBadge";
import Avatar from "./Avatar";
import { formatDateTime } from "./formatters";
import "./ActivityRow.css";

/**
 * Start/stop button for one activity. `onAdvance` receives the action to perform
 * ("START" | "STOP"); the server decides the resulting status and stamps the times.
 *
 * Shown only for the user's own activities in Not Started, Started or Rejected state; every other
 * state shows "—". The button is not disabled when the activity is blocked by sequence: the click
 * is handled by the board, which shows a toast. `busy` disables it while a request is in flight.
 */
export function ActivityActions({ activity, onAdvance, isMine, busy = false }) {
  const s = (activity.activityStatus || "").toLowerCase();
  const running = s === "started";
  const canStart = s === "not started" || s === "rejected";

  if (!isMine || !(running || canStart)) return <span className="jab-activity-action-none">—</span>;

  const tip = running ? "Mark complete" : s === "rejected" ? "Restart activity" : "Start activity";

  return (
    <Tooltip content={tip}>
      <span className="jab-activity-action-group">
        <button
          className={`jab-activity-action ${running ? "jab-activity-action--complete" : "jab-activity-action--start"}`}
          aria-label={tip}
          disabled={busy}
          onClick={() => onAdvance(running ? "STOP" : "START")}
        >
          {running ? <Square size={12} fill="currentColor" /> : <Play size={12} />}
        </button>
      </span>
    </Tooltip>
  );
}

// One row = one ActivityDetails record belonging to the selected job.
// `isMine` marks a row as belonging to the signed-in performer, so
// it can be visually highlighted in the list.
export default function ActivityRow({ activity, onAdvance, onShowDetail, onLogbookClick, isMine, busy = false }) {
  return (
    <tr className={`jab-activity-row ${isMine ? "jab-activity-row--mine" : ""}`}>
      <td className="jab-activity-row__seq">{String(activity.sequence).padStart(2, "0")}</td>

      <td>
        <div className="jab-activity-row__name">
          {activity.activityName}
          {activity.remarks && <MessageSquare size={12} className="jab-activity-row__remark-icon" />}
        </div>
      </td>

      <td>
        <div className="jab-activity-row__people">
          <Avatar name={activity.groupOrDeptName?.length>0?activity.groupOrDeptName:activity.performer} type={activity.groupOrDeptName?.length>0?"Group":"Individual"} size={22} />
          {isMine && (
            <Tooltip content="Assigned to you">
              <span className="jab-activity-row__mine-badge">
                <UserCheck size={11} />
                You
              </span>
            </Tooltip>
          )}
        </div>
      </td>
      <td>
        <div className="jab-activity-row__people">
          <Avatar name={activity.approver} type={"Individual"} size={22} />
        </div>
      </td>

      <td className="jab-activity-row__muted">
        {activity.logbook ? (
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
        <ActivityActions activity={activity} isMine={isMine} busy={busy} onAdvance={(action) => onAdvance(activity, action)} />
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