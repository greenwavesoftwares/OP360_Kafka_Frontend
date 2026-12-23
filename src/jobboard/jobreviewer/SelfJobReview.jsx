import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, X, ClipboardCheck, RefreshCw, Search } from "lucide-react";
import { reviewForSelfAssignedJob } from "../../SelfJobCreation/SelfJobCreationAPI";
import { getLocalVariablesForSelfJob } from "../../SelfJobCreation/SelfJobHelper";
import StatusBadge from "../shared/StatusBadge";
import Avatar from "../shared/Avatar";
import SectionLoader from "../shared/SectionLoader";
import ConfirmActionDialog from "../shared/ConfirmActionDialog";
import { BoardRoleContext } from "../shared/BoardRoleContext";
import { formatDateTime } from "../shared/formatters";
import { jobReviewerRole } from "./role";
import "./SelfJobReview.css";

const keyOf = (row) => `${row.jobid}|${row.activityid}`;

const confirm = {
  describe: (row, action) =>
    action === "APPROVE"
      ? { tone: "complete", Icon: Check, title: "Approve this self job?", lead: "Your approval is recorded.", confirmLabel: "Yes, approve", busyLabel: "Approving…", nextStatus: "Approved" }
      : { tone: "reject", Icon: X, title: "Reject this self job?", lead: "Tell the performer what needs to be corrected.", confirmLabel: "Yes, reject", busyLabel: "Rejecting…", nextStatus: "Rejected" },
  notes: () => [],
  rows: (row) => [
    { key: "performer", label: "Performer", value: row.performer || "—" },
    { key: "logbook", label: "Logbook", value: row.formname || "—" },
    { key: "done", label: "Done", value: `${formatDateTime(row.activitystarttime)} – ${formatDateTime(row.activityendtime)}` },
  ],
  subject: (row) => ({ seq: null, name: row.jobname || row.jobid, sub: row.jobid, status: row.status }),
  reason: { action: "REJECT", label: "Reason for rejection", placeholder: "What needs to be corrected?", requiredMessage: "Enter the reason for rejecting this job", maxLength: 500 },
};
const role = { ...jobReviewerRole, confirm };

/** Self job review: each row is decided on its own. Start review -> Approve / Reject. */
export default function SelfJobReview({ selfJobs, loading, error, refreshing, reload, onMessage }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [busyKey, setBusyKey] = useState(null);
  const [pending, setPending] = useState(null); // { job: row, action }

  const q = query.trim().toLowerCase();
  const rows = selfJobs.filter((r) => [r.jobname, r.jobid, r.assetname, r.performer].some((v) => (v || "").toLowerCase().includes(q)));

  const save = async (row, changes, success) => {
    setBusyKey(keyOf(row));
    try {
      await reviewForSelfAssignedJob({ ...row, ...changes });
      onMessage(success);
    } catch (e) {
      onMessage(e.message || "Could not update the self job", "error");
    } finally {
      reload();
      setBusyKey(null);
    }
  };

  const decide = async (remarks) => {
    const { job: row, action } = pending;
    const approved = action === "APPROVE";
    await save(
      row,
      { status: approved ? "Approved" : "Rejected", reviewendtime: new Date(), remarks: approved ? row.remarks : remarks },
      approved ? "Self job approved" : "Self job rejected",
    );
    setPending(null);
  };

  // Same hand-off to the logbook form as the earlier page.
  const openLogbook = (r) => {
    const state = getLocalVariablesForSelfJob(
      r.jobid, r.activityid, r.jobname, r.reviewer, r.performer, r.status, r.remarks,
      r.formname, r.logbookversion, r.activitystarttime, r.activityendtime, r.reviewstarttime,
    );
    state.formId = r.logbookid;
    navigate("/workflow/LogbookForm", { state });
  };

  if (loading) return <SectionLoader text="Loading self jobs…" />;

  return (
    <BoardRoleContext.Provider value={role}>
      <div className="jab-self__bar">
        <label className="jab-self__search">
          <Search size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by job, ID, asset or performer" aria-label="Search self jobs" />
        </label>
        <button type="button" className="jab-self__btn" onClick={reload} disabled={refreshing} aria-label="Refresh self jobs">
          <RefreshCw size={14} className={refreshing ? "jab-spin" : ""} />
        </button>
      </div>

      {error && <div className="jab-jobs-grid__empty" role="alert">{error}</div>}
      {!error && rows.length === 0 && (
        <div className="jab-jobs-grid__empty">{q ? "No self jobs match this search." : "No self jobs are waiting for review."}</div>
      )}

      <ul className="jab-self__list">
        {rows.map((row) => {
          const status = (row.status || "").trim().toLowerCase();
          const busy = busyKey === keyOf(row);
          return (
            <li key={keyOf(row)} className="jab-self__item">
              <div className="jab-self__top">
                <div>
                  <p className="jab-self__name">{row.jobname}</p>
                  <p className="jab-self__meta">{row.jobid}{row.assetname ? `, ${row.assetname}` : ""}</p>
                </div>
                <StatusBadge status={row.status} />
              </div>
              <div className="jab-self__person">
                <Avatar name={row.performer} type="Individual" size={22} tooltip={false} />
                <span>{row.performer}</span>
              </div>
              <p className="jab-self__meta">{formatDateTime(row.activitystarttime)} – {formatDateTime(row.activityendtime)}</p>
              <p className="jab-self__meta">
                Logbook:{" "}
                {status === "review started" ? (
                  <button type="button" className="jab-self__link" onClick={() => openLogbook(row)}>{row.formname}</button>
                ) : (
                  row.formname || "—"
                )}
              </p>
              {row.remarks && <p className="jab-self__meta">Remarks: {row.remarks}</p>}

              <div className="jab-self__actions">
                {status === "sent for approval" && (
                  <button type="button" className="jab-self__btn" disabled={busy} onClick={() => save(row, { status: "Review Started", reviewstarttime: new Date() }, "Review started")}>
                    <ClipboardCheck size={14} /> Start review
                  </button>
                )}
                {status === "review started" && (
                  <>
                    <button type="button" className="jab-self__btn jab-self__btn--reject" disabled={busy} onClick={() => setPending({ job: row, action: "REJECT" })}>
                      <X size={14} /> Reject
                    </button>
                    <button type="button" className="jab-self__btn jab-self__btn--approve" disabled={busy} onClick={() => setPending({ job: row, action: "APPROVE" })}>
                      <Check size={14} /> Approve
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmActionDialog pending={pending} busy={Boolean(busyKey)} onConfirm={decide} onCancel={() => !busyKey && setPending(null)} />
    </BoardRoleContext.Provider>
  );
}
