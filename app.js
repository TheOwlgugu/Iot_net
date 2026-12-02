"use strict";

const byId = (id) => document.getElementById(id);
const list = byId("device-list");
const content = byId("display-content");
const select = byId("metric");
const startInput = byId("start");
const endInput = byId("end");
const feedback = byId("feedback");
const downloadButton = byId("download-button");
const loadMore = byId("load-more");
const operations = [...document.querySelectorAll("[data-mode]")];
const statusLabel = { online: "在线", offline: "离线", unknown: "暂无状态" };
const zone = "Asia/Shanghai";
const day = 86_400_000;
const clock = new Intl.DateTimeFormat("zh-CN", { timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const state = { devices: [], device: null, mode: "live", metric: demoData.metrics[1], cooldown: 0 };
const workspace = byId("workspace");
const loginPage = byId("login-page");
const loginForm = byId("login-form");
const loginFeedback = byId("login-feedback");
const logout = byId("logout");
let dashboard = null;
let view = null;
let polling = false;
let downloading = false;

const formatId = (id) => String(id).padStart(3, "0");
const formatTime = (time) => date.format(time) + " " + clock.format(time);
const localInput = (time) => date.format(time) + "T" + clock.format(time).slice(0, 5);
const midnight = (time) => Date.parse(date.format(time) + "T00:00:00+08:00");

function make(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

function renderDevices() {
  const scroll = list.scrollTop;
  byId("device-count").textContent = state.devices.length + " 台";
  const focused = document.activeElement?.dataset.deviceId;
  list.replaceChildren(...state.devices.map((device) => {
    const item = make("li");
    const button = make("button", formatId(device.id));
    const status = statusLabel[device.status];
    const dot = make("span");
    dot.className = "dot " + device.status;
    dot.setAttribute("aria-hidden", "true");
    button.type = "button";
    button.className = "device-button";
    button.dataset.deviceId = device.id;
    button.title = status;
    button.setAttribute("aria-label", "设备 " + formatId(device.id) + "，" + status);
    button.setAttribute("aria-pressed", String(device.id === state.device?.id));
    button.append(dot);
    item.append(button);
    return item;
  }));
  if (focused) list.querySelector('[data-device-id="' + focused + '"]')?.focus({ preventScroll: true });
  list.scrollTop = scroll;
}

function renderLive(rows) {
  const cards = make("div");
  cards.className = "metrics";
  for (const metric of demoData.metrics) {
    const row = rows.find(item => item.dataType === metric.id);
    const card = make("div");
    const value = make("p", row ? row.value.toFixed(metric.decimals) : "");
    value.className = "metric-value";
    if (row && metric.unit) {
      const unit = make("span", " " + metric.unit);
      unit.className = "metric-unit";
      value.append(unit);
    }
    const time = make("p", row ? formatTime(row.time) : "暂无读数");
    time.className = "muted";
    card.className = "metric";
    card.append(make("p", metric.name), value, time);
    cards.append(card);
  }
  content.replaceChildren(cards);
}

function drawChart(canvas, rows, start, metric) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width < 100 || height < 80) return;
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const ctx = canvas.getContext("2d");
  ctx.scale(pixelRatio, pixelRatio);
  const left = 52;
  const right = width - 24;
  const top = 14;
  const bottom = height - 33;
  const values = rows.map((row) => row.value);
  const min = metric.id === 0 ? 0 : Math.floor(Math.min(...values));
  const max = metric.id === 0 ? 1 : Math.max(min + 1, Math.ceil(Math.max(...values)));
  const x = (time) => left + (right - left) * (time - start) / day;
  const y = (value) => bottom - (bottom - top) * (value - min) / (max - min);
  ctx.strokeStyle = "#dce6ee";
  ctx.fillStyle = "#52677a";
  ctx.font = '13px "Segoe UI", sans-serif';
  const levels = metric.id === 0 ? 1 : 4;
  for (let i = 0; i <= levels; i++) {
    const level = min + (max - min) * i / levels;
    const lineY = y(level);
    ctx.beginPath();
    ctx.moveTo(left, lineY);
    ctx.lineTo(right, lineY);
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(Number(level.toFixed(2)), left - 8, lineY + 4);
  }
  ctx.textAlign = "center";
  for (let hour = 0; hour <= 24; hour += width < 460 ? 8 : 4) {
    ctx.fillText(String(hour).padStart(2, "0") + ":00", x(start + hour * 3_600_000), height - 10);
  }
  ctx.beginPath();
  ctx.strokeStyle = "#087b72";
  ctx.lineWidth = 2;
  ctx.moveTo(x(rows[0].time), y(rows[0].value));
  for (let i = 1; i < rows.length; i++) {
    if (metric.id === 0) ctx.lineTo(x(rows[i].time), y(rows[i - 1].value));
    ctx.lineTo(x(rows[i].time), y(rows[i].value));
  }
  ctx.stroke();
  ctx.beginPath();
  const last = rows[rows.length - 1];
  ctx.arc(x(last.time), y(last.value), 3.5, 0, 2 * Math.PI);
  ctx.fillStyle = "#087b72";
  ctx.fill();
}

let chart = null;
const resize = new ResizeObserver(() => {
  if (chart) drawChart(chart.canvas, chart.rows, chart.start, state.metric);
});
resize.observe(content);

function empty(message) {
  const paragraph = make("p", message);
  paragraph.className = "empty";
  content.replaceChildren(paragraph);
}

function renderChart(rows, start) {
  if (!rows.length) {
    chart = null;
    empty("今天暂无该指标的记录。");
    return;
  }
  const canvas = chart?.canvas ?? make("canvas");
  canvas.className = "chart";
  canvas.setAttribute("role", "img");
  const title = state.metric.name + "，" + date.format(start) + "全天趋势，已有 " + rows.length + " 条记录";
  canvas.setAttribute("aria-label", title);
  canvas.textContent = title;
  if (!canvas.isConnected) content.replaceChildren(canvas);
  chart = { canvas, rows, start };
  drawChart(canvas, rows, start, state.metric);
}

function renderHistory(current) {
  const table = make("table");
  table.className = "table";
  table.setAttribute("aria-label", state.metric.name + "历史记录");
  const header = table.createTHead().insertRow();
  for (const label of ["记录时间", "读数", "单位"]) {
    const cell = make("th", label);
    cell.scope = "col";
    header.append(cell);
  }
  const body = table.createTBody();
  let cursor = null;
  let loading = false;
  async function appendPage() {
    if (loading) return;
    loading = true;
    loadMore.disabled = true;
    try {
      const result = await dataSource.history(state.device, state.metric, cursor, current.signal);
      if (current.signal.aborted) return;
      if (!body.rows.length && !result.items.length) empty("暂无该指标的历史记录。");
      else if (!table.isConnected) content.replaceChildren(table);
      for (const row of result.items) {
        const record = body.insertRow();
        for (const value of [formatTime(row.time), row.value.toFixed(state.metric.decimals), state.metric.unit]) {
          record.insertCell().textContent = value;
        }
      }
      cursor = result.nextCursor;
      loadMore.hidden = cursor === null;
      loadMore.textContent = "加载更早记录";
      feedback.textContent = "";
    } catch (error) {
      if (!reportError(error, current.signal)) return;
      if (!body.rows.length) empty("历史记录加载失败。");
      loadMore.hidden = false;
      loadMore.textContent = "重试加载";
    } finally {
      loading = false;
      if (!current.signal.aborted) loadMore.disabled = false;
    }
  }
  loadMore.onclick = appendPage;
  content.onscroll = () => {
    if (cursor !== null && content.scrollTop + content.clientHeight >= content.scrollHeight - 32) appendPage();
  };
  appendPage();
}

function filenameTime(input) {
  return input.replaceAll("-", "").replace("T", "-").replace(":", "");
}

function downloadName() {
  return formatId(state.device.id) + "_" + (state.metric.fileName || state.metric.name) + "_" +
    filenameTime(startInput.value) + "至" + filenameTime(endInput.value) + ".json";
}

function renderDownload() {
  const details = make("dl");
  details.className = "summary";
  for (const [label, value] of [
    ["数据类型", state.metric.name],
    ["时间范围", startInput.value.replace("T", " ") + " 至 " + endInput.value.replace("T", " ")],
    ["文件名", startInput.value && endInput.value ? downloadName() : "请选择起止时间"],
  ]) {
    const line = make("div");
    line.append(make("dt", label), make("dd", value));
    details.append(line);
  }
  content.replaceChildren(details);
}

function renderView() {
  view?.abort();
  view = new AbortController();
  view.loading = false;
  chart = null;
  content.onscroll = null;
  loadMore.hidden = true;
  loadMore.onclick = null;
  content.scrollTop = 0;
  const operation = operations.find((button) => button.dataset.mode === state.mode);
  updateCaption();
  byId("display-heading").textContent = operation.textContent;
  const note = byId("display-note");
  note.textContent = "";
  note.hidden = state.mode !== "live" && state.mode !== "chart";
  byId("query-fields").hidden = !state.device || state.mode === "live";
  byId("download-fields").hidden = !state.device || state.mode !== "download";
  if (!state.device) {
    empty("暂无登记设备。");
    return;
  }
  empty("正在读取数据…");
  if (state.mode === "live" || state.mode === "chart") refreshView();
  if (state.mode === "history") renderHistory(view);
  if (state.mode === "download") renderDownload();
}

function updateCaption() {
  byId("device-caption").textContent = state.device
    ? "设备 " + formatId(state.device.id) + " · " + statusLabel[state.device.status]
    : "设备";
}

function reportError(error, signal) {
  if (signal?.aborted) return false;
  if (error.status === 401 && !demoMode) {
    showLogin("会话已结束，请重新登录。");
    return false;
  }
  feedback.textContent = error.message || "请求失败，请稍后重试。";
  return true;
}

async function refreshView() {
  const current = view;
  if (!current || current.loading || !state.device || !["live", "chart"].includes(state.mode)) return;
  current.loading = true;
  const now = Date.now();
  const isLive = state.mode === "live";
  const start = midnight(now);
  try {
    const result = isLive
      ? await dataSource.latest(state.device, current.signal)
      : await dataSource.chart(state.device, state.metric, start, start + day, current.signal);
    if (current.signal.aborted) return;
    if (isLive) {
      renderLive(result);
      byId("display-note").textContent = "刷新于 " + clock.format(Date.now());
    } else {
      renderChart(result.items, start);
      byId("display-note").textContent = date.format(start) + " · " + state.metric.name +
        (state.metric.unit ? " (" + state.metric.unit + ")" : "") +
        (result.truncated ? " · 仅显示前 20,000 条" : "");
    }
    current.loaded = true;
  } catch (error) {
    if (reportError(error, current.signal) && !current.loaded) empty("数据加载失败。");
  } finally {
    current.loading = false;
  }
}

function updateCooldown() {
  const remaining = Math.max(0, Math.ceil((state.cooldown - Date.now()) / 1000));
  downloadButton.disabled = downloading || remaining > 0;
  downloadButton.textContent = downloading ? "正在下载…" : remaining ? "请等待 " + remaining + " 秒" : "下载 JSON";
}

list.addEventListener("click", (event) => {
  const button = event.target.closest("[data-device-id]");
  if (!button) return;
  state.device = state.devices.find((device) => device.id === Number(button.dataset.deviceId));
  list.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-pressed", "true");
  feedback.textContent = "";
  renderView();
});

for (const button of operations) {
  button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    for (const operation of operations) operation.setAttribute("aria-pressed", String(operation === button));
    feedback.textContent = "";
    renderView();
  });
}

