"use strict";

const demoMode = new URLSearchParams(location.search).get("demo") === "1";

async function api(path, options = {}) {
  const response = await fetch("/web-api" + path, {
    method: options.method,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
    credentials: "same-origin",
    signal: options.signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const error = new Error(body?.error || "请求失败，请稍后重试。");
    error.status = response.status;
    error.retryAfter = Number(response.headers.get("Retry-After")) || 0;
    throw error;
  }
  if (options.download) return response.blob();
  return response.status === 204 ? undefined : response.json();
}

function query(path, parameters) {
  return path + "?" + new URLSearchParams(parameters);
}

const dataSource = demoMode ? {
  async devices() { return demoData.devices; },
  async latest(device) {
    const now = Date.now();
    return demoData.metrics.map(metric => demoData.latest(device, metric, now)).filter(Boolean);
  },
  async chart(device, metric, start, end) {
    return { items: demoData.history(device, metric, start, end, Date.now()), truncated: false };
  },
  async history(device, metric, cursor) {
    const now = Date.now();
    const end = cursor === null ? now + 1 : Number(cursor);
    const rows = demoData.history(device, metric, now - 7 * 86_400_000, end, now).reverse();
    const items = rows.slice(0, 50);
    return { items, nextCursor: rows.length > 50 ? String(items[49].time) : null };
  },
  async download(device, metric, start, end) {
    const rows = demoData.history(device, metric, start, end, Date.now());
    return new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
  },
} : {
  session() { return api("/session"); },
  login(body) { return api("/login", { method: "POST", body }); },
  logout() { return api("/logout", { method: "POST" }); },
  async devices(signal) { return (await api("/devices", { signal })).items; },
  async latest(device, signal) { return (await api("/devices/" + device.id + "/latest", { signal })).items; },
  chart(device, metric, start, end, signal) {
    return api(query("/devices/" + device.id + "/chart", { type: metric.id, start, end }), { signal });
  },
  history(device, metric, cursor, signal) {
    const params = { type: metric.id };
    if (cursor !== null) params.cursor = cursor;
    return api(query("/devices/" + device.id + "/history", params), { signal });
  },
  download(device, metric, start, end, signal) {
    return api(query("/devices/" + device.id + "/export", { type: metric.id, start, end }), { signal, download: true });
  },
};
