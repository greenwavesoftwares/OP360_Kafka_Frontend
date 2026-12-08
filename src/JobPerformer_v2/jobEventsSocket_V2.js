import { Client } from "@stomp/stompjs";

/**
 * Live job updates: one shared STOMP-over-WebSocket connection per tenant.
 *
 * The server (Kafka -> WebSocket) pushes small "something changed" events:
 *   { eventId, type, tenantId, jobId, activityId, jobStatus, activityStatus, actorUserId, occurredAt }
 * The board refetches through the normal REST calls when one arrives, so the per-user rules stay on the server.
 *
 * Env: REACT_APP_JOBAPI_WS  full ws(s) URL of the endpoint (optional);
 *      otherwise it is derived from REACT_APP_JOBAPI:  https://host/jobapi_op360  ->  wss://host/jobapi_op360/ws-jobs
 */

const WS_PATH = "/ws-jobs";

function socketUrl() {
  const explicit = process.env.REACT_APP_JOBAPI_WS;
  if (explicit) return explicit;
  const base = (process.env.REACT_APP_JOBAPI || "").replace(/\/+$/, "");
  return base.replace(/^http/i, "ws") + WS_PATH; // http -> ws, https -> wss
}

/** Same rule as JobEventBroadcaster.segment on the server. */
const segment = (value) => String(value ?? "").trim().replace(/[^A-Za-z0-9_-]/g, "_");

let client = null;
let clientTenant = null;
let connected = false;
let everConnected = false;
const listeners = new Set(); // { onEvent, onConnectionChange, onReconnect }

function notifyConnection(value) {
  connected = value;
  listeners.forEach((l) => l.onConnectionChange?.(value));
}

function openClient(tenantId) {
  const c = new Client({
    brokerURL: socketUrl(),
    connectHeaders: {
      tenantId: String(tenantId),
      Authorization: `Bearer ${localStorage.getItem("token") ?? ""}`,
    },
    reconnectDelay: 5000, // browser reconnects by itself after a drop or a server restart
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
  });

  c.onConnect = () => {
    const wasConnectedBefore = everConnected;
    everConnected = true;
    c.subscribe(`/topic/tenants/${segment(tenantId)}/jobs`, (frame) => {
      let event;
      try {
        event = JSON.parse(frame.body);
      } catch (e) {
        return; // not one of ours
      }
      listeners.forEach((l) => l.onEvent?.(event));
    });
    notifyConnection(true);
    // Events sent while the socket was down are gone: let the screens refetch once.
    if (wasConnectedBefore) listeners.forEach((l) => l.onReconnect?.());
  };
  c.onWebSocketClose = () => notifyConnection(false);
  c.onStompError = (frame) => console.error("Job events: server refused the connection:", frame.headers?.message);
  c.activate();
  return c;
}

function closeClient() {
  if (client) client.deactivate();
  client = null;
  clientTenant = null;
  everConnected = false;
  connected = false;
}

/**
 * Start receiving job events for a tenant. Returns an `unsubscribe` function.
 * The connection is shared: opened for the first subscriber, closed when the last one leaves.
 * @param {string} tenantId
 * @param {{onEvent: (e:Object)=>void, onConnectionChange?: (connected:boolean)=>void, onReconnect?: ()=>void}} handlers
 */
export function subscribeJobEvents(tenantId, handlers) {
  if (!tenantId) return () => {};
  if (client && clientTenant !== tenantId) closeClient(); // tenant changed (re-login)

  listeners.add(handlers);
  if (!client) {
    client = openClient(tenantId);
    clientTenant = tenantId;
  } else {
    handlers.onConnectionChange?.(connected);
  }

  return () => {
    listeners.delete(handlers);
    if (listeners.size === 0) closeClient();
  };
}
