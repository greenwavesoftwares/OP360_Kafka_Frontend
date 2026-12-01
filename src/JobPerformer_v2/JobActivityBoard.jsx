import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Toolbar, { EMPTY_MONTH_FILTER } from "./Toolbar";
import JobsGrid from "./JobsGrid";
import ActivitiesPanel from "./ActivitiesPanel";
import DetailPanel from "./DetailPanel";
import { getCustomRange, getMonthRange, getTodayRange, isDateWithinRange, isJobLocked, isMyActivity } from "./formatters";
import { useJobs, useJobDetail, getUserFilter } from "./useJobActivityData";
import { fetch_lv_info } from "./logbookInfo";
import { ACTION, performActivityAction } from "./activityActions";
import { uploadAttachment } from "./AttachmentApi_V2";
import { fetchCurrentUser } from "../JobPerformer/JobHelper";
import ConfirmActionDialog from "./ConfirmActionDialog";
import SnackbarComponent from "../components/shared/snackbar/customSnackbar";
import "./tokens.css";
import "./JobActivityBoard.css";

// Top-level page.
//
// Behavior: on load, only job metadata (JobsGrid, cards) is visible.
// Clicking a card selects it, which fetches that job (GET /jobs/{jobId})
// and swaps the grid out entirely for ActivitiesPanel — the jobs grid is
// hidden while a job is selected so only its activities table is on
// screen. "Back to jobs" (inside ActivitiesPanel) clears the selection
// and brings the grid back. The "info" icon on any card/row opens the
// full-field DetailPanel independently of that selection.

/** Bounds for the active date preset; null means "no restriction". */
function getRangeForPreset({ preset, from, to }) {
  switch (preset) {
    case "today":
      return getTodayRange();
    case "current":
      return getMonthRange(0);
    case "last":
      return getMonthRange(-1);
    case "upcoming":
      return getMonthRange(1);
    case "custom":
      // No dates entered yet = no restriction.
      return from || to ? getCustomRange(from, to) : null;
    default:
      return null;
  }
}

function matchesStatus(job, statusFilter) {
  switch (statusFilter) {
    case "All":
      return true;
    case "Pending":
      return job.jobStatus === "Not Started";
    case "Running":
      return job.jobStatus === "Started";
    default:
      return job.jobStatus === statusFilter;
  }
}

function matchesQuery(job, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.jobName, job.jobID, job.instrument].some((v) => (v || "").toLowerCase().includes(q));
}

