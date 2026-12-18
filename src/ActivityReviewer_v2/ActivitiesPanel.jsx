import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ListChecks, ArrowLeft, Wrench, UserCheck, X, Lock, List, GitBranch, RefreshCw, ClipboardCheck } from "lucide-react";
import ActivityRow from "./ActivityRow";
import ActivityCard from "./ActivityCard";
import StatusBadge from "./StatusBadge";
import ActivityFilterBar, {
  ActivityFilterChip,
  EMPTY_ACTIVITY_FILTERS,
  buildActivityFilterOptions,
  applyActivityFilters,
  isActivityFilterActive,
} from "./ActivityFilterBar";
import { isJobLocked, isInReview, isReviewerOf } from "./formatters";
import "./ActivitiesPanel.css";
import { Avatar, PriorityTag, SectionLoader, Tooltip, fetchCurrentUser } from "./performerShared";

// The flow view pulls in React Flow, so it is only downloaded when someone opens it.
const ActivityFlow = lazy(() => import("./ActivityFlow"));

// Which presentation of the activities is shown. Kept in the URL (?view=flow) so it survives the trip to the
// logbook form and back, like ?job= does.
export const VIEW_PARAM = "view";
const VIEWS = { LIST: "list", FLOW: "flow" };

const COLUMNS = ["Seq", "Activity", "Performer", "Reviewer", "Logbook", "Sched. start", "Sched. end", "Actual start", "Actual end", "Status", "Actions", ""];

// Which filter field (if any) a given column header owns, and which side
// its popover should hang from. Columns past the halfway point align
// their popover to the right so it doesn't overflow the table's edge.
// "Logbook" carries the "asset" filter since that's the closest visible
// column to the underlying data it searches (see ActivityFilterBar).
const COLUMN_FILTER_FIELDS = {
  Seq: { key: "seq", label: "Seq", align: "left" },
  Activity: { key: "name", label: "Activity", align: "left" },
  Performer: { key: "performer", label: "Performer", align: "left" },
  Reviewer: { key: "reviewer", label: "Reviewer", align: "left" },
  Logbook: { key: "logbook", label: "Logbook", align: "left" },
  "Sched. start": { key: "startDate", label: "Scheduled start", align: "right" },
  "Sched. end": { key: "endDate", label: "Scheduled end", align: "right" },
  Status: { key: "status", label: "Status", align: "right" },
};

function RefreshButton({ onRefresh, refreshing = false, className = "" }) {
  return (
    <button
      type="button"
      className={`jab-activities-panel__refresh ${className}`.trim()}
      onClick={onRefresh}
      disabled={refreshing}
      aria-label="Refresh activities"
      title="Refresh activities"
    >
      <RefreshCw size={14} className={refreshing ? "jab-spin" : ""} />
    </button>
  );
}

// `refreshOnMobileOnly`: on phones the refresh icon lives next to "Back to jobs" (one thumb-reachable top bar); on wide
// screens it stays in the view bar beside the List / Flow switch, so it is hidden here by CSS.
function BackButton({ onBack, onRefresh, refreshing = false, refreshOnMobileOnly = false }) {
  const back = (
    <button type="button" className="jab-activities-panel__back" onClick={onBack}>
      <ArrowLeft size={14} />
      Back to jobs
    </button>
  );
  if (!onRefresh) return back;
  return (
    <div className="jab-activities-panel__topbar">
      {back}
      <RefreshButton
        onRefresh={onRefresh}
        refreshing={refreshing}
        className={refreshOnMobileOnly ? "jab-activities-panel__refresh--mobile-only" : ""}
      />
    </div>
  );
}

