import React, { createContext, memo, useContext, useMemo } from "react";
import ReactFlow, { Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap, Position } from "reactflow";
import { Info, Lock, MessageSquare, UserCheck, Wrench } from "lucide-react";
import "reactflow/dist/style.css";
import StatusBadge from "./StatusBadge";
import { ActivityActions } from "./ActivityRow";
import "./ActivityFlow.css";
import { isLogbookOpenable, isInReview, isReviewerOf } from "./formatters";
import { Avatar, buildFlowGraph, fetchCurrentUser, FlowLegend, NODE_WIDTH, Tooltip } from "./performerShared";

// Handlers and busy/locked state reach the nodes through context. The graph itself (nodes/edges) is built only
// from the activities and connections, so a start/stop in flight does not rebuild or re-fit the canvas.
const FlowActions = createContext(null);

const STATUS_CLASS = {
  "not started": "pending",
  started: "running",
  "sent for approval": "running",
  "review started": "running",
  completed: "done",
  rejected: "failed",
  aborted: "failed",
};
const statusClass = (s) => STATUS_CLASS[(s || "").trim().toLowerCase()] ?? "pending";

const MINIMAP_COLOR = { pending: "#F79009", running: "#2E90FA", done: "#12B76A", failed: "#F04438" };
const EDGE_COLOR = { done: "#12B76A", active: "#2E90FA", waiting: "#98A2B3" };

const ActivityNode = memo(function ActivityNode({ data }) {
  const { activity } = data;
  const ctx = useContext(FlowActions);
  const mine = isReviewerOf(activity, ctx?.me); // on the reviewer page "mine" means: I am this activity's reviewer
  const tone = statusClass(activity.activityStatus);
  const performer = activity.groupOrDeptName?.length > 0 ? activity.groupOrDeptName : activity.performer;
  const performerType = activity.groupOrDeptName?.length > 0 ? "Group" : "Individual";
  const awaiting = mine && isInReview(activity.activityStatus); // waiting for my decision
  const waiting = false; // the "waiting for previous activities" lock is a performer concept; reviewers have no start

  return (
    <div
      className={`jab-flow-node jab-flow-node--${tone} ${mine ? "jab-flow-node--mine" : ""} ${awaiting ? "jab-flow-node--awaiting" : ""} ${waiting ? "jab-flow-node--waiting" : ""}`}
      style={{ width: NODE_WIDTH }}
    >
      <Handle type="target" position={Position.Left} className="jab-flow-handle" isConnectable={false} />

      <div className="jab-flow-node__top">
        <span className="jab-flow-node__seq">{String(activity.sequence ?? "").padStart(2, "0")}</span>
        <span className="jab-flow-node__name" title={activity.activityName}>
          {activity.activityName}
          {activity.remarks && <MessageSquare size={11} className="jab-flow-node__remark" />}
        </span>
        {!ctx?.readOnly && (
          <Tooltip content="View activity details">
            <button
              type="button"
              className="jab-flow-node__icon-btn nodrag nopan"
              aria-label="View activity details"
              onClick={() => ctx?.onShowDetail(activity)}
            >
              <Info size={13} />
            </button>
          </Tooltip>
        )}
      </div>

      <div className="jab-flow-node__row">
        <StatusBadge status={activity.activityStatus} />
        {mine && (
          <Tooltip content="You review this activity">
            <span className="jab-flow-node__mine">
              <UserCheck size={10} />
              You
            </span>
          </Tooltip>
        )}
        {waiting && (
          <Tooltip content="Waiting for the previous activities to finish">
            <span className="jab-flow-node__lock">
              <Lock size={11} />
            </span>
          </Tooltip>
        )}
      </div>

      <div className="jab-flow-node__row jab-flow-node__row--people">
        <span className="jab-flow-node__person" title={`Performer: ${performer || "Unassigned"}`}>
          <Avatar name={performer} type={performerType} size={20} tooltip={false} />
          <span className="jab-flow-node__person-name">{performer || "Unassigned"}</span>
        </span>
      </div>

      <div className="jab-flow-node__foot nodrag nopan">
        {activity.logbook ? (
          ctx?.locked || ctx?.readOnly || !isLogbookOpenable(activity) ? (
            <span className="jab-flow-node__logbook">
              <Wrench size={11} />
              {activity.logbook}
            </span>
          ) : (
            <button type="button" className="jab-flow-node__logbook-link" onClick={() => ctx?.onLogbookClick(activity)}>
              <Wrench size={11} />
              {activity.logbook}
            </button>
          )
        ) : (
          <span />
        )}
        {!ctx?.readOnly && (
          <ActivityActions
            activity={activity}
            isReviewer={mine}
            locked={ctx?.locked}
            busy={ctx?.busyActivityId === activity.activityId}
            onAdvance={(action) => ctx?.onAdvance(activity, action)}
            onShowDetail={ctx?.onShowDetail}
          />
        )}
      </div>

      <Handle type="source" position={Position.Right} className="jab-flow-handle" isConnectable={false} />
    </div>
  );
});

// Must be a stable reference: React Flow warns and re-mounts every node if this object changes per render.
const nodeTypes = { activity: ActivityNode };

const DEFAULT_EDGE_OPTIONS = { zIndex: 0 };

function styleEdges(edges) {
  return edges.map((e) => {
    const state = e.data?.state ?? "waiting";
    const color = EDGE_COLOR[state];
    return {
      ...e,
      animated: state === "active",
      style: { stroke: color, strokeWidth: state === "waiting" ? 1.5 : 2, strokeDasharray: state === "waiting" ? "5 4" : undefined },
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 18, height: 18 },
    };
  });
}

/**
 * Read-only flow view of a job's activities: nodes sit where the task designer placed them (positions from the
 * database), edges are the activity connections, and each node carries the same start/stop/attach actions as the
 * list view. The sequence rules themselves are enforced by the server; the lock icon only mirrors them.
 */
export default function ActivityFlow({
  activities,
  connections,
  locked = false,
  readOnly = false, // display only: no start/stop/attach, no details or logbook buttons
  showLegend = true, // false when the host renders <FlowLegend /> itself
  busyActivityId = null,
  onAdvance,
  onShowDetail,
  onLogbookClick,
}) {
  const { nodes, edges } = useMemo(() => {
    const graph = buildFlowGraph(activities, connections);
    return { nodes: graph.nodes, edges: styleEdges(graph.edges) };
  }, [activities, connections]);

  // The signed-in user, so each node can tell whether it is one of "my" activities to review.
  const me = useMemo(() => fetchCurrentUser(), []);

  const actions = useMemo(
    () => ({ me, locked, readOnly, busyActivityId, onAdvance, onShowDetail, onLogbookClick }),
    [me, locked, readOnly, busyActivityId, onAdvance, onShowDetail, onLogbookClick],
  );

  if (!nodes.length) {
    return <div className="jab-activities-panel__no-activities">This job has no activities yet.</div>;
  }

  return (
    <div className="jab-flow" aria-label="Activity flow">
      <FlowActions.Provider value={actions}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          edgesFocusable={false}
          zoomOnScroll={false}
          preventScrolling={false}
          minZoom={0.2}
          maxZoom={1.5}
          fitView
          fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
          proOptions={{ hideAttribution: false }}
          attributionPosition="bottom-left"
        >
          <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#D0D5DD" />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) => MINIMAP_COLOR[statusClass(n.data?.activity?.activityStatus)]}
            maskColor="rgba(16, 24, 40, 0.06)"
          />
        </ReactFlow>
      </FlowActions.Provider>

      {showLegend && <FlowLegend />}
    </div>
  );
}
