import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListChecks, Wrench, UserCheck, Lock, ClipboardCheck } from "lucide-react";
import ActivityRow from "./ActivityRow";
import ActivityCard from "./ActivityCard";
import StatusBadge from "../shared/StatusBadge";
import PriorityTag from "../shared/PriorityTag";
import Avatar from "../shared/Avatar";
import SectionLoader from "../shared/SectionLoader";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import ActivityFilterBar, {
  EMPTY_ACTIVITY_FILTERS,
  buildActivityFilterOptions,
  applyActivityFilters,
} from "../shared/ActivityFilterBar";
import { isJobLocked } from "../shared/formatters";
import { isInReview, isReviewerOf } from "./reviewerRules";
import {
  ActivityListView,
  BackButton,
  LazyActivityFlow,
  RefreshButton,
  VIEWS,
  VIEW_PARAM,
  ViewToggle,
  useActivityView,
} from "../shared/ActivitiesPanelParts";
import "../shared/ActivitiesPanel.css";
import "./ActivitiesPanel.reviewer.css";

export { VIEW_PARAM };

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
  const [view, setView] = useActivityView();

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
          <ViewToggle view={view} onChange={setView} />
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
          <LazyActivityFlow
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
      <ActivityListView
        activities={filteredActivities}
        hasActivities={hasActivities}
        filters={filters}
        onFiltersChange={setFilters}
        filterOptions={filterOptions}
        emptyMessage={emptyMessage}
        renderRow={(activity) => (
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
        )}
        renderCard={(activity) => (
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
        )}
      />
        </>
      )}
    </div>
  );
}