select.addEventListener("change", () => {
  state.metric = demoData.metrics.find((metric) => metric.id === Number(select.value));
  feedback.textContent = "";
  renderView();
});
for (const input of [startInput, endInput]) {
  input.addEventListener("change", () => {
    feedback.textContent = "";
    if (state.device && state.mode === "download") renderDownload();
  });
}

byId("controls-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.mode !== "download" || !state.device || downloading || Date.now() < state.cooldown) return;
  const start = Date.parse(startInput.value + ":00+08:00");
  const end = Date.parse(endInput.value + ":00+08:00");
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || end - start > 7 * day) {
    feedback.textContent = "请选择有效的起止时间，开始时间须早于结束时间，跨度最多 7 天。";
    return;
  }
  const signal = dashboard.signal;
  const filename = downloadName();
  downloading = true;
  updateCooldown();
  const requested = Date.now();
  try {
    const blob = await dataSource.download(state.device, state.metric, start, end, signal);
    if (signal.aborted) return;
    state.cooldown = requested + 10_000;
    const url = URL.createObjectURL(blob);
    const link = make("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    feedback.textContent = "已发起下载。";
  } catch (error) {
    if (reportError(error, signal)) {
      if (error.retryAfter) state.cooldown = Date.now() + error.retryAfter * 1000;
      else if (error.status === 413) state.cooldown = requested + 10_000;
    }
  } finally {
    if (!signal.aborted) {
      downloading = false;
      updateCooldown();
    }
  }
});