export default function JobActivityBoard() {
  const navigate = useNavigate();
  const [loadingBackdrop, setLoadingBackdrop] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [monthFilter, setMonthFilter] = useState(EMPTY_MONTH_FILTER);
  const [detail, setDetail] = useState(null); // { kind: 'job' | 'activity', item }
  const [busyActivityId, setBusyActivityId] = useState(null); // activity with a start/stop request in flight
  const [pendingAction, setPendingAction] = useState(null); // { job, activity, action } waiting for confirmation
  const [snack, setSnack] = useState({ open: false, dialog: "", severity: "success" });
  const currentPerformer = useMemo(() => ({ name: fetchCurrentUser(), type: "Individual" }), []);

  const showSnack = (dialog, severity = "success") => setSnack({ open: true, dialog, severity });

  // Recomputed only when the preset changes, not once per job per render.
  const monthRange = useMemo(() => getRangeForPreset(monthFilter), [monthFilter]);

  // Job list: refetched whenever the date range changes.
  const { jobs, loading: jobsLoading, error: jobsError, reload: reloadJobs } = useJobs(monthRange);

  // Selected job: fetched (with its activities) whenever a card is opened.
  const { jobDetail, loading: detailLoading, error: detailError, reload: reloadJobDetail } = useJobDetail(selectedJobId);

  const filteredJobs = useMemo(
    () =>
      jobs.filter(
        (j) =>
          matchesQuery(j, query) &&
          matchesStatus(j, statusFilter) &&
          (!monthRange || isDateWithinRange(j.scheduledJobStartTime, monthRange.start, monthRange.end)),
      ),
    [jobs, query, statusFilter, monthRange],
  );

  // List data gives the header instantly; the fetched detail fills in the rest.
  const selectedJob = useMemo(() => {
    if (!selectedJobId) return null;
    const listJob = jobs.find((j) => j.jobID === selectedJobId);
    if (!listJob && !jobDetail) return null;

    return { ...listJob, ...jobDetail, activities: jobDetail?.activities ?? [] };
  }, [jobs, jobDetail, selectedJobId]);

  // Start / stop. The server validates, decides the new status and stamps the actual times; afterwards the
  // job is refetched in the background because finishing one activity can unlock the next one.
  const runActivityAction = async (job, activity, action) => {
    setBusyActivityId(activity.activityId);
    try {
      await performActivityAction({ job, activity, action, onMessage: showSnack });
      showSnack("Update Successful", "success");
      reloadJobDetail();
      reloadJobs(); // keep the cards' activity counts and progress current
    } catch (e) {
      showSnack(e.message || "Error", "error");
      reloadJobDetail();
      reloadJobs(); // the state may have changed under us (someone else started it, etc.)
    } finally {
      setBusyActivityId(null);
    }
  };

  // "Add / replace attachment" button in the Actions column (activity Started, my activity, job open).
  const handleAttachFile = async (job, activity, file) => {
    if (isJobLocked(job)) {
      showSnack(`No actions are allowed on a ${job.jobStatus} job`, "error");
      return;
    }
    setBusyActivityId(activity.activityId);
    try {
      const user = await getUserFilter();
      await uploadAttachment(
        {
          tenantId: user.tenantId,
          userId: user.userId,
          groups: user.groups,
          jobId: activity.jobId ?? activity.jobID ?? job.jobID,
          activityId: activity.activityId,
        },
        file,
      );
      showSnack("Attachment saved", "success");
    } catch (e) {
      showSnack(e.message || "Could not attach the file", "error");
    } finally {
      reloadJobDetail(); // pulls the new attachment name into the row / detail panel
      setBusyActivityId(null);
    }
  };

  const handleAdvanceActivity = (job, activity, action) => {
    // Rejected / Aborted jobs are view-only.
    if (isJobLocked(job)) {
      showSnack(`No actions are allowed on a ${job.jobStatus} job`, "error");
      return;
    }
    // Blocked by sequence (previous activities not finished): tell the user instead of calling the API.
    if (action === ACTION.START && !activity.enableActivityPerformance) {
      showSnack("Unable to start due to sequence", "error");
      return;
    }
    // Every start / restart / complete is confirmed first.
    setPendingAction({ job, activity, action });
  };

  const handleConfirmAction = async () => {
    if (!pendingAction || busyActivityId) return;
    const { job, activity, action } = pendingAction;
    await runActivityAction(job, activity, action); // dialog stays open (busy) until the request settles
    setPendingAction(null);
  };

  const handleCancelAction = () => {
    if (!busyActivityId) setPendingAction(null);
  };

  // Toast when the server flips "enableActivityPerformance" for one of MY activities (e.g. the previous
  // activity was completed, so this one can now be started). The first load of a job only records the baseline.
  const enableFlagsRef = useRef({ jobId: null, flags: {} });
  useEffect(() => {
    if (!selectedJobId || !jobDetail || jobDetail.jobID !== selectedJobId) return;
    const prev = enableFlagsRef.current;
    const next = {};
    (jobDetail.activities ?? []).forEach((a) => {
      next[a.activityId] = Boolean(a.enableActivityPerformance);
      if (prev.jobId !== selectedJobId || !a.mine) return;
      const before = prev.flags[a.activityId];
      if (before === false && next[a.activityId]) {
        showSnack(`"${a.activityName}" is now available to ${a.activityStatus === "Started" ? "complete" : "start"}`, "success");
      } else if (before === true && !next[a.activityId]) {
        showSnack(`"${a.activityName}" is no longer available`, "info");
      }
    });
    enableFlagsRef.current = { jobId: selectedJobId, flags: next };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobDetail, selectedJobId]);

  // Attachments can be added / removed only while the activity is Started, on a job that is not Rejected / Aborted,
  // and only by the activity's own performer. Viewing and downloading is always possible.
  const canModifyAttachments = (d) => {
    if (d.kind !== "activity" || !selectedJob || isJobLocked(selectedJob)) return false;
    // Take the live row (not the snapshot stored when the panel opened) so a stop / refresh is respected.
    const live = selectedJob.activities.find((a) => a.activityId === d.item.activityId) ?? d.item;
    const mine = live.mine ?? isMyActivity(live, currentPerformer);
    return (live.activityStatus || "").trim().toLowerCase() === "started" && mine;
  };

  const closeJob = () => {
    enableFlagsRef.current = { jobId: null, flags: {} };
    setSelectedJobId(null);
    reloadJobs(); // job cards show status/progress that start/stop may have changed
  };

  // Logbook link click: load the logbook/form info for the activity row,
  // remember the date filter, then open the logbook form page.
  async function handleLinkClick(row) {
    if (isJobLocked(selectedJob)) return; // logbook is not available for Rejected / Aborted jobs
    setLoadingBackdrop(true);
    try {
      // The board has no tabs; the only "selected date" is a custom range start.
      const selectedDate = monthFilter.preset === "custom" ? monthFilter.from : "";
      const lv_info = await fetch_lv_info(row, selectedJob, { selectedDate });

      selectedDate?.length > 0 &&
        sessionStorage.setItem(process.env.REACT_APP_SELECTEDDATEINPERFORMER, selectedDate);

      navigate("/workflow/LogbookForm", { state: lv_info }); // navigate to the logbook page
    } catch (e) {
      console.error("Could not open logbook:", e);
    } finally {
      setLoadingBackdrop(false);
    }
  }

  return (
    <div className="jab-scope jab-board">
      <div className="jab-board__inner">
        <header className="jab-board__header jab-board__header--bar">
          <div className="jab-board__header-text">
            <h1 className="jab-board__title">Performer</h1>
            <p className="jab-board__subtitle">
              {selectedJobId ? "Job activities" : "Your assigned jobs and activities"}
            </p>
          </div>
          {!selectedJobId && (
            <Toolbar
              query={query}
              onQueryChange={setQuery}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              monthFilter={monthFilter}
              onMonthFilterChange={setMonthFilter}
            />
          )}
        </header>

        {!selectedJobId && (
          <>
            {jobsError && (
              <div className="jab-jobs-grid__empty" role="alert">
                {jobsError}
              </div>
            )}

            <JobsGrid
              jobs={filteredJobs}
              loading={jobsLoading}
              selectedJobId={selectedJobId}
              onSelectJob={(job) => setSelectedJobId(job.jobID)}
              onShowDetail={(job) => setDetail({ kind: "job", item: job })}
            />
          </>
        )}

        {selectedJobId && (
          <ActivitiesPanel
            job={selectedJob}
            loading={detailLoading}
            error={detailError}
            onAdvanceActivity={handleAdvanceActivity}
            onAttachFile={handleAttachFile}
            onShowDetail={(activity) => setDetail({ kind: "activity", item: activity })}
            onLogbookClick={handleLinkClick}
            onBack={closeJob}
            currentPerformer={currentPerformer}
            busyActivityId={busyActivityId}
          />
        )}
      </div>

      {loadingBackdrop && (
        <div className="jab-board__backdrop" role="status" aria-label="Loading">
          <div className="jab-board__spinner" />
        </div>
      )}

      <ConfirmActionDialog
        pending={pendingAction}
        busy={Boolean(pendingAction) && busyActivityId === pendingAction.activity.activityId}
        onConfirm={handleConfirmAction}
        onCancel={handleCancelAction}
      />

      <SnackbarComponent
        openPopup={snack.open}
        setOpenPopup={(open) => setSnack((prev) => ({ ...prev, open }))}
        dialogMessage={snack.dialog}
        snackbarSeverity={snack.severity}
      />

      {detail && (
        <DetailPanel
          item={detail.item}
          kind={detail.kind}
          canModifyAttachments={canModifyAttachments(detail)}
          onAttachmentChanged={reloadJobDetail}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
}
