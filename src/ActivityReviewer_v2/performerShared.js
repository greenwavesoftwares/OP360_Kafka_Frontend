/**
 * Everything the reviewer page reuses from the PERFORMER folder, in one place.
 *
 * The reviewer board does not carry its own copy of the live-update socket, the document viewer, the shared
 * components or the job API calls: it imports them from the performer folder through this file. Only the things that
 * really differ for a reviewer live in this folder (the board, the review actions, the reviewer list, the look).
 *
 * If the performer folder has another name or location, change the path in this file only. Every other file in this
 * folder imports from "./performerShared" and never from the performer folder directly.
 */

// Shared stylesheets: the design tokens and the board layout.
import "../JobPerformer_v2/tokens.css";
import "../JobPerformer_v2/JobActivityBoard.css";

// ---- live updates: ticket request, WebSocket, ping, reconnect with backoff, debounced resync ----
export { default as useJobEvents } from "../JobPerformer_v2/useJobEvents";

// ---- job API (the status endpoint is the same for performer and reviewer actions) ----
export { getJobById, updateActivityStatus, sendMailForNextActivities } from "../JobPerformer_v2/JobActivityApi_V2";

// ---- data helpers: identity (user, tenant, groups), the open job's state, the pushed job -> list card ----
export { getUserFilter, useJobDetail, pushedToSummary } from "../JobPerformer_v2/useJobActivityData";
export { fetchCurrentUser } from "../JobPerformer_v2/currentUser_V2";
export { sendJobReviewMail } from "../JobPerformer_v2/jobReviewMail_V2";

// ---- flow layout and card counters ----
export { buildFlowGraph, NODE_WIDTH } from "../JobPerformer_v2/activityFlowLayout";
export { getActivityStats } from "../JobPerformer_v2/jobActivityStats";

// ---- components (each brings its own stylesheet) ----
export { default as Avatar } from "../JobPerformer_v2/Avatar";
export { default as Tooltip } from "../JobPerformer_v2/Tooltip";
export { default as PriorityTag } from "../JobPerformer_v2/PriorityTag";
export { default as ProgressBar } from "../JobPerformer_v2/ProgressBar";
export { default as SectionLoader } from "../JobPerformer_v2/SectionLoader";
export { default as FlowLegend } from "../JobPerformer_v2/FlowLegend";
// Detail panel (with the attachment list and the document viewer inside it).
export { default as DetailPanel } from "../JobPerformer_v2/DetailPanel";
