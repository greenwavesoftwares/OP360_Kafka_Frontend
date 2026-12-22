import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, GitBranch, Maximize2, Minimize2, RefreshCw, X } from "lucide-react";
import Tooltip from "./Tooltip";
import { ActivityFilterChip, EMPTY_ACTIVITY_FILTERS, isActivityFilterActive } from "./ActivityFilterBar";
import FlowLegend from "./FlowLegend";
import SectionLoader from "./SectionLoader";
import "./ActivitiesPanel.css";
import "./JobFlowDialog.css";

/**
 * The pieces of the activities panel that are the same for the performer and the reviewer. The two ActivitiesPanel
 * files (performer/ and reviewer/) keep what really differs: the header, the banner, the "mine" toggles and the
 * wording, and hand their own row / card renderers to <ActivityListView />.
 */

// The flow pulls in React Flow, so it is only downloaded when someone opens it.
const LazyActivityFlow = lazy(() => import("./ActivityFlow"));

// Whether the flow popup is open. Kept in the URL (?view=flow) so it survives the trip to the
// logbook form and back, like ?job= does.
export const VIEW_PARAM = "view";
export const VIEWS = { LIST: "list", FLOW: "flow" };

/** [view, setView] backed by the ?view= URL parameter. */
export function useActivityView() {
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
  return [view, setView];
}

export function RefreshButton({ onRefresh, refreshing = false, className = "" }) {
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
// screens it stays in the view bar beside the View flow button, so it is hidden here by CSS.
export function BackButton({ onBack, onRefresh, refreshing = false, refreshOnMobileOnly = false }) {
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

/** The "View flow" button and the popup it opens. `flowProps` are passed on to <ActivityFlow />. */
export function FlowPopupButton({ open, onOpen, onClose, job, flowProps }) {
  return (
    <div className="jab-view-toggle">
      <button type="button" className="jab-view-toggle__btn" aria-haspopup="dialog" onClick={onOpen}>
        <GitBranch size={14} />
        View flow
      </button>
      {open && <FlowPopup job={job} onClose={onClose} flowProps={flowProps} />}
    </div>
  );
}

function FlowPopup({ job, onClose, flowProps }) {
  const closeRef = useRef(null);
  const [fullScreen, setFullScreen] = useState(false);
  const fullScreenRef = useRef(fullScreen);
  fullScreenRef.current = fullScreen;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const title = job.jobName || job.jobID;

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      // Escape belongs to the confirm dialog or detail panel while one is open on top of the flow.
      if (e.key === "Escape" && !document.querySelector(".jab-confirm-overlay, .jab-detail-overlay")) {
        // First Escape leaves full screen, the next one closes the popup.
        if (fullScreenRef.current) setFullScreen(false);
        else onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  return ReactDOM.createPortal(
    <div
      className={`jab-scope jab-flow-dialog-overlay ${fullScreen ? "jab-flow-dialog-overlay--full" : ""}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="jab-flow-dialog" role="dialog" aria-modal="true" aria-label={`Activity flow of ${title}`}>
        <header className="jab-flow-dialog__head">
          <div className="jab-flow-dialog__titles">
            <h3 className="jab-flow-dialog__title">
              <span className="jab-flow-dialog__name">{title}</span>
              <span className="jab-flow-dialog__id">{job.jobID}</span>
            </h3>
          </div>
          <button
            type="button"
            className="jab-flow-dialog__close jab-flow-dialog__expand"
            aria-label={fullScreen ? "Exit full screen" : "Full screen"}
            title={fullScreen ? "Exit full screen" : "Full screen"}
            onClick={() => setFullScreen((v) => !v)}
          >
            {fullScreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button ref={closeRef} type="button" className="jab-flow-dialog__close" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="jab-flow-dialog__body">
          <Suspense fallback={<SectionLoader text="Loading flow…" />}>
            {/* Remounted on resize so the flow fits itself to the new space. */}
            <LazyActivityFlow key={String(fullScreen)} {...flowProps} showLegend={false} />
          </Suspense>
        </div>
        <footer className="jab-flow-dialog__foot">
          <FlowLegend className="jab-flow__legend--bar" />
        </footer>
      </div>
    </div>,
    document.body,
  );
}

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

/**
 * The activities as a table (wide screens) and as one card per activity (below the breakpoint).
 *
 *  - activities     already filtered; rendered in this order
 *  - renderRow      (activity) => <ActivityRow />   role specific
 *  - renderCard     (activity) => <ActivityCard />  role specific
 *  - emptyMessage   shown in place of the rows when there is nothing to show (null = hide)
 */
export function ActivityListView({
  activities,
  hasActivities,
  filters,
  onFiltersChange,
  filterOptions,
  emptyMessage,
  renderRow,
  renderCard,
}) {
  const clearFilters = () => onFiltersChange(EMPTY_ACTIVITY_FILTERS);

  return (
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
                          set={(key, value) => onFiltersChange({ ...filters, [key]: value })}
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
            {activities.map(renderRow)}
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
        {activities.map(renderCard)}
        {emptyMessage && <div className="jab-activities-panel__no-activities">{emptyMessage}</div>}
      </div>
    </>
  );
}
