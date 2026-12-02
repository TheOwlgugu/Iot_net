"use strict";

const demoData = (() => {
  const metrics = [
    { id: 0, name: "光照", unit: "", decimals: 0 },
    { id: 1, name: "温度", unit: "°C", decimals: 2 },
    { id: 2, name: "CO₂", fileName: "CO2", unit: "ppm", decimals: 0 },
    { id: 3, name: "湿度", unit: "%", decimals: 2 },
    { id: 4, name: "PM2.5", unit: "µg/m³", decimals: 0 },
    { id: 5, name: "土壤湿度", unit: "%", decimals: 1 },
  ];
  const devices = Array.from({ length: 24 }, (_, index) => ({
    id: index + 1,
    status: index < 18 ? (index % 4 === 2 ? "offline" : "online") : "unknown",
  }));
  const day = 86_400_000;
  const halfHour = 1_800_000;
  const registeredMetrics = [
    [0, 1, 2, 3, 5],
    [1, 2, 3, 4],
    [0, 1, 5],
    [0, 1, 2, 3, 4, 5],
  ];

  function sample(device, metric, time) {
    const phase = (time + 8 * 3_600_000) % day / day * 2 * Math.PI;
    const wave = Math.sin(phase - 2);
    const variation = Math.sin(time / 2_900_000 + device.id);
    const values = [
      wave > -.3 ? 1 : 0,
      22 + device.id / 7 + 3 * wave + variation / 4,
      510 + 115 * wave + 15 * variation,
      56 - 8 * wave + variation,
      12 + 4 * wave + 3 * variation,
      62 + 4 * wave + variation,
    ];
    return {
      deviceId: device.id,
      dataType: metric.id,
      value: Number(values[metric.id].toFixed(metric.decimals)),
      time,
    };
  }

  function hasReadings(device, metric) {
    return device.status !== "unknown" &&
      registeredMetrics[(device.id - 1) % registeredMetrics.length].includes(metric.id);
  }

  function latest(device, metric, now) {
    if (!hasReadings(device, metric)) return null;
    const cutoff = device.status === "offline" ? now - 3 * 3_600_000 : now;
    const interval = device.status === "online" ? 10_000 : halfHour;
    return sample(device, metric, Math.floor(cutoff / interval) * interval);
  }

  function history(device, metric, start, end, now) {
    const newest = latest(device, metric, now);
    if (!newest) return [];
    const rows = [];
    const earliest = Math.max(start, now - 7 * day);
    for (let time = Math.ceil(earliest / halfHour) * halfHour;
      time < end && time < newest.time; time += halfHour) {
      rows.push(sample(device, metric, time));
    }
    if (newest.time >= earliest && newest.time < end) rows.push(newest);
    return rows;
  }

  return { devices, metrics, latest, history };
})();
