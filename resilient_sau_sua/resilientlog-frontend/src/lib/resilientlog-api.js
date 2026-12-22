const API_BASE_URL =
  (process.env.NEXT_PUBLIC_RESILIENTLOG_API_URL || "").replace(/\/$/, "");

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      cache: "no-store",
    });
  } catch {
    throw new Error(
      `Không kết nối được ResilientLog API${API_BASE_URL ? ` tại ${API_BASE_URL}` : " qua máy chủ ứng dụng"}. Hãy kiểm tra FastAPI và cấu hình API.`,
    );
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      typeof body.detail === "string"
        ? body.detail
        : body.detail?.message || JSON.stringify(body.detail || body);
    throw new Error(detail || `API request failed (${response.status}).`);
  }
  return body;
}

function toIsoTimestamp(value) {
  if (value == null) return null;
  const date =
    typeof value === "number"
      ? new Date(value)
      : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("originGps.timestamp không hợp lệ.");
  }
  return date.toISOString();
}

export const resilientLogApi = {
  async getActiveSessions() {
    return request("/api/sessions/active", { method: "GET" });
  },

  async getPersistedSessions(limit = 500) {
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 500));
    return request(`/api/admin/sessions?limit=${safeLimit}`, { method: "GET" });
  },

  async resolveOrigin(input) {
    return request("/api/locations/resolve-origin", {
      method: "POST",
      body: JSON.stringify({
        latitude: Number(input.latitude),
        longitude: Number(input.longitude),
        accuracy: input.accuracy == null ? null : Number(input.accuracy),
      }),
    });
  },

  async resolveCoordinate(input) {
    return request("/api/locations/resolve-coordinate", {
      method: "POST",
      body: JSON.stringify({
        latitude: Number(input.latitude),
        longitude: Number(input.longitude),
      }),
    });
  },

  async getHistoricalMappingSummary() {
    return request("/api/admin/historical-mappings", { method: "GET" });
  },

  async getOdPlaceCandidates() {
    return request("/api/locations/od-candidates", { method: "GET" });
  },

  async getSessionReferenceOptions() {
    return request("/api/reference/session-options", { method: "GET" });
  },

  async evaluateRouteExposure(input) {
    const sessionId = String(input.sessionId);
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/routes/historical-exposure`, {
      method: "POST",
      body: JSON.stringify({
        sessionId,
        routeId: String(input.routeId),
        graphVersion: String(input.graphVersion),
        datasetVersion: String(input.datasetVersion),
        configVersion: input.configVersion || null,
        parameterSnapshotId: input.parameterSnapshotId || null,
        scenarioId: input.scenarioId || null,
      }),
    });
  },

  async ensureSession(input) {
    const originGps = input.originGps
      ? {
          latitude: Number(input.originGps.latitude),
          longitude: Number(input.originGps.longitude),
          accuracy:
            input.originGps.accuracy == null
              ? null
              : Number(input.originGps.accuracy),
          timestamp: toIsoTimestamp(input.originGps.timestamp),
        }
      : null;

    return request("/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        sessionId: String(input.sessionId),
        originNodeId: Number(input.originNodeId),
        destinationNodeId: Number(input.destinationNodeId),
        odVersion: Number(input.odVersion || 1),
        scenarioId: String(input.scenarioId),
        vehicleType: input.vehicleType || null,
        cargoGroup: input.cargoGroup || null,
        originSelectionMethod: input.originSelectionMethod,
        originGps,
        originEndpoint: input.originEndpoint || null,
        destinationEndpoint: input.destinationEndpoint || null,
        datasetVersion: String(input.datasetVersion),
      }),
    });
  },

  async updateSessionOD(input) {
    const sessionId = String(input.sessionId);
    const originGps = input.originGps
      ? {
          latitude: Number(input.originGps.latitude),
          longitude: Number(input.originGps.longitude),
          accuracy: input.originGps.accuracy == null ? null : Number(input.originGps.accuracy),
          timestamp: toIsoTimestamp(input.originGps.timestamp),
        }
      : null;

    return request(`/api/sessions/${encodeURIComponent(sessionId)}/od`, {
      method: "PUT",
      body: JSON.stringify({
        sessionId,
        originNodeId: Number(input.originNodeId),
        destinationNodeId: Number(input.destinationNodeId),
        odVersion: Number(input.odVersion),
        originSelectionMethod: input.originSelectionMethod,
        originGps,
        originEndpoint: input.originEndpoint,
        destinationEndpoint: input.destinationEndpoint,
      }),
    });
  },

  async resolveConfig(input) {
    return request("/api/sessions/resolve-config", {
      method: "POST",
      body: JSON.stringify({
        sessionId: String(input.sessionId),
        requestedConfig: input.requestedConfig || {},
        datasetVersion: String(input.datasetVersion),
        scenarioId: String(input.scenarioId),
        originNodeId: Number(input.originNodeId),
        destinationNodeId: Number(input.destinationNodeId),
      }),
    });
  },

  async routeBaseDijkstra(input) {
    const sessionId = String(input.sessionId);
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/routes/baseline`, {
      method: "POST",
      body: JSON.stringify({
        sessionId,
        originNodeId: Number(input.originNodeId),
        destinationNodeId: Number(input.destinationNodeId),
        parameterSnapshotId: String(input.parameterSnapshotId),
      }),
    });
  },


  async startSessionTracking(input) {
    const sessionId = String(input.sessionId);
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/start-tracking`, {
      method: "POST",
      body: JSON.stringify({ gpsSourceType: input.gpsSourceType }),
    });
  },

  async transitionSessionStatus(input) {
    const sessionId = String(input.sessionId);
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/transition`, {
      method: "POST",
      body: JSON.stringify({
        expectedPreviousStatus: input.expectedPreviousStatus,
        newStatus: input.newStatus,
        sourceEvent: input.sourceEvent || "SESSION_STATUS_CHANGED",
        reason: input.reason || null,
        gpsSourceType: input.gpsSourceType || null,
        graphVersion: String(input.graphVersion),
        configVersion: String(input.configVersion),
      }),
    });
  },

  async mapMatchGps(input) {
    const sessionId = String(input.sessionId);
    const sample = input.sample || {};
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/gps-samples`, {
      method: "POST",
      body: JSON.stringify({
        sessionId,
        activeRouteId: String(input.activeRouteId),
        graphVersion: String(input.graphVersion),
        configVersion: input.configVersion || null,
        parameterSnapshotId: input.parameterSnapshotId || null,
        config: input.config || {},
        sample: {
          Step_No: Number(sample.Step_No),
          Source_Type: sample.Source_Type,
          Sample_Timestamp: toIsoTimestamp(sample.Sample_Timestamp),
          Latitude: Number(sample.Latitude),
          Longitude: Number(sample.Longitude),
          Accuracy_m: sample.Accuracy_m == null ? null : Number(sample.Accuracy_m),
          Received_At: toIsoTimestamp(sample.Received_At),
          GPS_Sim_Timestamp: sample.GPS_Sim_Timestamp ? toIsoTimestamp(sample.GPS_Sim_Timestamp) : null,
          GPS_Sim_Lat: sample.GPS_Sim_Lat == null ? null : Number(sample.GPS_Sim_Lat),
          GPS_Sim_Lon: sample.GPS_Sim_Lon == null ? null : Number(sample.GPS_Sim_Lon),
        },
      }),
    });
  },

  async evaluateHistorical(input) {
    const sessionId = String(input.sessionId);
    const gpsSampleId = input.gpsSample?.GPS_Sample_ID || input.gpsSampleId;
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/historical-evaluation`, {
      method: "POST",
      body: JSON.stringify({
        sessionId,
        gpsSampleId: String(gpsSampleId),
        routeId: String(input.routeId),
        warningDistance: Number(input.warningDistance),
        scenarioId: input.scenarioId || null,
        configVersion: input.configVersion || null,
        parameterSnapshotId: input.parameterSnapshotId || null,
      }),
    });
  },

  async getEligibleHistoricalEdges(input) {
    return request("/api/historical-mappings/eligible", {
      method: "POST",
      body: JSON.stringify({
        scenarioId: String(input.scenarioId),
        graphVersion: String(input.graphVersion),
        datasetVersion: String(input.datasetVersion),
        mapMatchRuleVersion: String(input.mapMatchRuleVersion),
        configVersion: input.configVersion || null,
        config: input.config || {},
      }),
    });
  },

  async findAlternativeRoutes(input) {
    const sessionId = String(input.sessionId);
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/reroute-options`, {
      method: "POST",
      body: JSON.stringify({
        sessionId,
        algorithm: input.algorithm || "YEN",
        k: Number(input.k || 3),
        originCurrentPosition: input.originCurrentPosition,
        destinationNodeId: Number(input.destinationNodeId),
        graphVersion: String(input.graphVersion),
        eligibleHistoricalEdgeIds: input.eligibleHistoricalEdgeIds || [],
        avoidanceHistoricalEdgeIds: input.avoidanceHistoricalEdgeIds || [],
        rerouteTriggerId: input.rerouteTriggerId || null,
        configVersion: input.configVersion || null,
        config: input.config || {},
      }),
    });
  },

  async commitRouteDecision(input) {
    const sessionId = String(input.sessionId);
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/route-decisions`, {
      method: "POST",
      body: JSON.stringify({
        decision: input.decision,
        selectedRouteId: input.selectedRouteId || null,
        activeRouteId: String(input.activeRouteId),
        snapshotId: String(input.snapshotId),
        sourceGpsSampleId: String(input.sourceGpsSampleId),
        rerouteRunId: String(input.rerouteRunId),
        parameterSnapshotId: String(input.parameterSnapshotId),
        configVersion: String(input.configVersion),
      }),
    });
  },
};

export function installResilientLogApi() {
  if (typeof window === "undefined") return () => {};

  const previous = window.ResilientLogAPI || {};
  const installed = { ...previous, ...resilientLogApi };
  window.ResilientLogAPI = installed;

  return () => {
    if (window.ResilientLogAPI !== installed) return;
    if (previous && Object.keys(previous).length > 0) {
      window.ResilientLogAPI = previous;
    } else {
      delete window.ResilientLogAPI;
    }
  };
}