// Renders the ActivityDetails list that belongs to the selected job
// (fetched by the board via GET /jobs/{jobId}). While that request is in
// flight, or if it fails, the panel shows a status message instead.
export default function ActivitiesPanel({
  job,
  loading = false,
  error = null,
  onAdvanceActivity,
  onShowDetail,
  onLogbookClick,
  onBack,
  onRefresh,
  refreshing = false,
  busyActivityId = null, // activity whose review request is in flight
}) {
  const [filters, setFilters] = useState(EMPTY_ACTIVITY_FILTERS);
  const [pendingOnly, setPendingOnly] = useState(false); // show only the activities waiting for MY decision
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get(VIEW_PARAM) === VIEWS.FLOW ? VIEWS.FLOW : VIEWS.LIST;
  const setView = (next) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === VIEWS.FLOW) params.set(VIEW_PARAM, next);
        else params.delete(VIEW_PARAM);
        return params;
      },
      { replace: true },
    );

  // Reset filters whenever a different job is opened, so a filter set on
  // one job can't silently hide every row of the next one.
  const jobId = job?.jobID;
  // An activity is mine to review when its approver is the signed-in user (the same comparison the server makes).
  const me = useMemo(() => fetchCurrentUser(), []);

  // Default view = only the activities waiting for MY decision. Decided once per opened job, when its activities have
  // arrived: if none is waiting, start on the full list instead of an empty screen. After that the toggle is the
  // reviewer's, so approving the last waiting activity does not make the list jump.
  const defaultAppliedFor = useRef(null);
  useEffect(() => {
    setFilters(EMPTY_ACTIVITY_FILTERS);
    setPendingOnly(false);
    defaultAppliedFor.current = null;
  }, [jobId]);
  useEffect(() => {
    if (!jobId || loading || error || defaultAppliedFor.current === jobId) return;
    defaultAppliedFor.current = jobId;
    const acts = job?.activities ?? [];
    setPendingOnly(acts.some((a) => isReviewerOf(a, me) && isInReview(a.activityStatus)));
  }, [jobId, job, loading, error, me]);

  const activities = useMemo(() => job?.activities ?? [], [job]);

  // Options are derived from this job's own activities, so the lists
  // never offer choices that can't match anything in the current view.
  const filterOptions = useMemo(() => buildActivityFilterOptions(activities), [activities]);
  const isReviewer = useCallback((a) => isReviewerOf(a, me), [me]);
  const awaitingMe = (a) => isReviewer(a) && isInReview(a.activityStatus);
  const filteredActivities = useMemo(
    () => applyActivityFilters(activities, filters).filter((a) => !pendingOnly || (isReviewer(a) && isInReview(a.activityStatus))),
    [activities, filters, pendingOnly, isReviewer],
  );

  if (loading) {
    return (
      <div className="jab-activities-panel">
        <BackButton onBack={onBack} />
        <SectionLoader text="Loading activities…" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="jab-activities-panel jab-activities-panel--empty" role="alert">
        <BackButton onBack={onBack} onRefresh={onRefresh} refreshing={refreshing} />
        <p className="jab-activities-panel__empty-title">Couldn't load activities</p>
        <p className="jab-activities-panel__empty-sub">{error}</p>
      </div>
    );
  }

  if (!job) return null;

  const hasActivities = activities.length > 0;
  // Rejected / Aborted job: view-only (detail buttons still work).
  const locked = isJobLocked(job);
  const myCount = activities.filter(isReviewer).length;
  const awaitingCount = activities.filter(awaitingMe).length;
  const emptyMessage = !hasActivities
    ? "This job has no activities yet."
    : filteredActivities.length === 0
      ? pendingOnly
        ? "Nothing is waiting for your review in this job."
        : "No activities match the current filters."
      : null;

  const clearFilters = () => setFilters(EMPTY_ACTIVITY_FILTERS);
  // action: "REVIEW_START" | "APPROVE" | "REJECT"
  const advance = (a, action) => onAdvanceActivity(job, a, action);

  return (
    <div className="jab-activities-panel">
      <BackButton onBack={onBack} onRefresh={onRefresh} refreshing={refreshing} refreshOnMobileOnly />

      <div className="jab-activities-panel__header">
        <div className="jab-activities-panel__header-main">
          <p className="jab-activities-panel__eyebrow">
            <ListChecks size={13} />
            Activities for
          </p>
          <h2 className="jab-activities-panel__title">
            {job.jobName} <span className="jab-activities-panel__id">{job.jobID}</span>
          </h2>
          <div className="jab-activities-panel__context">
            {job.groupId && (
              <div className="jab-activities-panel__instrument" title="Tag">
                <Wrench size={12} />
                <span className="jab-activities-panel__label">Tag</span>
                <span className="jab-activities-panel__ellipsis">{job.groupId}</span>
              </div>
            )}
            <div className="jab-activities-panel__people">
              <span className="jab-activities-panel__person" title={`Assigner: ${job.assigner ?? ""}`}>
                <span className="jab-activities-panel__label">Assigner</span>
                <Avatar name={job.assigner} type="Assigner" size={20} tooltip={false} />
                <span className="jab-activities-panel__ellipsis">{job.assigner}</span>
              </span>

              <span className="jab-activities-panel__arrow" aria-hidden="true">→</span>

              <span className="jab-activities-panel__person" title={`Approver: ${job.approver ?? ""}`}>
                <span className="jab-activities-panel__label">Reviewer</span>
                <Avatar name={job.approver} type="Approver" size={20} tooltip={false} />
                <span className="jab-activities-panel__ellipsis">{job.approver}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="jab-activities-panel__badges">
          <StatusBadge status={job.jobStatus} />
          <PriorityTag priority={job.priority} />
        </div>
      </div>

      {locked && (
        <div className="jab-activities-panel__mine-banner" role="status">
          <Lock size={13} />
          {`This job is ${job.jobStatus}. Activities are view-only; no actions are allowed.`}
        </div>
      )}

      {!locked && hasActivities && (
        <div className={`jab-activities-panel__mine-banner ${awaitingCount > 0 ? "jab-activities-panel__mine-banner--attention" : ""}`}>
          <UserCheck size={13} />
          <span>
          {myCount > 0
            ? `You review ${myCount} of ${activities.length} activities${awaitingCount > 0 ? ` · ${awaitingCount} waiting for your decision` : " · nothing is waiting for you right now"}`
            : "You are not the reviewer of any activity in this job"}
          </span>
        </div>
      )}

      <div className="jab-activities-panel__viewbar">
        {hasActivities ? (
          <div className="jab-view-toggle" role="group" aria-label="Activity view">
            <button
              type="button"
              className={`jab-view-toggle__btn ${view === VIEWS.LIST ? "jab-view-toggle__btn--on" : ""}`}
              aria-pressed={view === VIEWS.LIST}
              onClick={() => setView(VIEWS.LIST)}
            >
              <List size={14} />
              List
            </button>
            <button
              type="button"
              className={`jab-view-toggle__btn ${view === VIEWS.FLOW ? "jab-view-toggle__btn--on" : ""}`}
              aria-pressed={view === VIEWS.FLOW}
              onClick={() => setView(VIEWS.FLOW)}
            >
              <GitBranch size={14} />
              Flow
            </button>
          </div>

        ) : null}
        {hasActivities && myCount > 0 && (
          <button
            type="button"
            className={`jab-pending-toggle ${pendingOnly ? "jab-pending-toggle--on" : ""}`}
            aria-pressed={pendingOnly}
            onClick={() => setPendingOnly((v) => !v)}
          >
            <ClipboardCheck size={14} />
            Awaiting my review
            <span className="jab-pending-toggle__count">{awaitingCount}</span>
          </button>
        )}
        {/* Phones: the filter entry point joins this row (CSS flattens its wrapper); wide screens hide it. */}
        {view === VIEWS.LIST && hasActivities && <ActivityFilterBar filters={filters} onChange={setFilters} options={filterOptions} />}
        {onRefresh && <RefreshButton onRefresh={onRefresh} refreshing={refreshing} className="jab-activities-panel__refresh--desktop-only" />}
      </div>

      {view === VIEWS.FLOW && hasActivities ? (
        <Suspense fallback={<SectionLoader text="Loading flow…" />}>
          <ActivityFlow
            activities={activities}
            connections={job.connections}
            locked={locked}
            busyActivityId={busyActivityId}
            onAdvance={advance}
            onShowDetail={onShowDetail}
            onLogbookClick={onLogbookClick}
          />
        </Suspense>
      ) : (
        <>
      {/* Desktop / wide-screen layout: full table, scrolls horizontally if needed.
          Each filterable column carries its own search/dropdown control right
          next to its label, so there's no separate filter row above the table. */}
      <div className="jab-activities-panel__scroll">
        <table>
          <thead>
            <tr>
              {COLUMNS.map((h, i) => {
                const field = COLUMN_FILTER_FIELDS[h];
                const isLastColumn = i === COLUMNS.length - 1;
                return (
                  <th key={h || `col-${i}`}>
                    <span className="jab-activities-panel__th-inner">
                      {h}
                      {field && hasActivities && (
                        <ActivityFilterChip
                          fieldKey={field.key}
                          label={field.label}
                          filters={filters}
                          set={(key, value) => setFilters({ ...filters, [key]: value })}
                          options={filterOptions}
                          variant="icon"
                          align={field.align}
                        />
                      )}
                      {isLastColumn && isActivityFilterActive(filters) && (
                        <Tooltip content="Clear filters">
                          <button
                            type="button"
                            className="jab-activities-panel__th-clear"
                            onClick={clearFilters}
                            aria-label="Clear filters"
                          >
                            <X size={11} />
                          </button>
                        </Tooltip>
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {filteredActivities.map((activity) => (
              <ActivityRow
                key={activity.activityId}
                activity={activity}
                isReviewer={isReviewer(activity)}
                onAdvance={advance}
                busy={busyActivityId === activity.activityId}
                locked={locked}
                onShowDetail={onShowDetail}
                onLogbookClick={onLogbookClick}
              />
            ))}
            {emptyMessage && (
              <tr>
                <td colSpan={COLUMNS.length} className="jab-activities-panel__no-activities">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile layout: one card per activity, replaces the table below the breakpoint. */}
      <div className="jab-activities-panel__cards">
        {filteredActivities.map((activity) => (
          <ActivityCard
            key={activity.activityId}
            activity={activity}
            isReviewer={isReviewer(activity)}
            onAdvance={advance}
            busy={busyActivityId === activity.activityId}
            locked={locked}
            onShowDetail={onShowDetail}
            onLogbookClick={onLogbookClick}
          />
        ))}
        {emptyMessage && <div className="jab-activities-panel__no-activities">{emptyMessage}</div>}
      </div>
        </>
      )}
    </div>
  );
}