for (const metric of demoData.metrics) {
  const option = make("option", metric.name);
  option.value = metric.id;
  select.append(option);
}
select.value = state.metric.id;
const now = Date.now();
startInput.value = localInput(midnight(now));
endInput.value = localInput(Math.floor(now / 60_000) * 60_000 + 60_000);
content.tabIndex = 0;
setInterval(updateCooldown, 250);

async function refreshVisibleData() {
  if (!dashboard || document.hidden || polling) return;
  const signal = dashboard.signal;
  polling = true;
  try {
    const currentId = state.device?.id;
    const devices = await dataSource.devices(signal);
    if (signal.aborted) return;
    const selectedId = state.device?.id;
    state.devices = devices;
    state.device = devices.find(device => device.id === selectedId) ?? devices[0] ?? null;
    renderDevices();
    if (!view || state.device?.id !== selectedId) {
      renderView();
    } else {
      updateCaption();
      if (currentId === selectedId) await refreshView();
    }
  } catch (error) {
    reportError(error, signal);
  } finally {
    if (!signal.aborted) polling = false;
  }
}

function showLogin(message = "") {
  dashboard?.abort();
  view?.abort();
  dashboard = null;
  view = null;
  chart = null;
  polling = false;
  downloading = false;
  state.devices = [];
  state.device = null;
  state.cooldown = 0;
  list.replaceChildren();
  content.replaceChildren();
  workspace.hidden = true;
  logout.hidden = true;
  loginPage.hidden = false;
  loginFeedback.textContent = message;
}

function showDashboard() {
  dashboard = new AbortController();
  loginPage.hidden = true;
  workspace.hidden = false;
  logout.hidden = demoMode;
  byId("demo-label").hidden = !demoMode;
  feedback.textContent = "";
  empty("正在读取设备列表…");
  refreshVisibleData();
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  const button = loginForm.querySelector("button");
  button.disabled = true;
  loginFeedback.textContent = "正在登录…";
  try {
    await dataSource.login(Object.fromEntries(new FormData(loginForm)));
    loginForm.reset();
    showDashboard();
  } catch (error) {
    loginFeedback.textContent = error.message +
      (error.retryAfter ? " 剩余 " + error.retryAfter + " 秒。" : "");
  } finally {
    button.disabled = false;
  }
});

logout.addEventListener("click", async () => {
  logout.disabled = true;
  try {
    await dataSource.logout();
    showLogin();
  } catch (error) {
    reportError(error);
  } finally {
    logout.disabled = false;
  }
});

if (demoMode) showDashboard();
else dataSource.session().then(result => {
  if (result.authenticated) showDashboard();
  else showLogin();
}).catch(error => showLogin(error.message));

setInterval(refreshVisibleData, 10_000);
document.addEventListener("visibilitychange", refreshVisibleData);
