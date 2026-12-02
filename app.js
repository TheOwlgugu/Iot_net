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
const pageSize = 50;
const clock = new Intl.DateTimeFormat("zh-CN", { timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const state = { device: demoData.devices[0], mode: "live", metric: demoData.metrics[1], cooldown: 0 };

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
  byId("device-count").textContent = demoData.devices.length + " 台";
  list.replaceChildren(...demoData.devices.map((device) => {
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
    button.setAttribute("aria-pressed", String(device === state.device));
    button.append(dot);
    item.append(button);
    return item;
  }));
  list.scrollTop = scroll;
}

function renderLive(now) {
  const cards = make("div");
  cards.className = "metrics";
  for (const metric of demoData.metrics) {
    const row = demoData.latest(state.device, metric, now);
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

function renderChart(now) {
  const start = midnight(now);
  const rows = demoData.history(state.device, state.metric, start, start + day, now);
  if (!rows.length) {
    chart = null;
    empty("今天暂无该指标的记录。");
    return;
  }
  const canvas = chart?.canvas ?? make("canvas");
  canvas.className = "chart";
  canvas.setAttribute("role", "img");
  const title = state.metric.name + "，" + date.format(now) + "全天趋势，已有 " + rows.length + " 条记录";
  canvas.setAttribute("aria-label", title);
  canvas.textContent = title;
  if (!canvas.isConnected) content.replaceChildren(canvas);
  chart = { canvas, rows, start };
  drawChart(canvas, rows, start, state.metric);
}

function renderHistory(now) {
  const rows = demoData.history(state.device, state.metric, now - 7 * day, now + 1, now).reverse();
  if (!rows.length) {
    empty("暂无该指标的历史记录。");
    return;
  }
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
  let offset = 0;
  function appendPage() {
    for (const row of rows.slice(offset, offset + pageSize)) {
      const record = body.insertRow();
      for (const value of [formatTime(row.time), row.value.toFixed(state.metric.decimals), state.metric.unit]) {
        record.insertCell().textContent = value;
      }
    }
    offset += pageSize;
    loadMore.hidden = offset >= rows.length;
  }
  loadMore.onclick = appendPage;
  content.onscroll = () => {
    if (!loadMore.hidden && content.scrollTop + content.clientHeight >= content.scrollHeight - 32) appendPage();
  };
  appendPage();
  content.replaceChildren(table);
}

function filenameTime(input) {
  return input.replaceAll("-", "").replace("T", "-").replace(":", "");
}

function downloadName() {
  return formatId(state.device.id) + "_" + state.metric.name + "_" +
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

function renderView(now = Date.now()) {
  chart = null;
  content.onscroll = null;
  loadMore.hidden = true;
  loadMore.onclick = null;
  content.scrollTop = 0;
  const operation = operations.find((button) => button.dataset.mode === state.mode);
  byId("device-caption").textContent = "设备 " + formatId(state.device.id) + " · " + statusLabel[state.device.status];
  byId("display-heading").textContent = operation.textContent;
  const note = byId("display-note");
  note.textContent = "";
  note.hidden = state.mode !== "live" && state.mode !== "chart";
  byId("query-fields").hidden = state.mode === "live";
  byId("download-fields").hidden = state.mode !== "download";
  if (state.mode === "live") {
    renderLive(now);
    byId("display-note").textContent = "刷新于 " + clock.format(now);
  }
  if (state.mode === "chart") {
    renderChart(now);
    byId("display-note").textContent = date.format(now) + " · " + state.metric.name + (state.metric.unit ? " (" + state.metric.unit + ")" : "");
  }
  if (state.mode === "history") renderHistory(now);
  if (state.mode === "download") renderDownload();
}

function updateCooldown() {
  const remaining = Math.max(0, Math.ceil((state.cooldown - Date.now()) / 1000));
  downloadButton.disabled = remaining > 0;
  downloadButton.textContent = remaining ? "请等待 " + remaining + " 秒" : "下载 JSON";
}

list.addEventListener("click", (event) => {
  const button = event.target.closest("[data-device-id]");
  if (!button) return;
  state.device = demoData.devices.find((device) => device.id === Number(button.dataset.deviceId));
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
    renderDownload();
  });
}

byId("controls-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (state.mode !== "download" || Date.now() < state.cooldown) return;
  const start = Date.parse(startInput.value + ":00+08:00");
  const end = Date.parse(endInput.value + ":00+08:00");
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || end - start > 7 * day) {
    feedback.textContent = "请选择有效的起止时间，开始时间须早于结束时间，跨度最多 7 天。";
    return;
  }
  state.cooldown = Date.now() + 10_000;
  updateCooldown();
  const rows = demoData.history(state.device, state.metric, start, end, Date.now());
  if (!rows.length) {
    feedback.textContent = "所选时段暂无记录。";
    return;
  }
  const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = make("a");
  link.href = url;
  link.download = downloadName();
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  feedback.textContent = "已发起下载，共 " + rows.length + " 条示例记录。";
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
renderDevices();
renderView(now);
setInterval(updateCooldown, 250);

function refreshVisibleData() {
  if (!document.hidden && (state.mode === "live" || state.mode === "chart")) renderView();
}
setInterval(refreshVisibleData, 10_000);
document.addEventListener("visibilitychange", refreshVisibleData);
