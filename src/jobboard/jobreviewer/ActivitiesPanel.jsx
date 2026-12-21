import React, { Suspense, useEffect, useMemo, useState } from "react";
import { ListChecks, Wrench, ClipboardList } from "lucide-react";
import ActivityRow from "../reviewer/ActivityRow";
import ActivityCard from "../reviewer/ActivityCard";
import StatusBadge from "../shared/StatusBadge";
import PriorityTag from "../shared/PriorityTag";
import Avatar from "../shared/Avatar";
import SectionLoader from "../shared/SectionLoader";
import ActivityFilterBar, {
  EMPTY_ACTIVITY_FILTERS,
  buildActivityFilterOptions,
  applyActivityFilters,
} from "../shared/ActivityFilterBar";
import { isJobLocked } from "../shared/formatters";
import { getActivityStats } from "../shared/jobActivityStats";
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
import JobDecisionBar from "./JobDecisionBar";
import "../shared/ActivitiesPanel.css";
import "../reviewer/ActivitiesPanel.reviewer.css";

export { VIEW_PARAM };

const noop = () => {};

// The job reviewer's panel: the opened job (header + decision bar) and its activities, READ-ONLY.
// There are no activity buttons here: the only decision is Approve / Reject on the job (JobDecisionBar).
// Rows and cards are the activity reviewer's, rendered with isReviewer={false}, which removes every action button
// and leaves the details, the logbook link and the attachment mark.
export default function ActivitiesPanel({
  job,
  loading = false,
  error = null,
  canDecide = false, // the signed-in user is the job's approver and the job is Sent For Approval
  deciding = false, // an approve / reject request is in flight
  onDecide,
  onShowDetail,
  onLogbookClick,
  onBack,
  onRefresh,
  refreshing = false,
}) {
  const [filters, setFilters] = useState(EMPTY_ACTIVITY_FILTERS);
  const [view, setView] = useActivityView();

  // A filter set on one job must not silently hide every row of the next one.
  const jobId = job?.jobID;
  useEffect(() => {
    setFilters(EMPTY_ACTIVITY_FILTERS);
  }, [jobId]);

  const activities = useMemo(() => job?.activities ?? [], [job]);
  const filterOptions = useMemo(() => buildActivityFilterOptions(activities), [activities]);
  const filteredActivities = useMemo(() => applyActivityFilters(activities, filters), [activities, filters]);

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
  const locked = isJobLocked(job); // Rejected / Aborted: logbook links are off as everywhere else
  const stats = getActivityStats(job);
  const emptyMessage = !hasActivities
    ? "This job has no activities yet."
    : filteredActivities.length === 0
      ? "No activities match the current filters."
      : null;

  return (
    <div className="jab-activities-panel">
      <BackButton onBack={onBack} onRefresh={onRefresh} refreshing={refreshing} refreshOnMobileOnly />

      <div className="jab-activities-panel__header">
        <div className="jab-activities-panel__header-main">
          <p className="jab-activities-panel__eyebrow">
            <ListChecks size={13} />
            Job for approval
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

      <JobDecisionBar job={job} canDecide={canDecide} busy={deciding} onDecide={onDecide} />

      {hasActivities && stats && (
        <div className="jab-activities-panel__mine-banner">
          <ClipboardList size={13} />
          <span>
            {stats.completed} of {stats.total} activities completed
            {stats.total > stats.completed ? ` · ${stats.total - stats.completed} not completed` : ""}
          </span>
        </div>
      )}

      <div className="jab-activities-panel__viewbar">
        {hasActivities ? <ViewToggle view={view} onChange={setView} /> : null}
        {view === VIEWS.LIST && hasActivities && <ActivityFilterBar filters={filters} onChange={setFilters} options={filterOptions} />}
        {onRefresh && <RefreshButton onRefresh={onRefresh} refreshing={refreshing} className="jab-activities-panel__refresh--desktop-only" />}
      </div>

      {view === VIEWS.FLOW && hasActivities ? (
        <Suspense fallback={<SectionLoader text="Loading flow…" />}>
          <LazyActivityFlow
            activities={activities}
            connections={job.connections}
            locked={locked}
            onAdvance={noop} // no activity actions on this page (the role's flow Actions renders nothing)
            onShowDetail={onShowDetail}
            onLogbookClick={onLogbookClick}
          />
        </Suspense>
      ) : (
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
              isReviewer={false}
              onAdvance={noop}
              locked={locked}
              onShowDetail={onShowDetail}
              onLogbookClick={onLogbookClick}
            />
          )}
          renderCard={(activity) => (
            <ActivityCard
              key={activity.activityId}
              activity={activity}
              isReviewer={false}
              onAdvance={noop}
              locked={locked}
              onShowDetail={onShowDetail}
              onLogbookClick={onLogbookClick}
            />
          )}
        />
      )}
    </div>
  );
}
