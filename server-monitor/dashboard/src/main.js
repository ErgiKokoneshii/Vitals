import { recentSamples } from "./api.js";
import {
  computeNetworkRates,
  formatAge,
  formatBytes,
  formatLocalTime,
  formatRate,
  parseUtcTimestamp,
  usageLevel,
} from "./format.js";
import { computeNiceMax, renderChart } from "./components/MetricsChart.js";
import { createVitalsWorld } from "./components/VitalsWorld.js";

const SAMPLE_LIMIT = 61;
const POLL_INTERVAL_MS = 2000;
const STALE_AFTER_SECONDS = 10;

const el = {
  worldCanvas: document.getElementById("world-canvas"),
  scrollPct: document.getElementById("scroll-pct"),
  scrollThumb: document.getElementById("scroll-thumb"),
  scrollCue: document.getElementById("scroll-cue"),
  sceneHealthTag: document.getElementById("scene-health-tag"),
  chapterLinks: Array.from(document.querySelectorAll(".chapter-link")),
  chapters: Array.from(document.querySelectorAll(".chapter")),

  statusPill: document.getElementById("status-pill"),
  statusText: document.getElementById("status-text"),
  statusMeta: document.getElementById("status-meta"),

  banner: document.getElementById("state-banner"),
  bannerTitle: document.getElementById("state-banner-title"),
  bannerDetail: document.getElementById("state-banner-detail"),

  glanceCpu: document.getElementById("glance-cpu"),
  glanceMem: document.getElementById("glance-mem"),
  glanceDisk: document.getElementById("glance-disk"),
  glanceLoad: document.getElementById("glance-load"),

  cpuValue: document.getElementById("cpu-value"),
  cpuBar: document.getElementById("cpu-bar"),
  cpuMeta: document.getElementById("cpu-meta"),

  memValue: document.getElementById("mem-value"),
  memBar: document.getElementById("mem-bar"),
  memMeta: document.getElementById("mem-meta"),

  diskValue: document.getElementById("disk-value"),
  diskBar: document.getElementById("disk-bar"),
  diskMeta: document.getElementById("disk-meta"),

  load1: document.getElementById("load1"),
  load5: document.getElementById("load5"),
  load15: document.getElementById("load15"),
  netRxNow: document.getElementById("net-rx-now"),
  netTxNow: document.getElementById("net-tx-now"),

  cpuSummary: document.getElementById("cpu-chart-summary"),
  cpuChart: document.getElementById("cpu-chart"),
  cpuXStart: document.getElementById("cpu-x-start"),
  cpuXMid: document.getElementById("cpu-x-mid"),
  cpuXEnd: document.getElementById("cpu-x-end"),

  memSummary: document.getElementById("mem-chart-summary"),
  memChart: document.getElementById("mem-chart"),
  memXStart: document.getElementById("mem-x-start"),
  memXMid: document.getElementById("mem-x-mid"),
  memXEnd: document.getElementById("mem-x-end"),

  netSummary: document.getElementById("net-chart-summary"),
  netYMax: document.getElementById("net-y-max"),
  netYMid: document.getElementById("net-y-mid"),
  netYMin: document.getElementById("net-y-min"),
  netChart: document.getElementById("net-chart"),
  netXStart: document.getElementById("net-x-start"),
  netXMid: document.getElementById("net-x-mid"),
  netXEnd: document.getElementById("net-x-end"),

  footerUpdated: document.getElementById("footer-updated"),
};

const world = createVitalsWorld(el.worldCanvas);

// Scroll synchronization -> Three.js camera spline + rail + nav state
function syncScroll() {
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll));

  world.setScrollProgress(progress);

  const pct = Math.round(progress * 100);
  el.scrollPct.textContent = `${String(pct).padStart(2, "0")}%`;
  el.scrollThumb.style.height = `${pct}%`;

  if (el.scrollCue) {
    el.scrollCue.classList.toggle("is-hidden", window.scrollY > 80);
  }
}

const chapterObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        const idx = entry.target.dataset.chapter;
        for (const link of el.chapterLinks) {
          link.classList.toggle("is-active", link.dataset.chapter === idx);
        }
      }
    }
  },
  { threshold: 0.25 }
);

for (const chapter of el.chapters) {
  chapterObserver.observe(chapter);
}

// Show Chapter 00 immediately on load
el.chapters[0]?.classList.add("is-visible");

window.addEventListener("scroll", syncScroll, { passive: true });
window.addEventListener("resize", syncScroll);
syncScroll();

function setStatus(level, text, meta) {
  el.statusPill.className = `status-pill ${level}`;
  el.statusText.textContent = text;
  el.statusMeta.textContent = meta;
}

function setBanner(visible, level = "", title = "", detail = "") {
  el.banner.hidden = !visible;
  el.banner.className = level ? `state-banner ${level}` : "state-banner";
  el.bannerTitle.textContent = title;
  el.bannerDetail.textContent = detail;
}

function setRailState(level, label) {
  el.sceneHealthTag.className = level ? `rail-state ${level}` : "rail-state";
  el.sceneHealthTag.textContent = label;
}

function formatPercent(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)}%` : "--";
}

function formatLoad(value) {
  return Number.isFinite(value) ? value.toFixed(2) : "--";
}

function setMeter(barEl, percent, baseClass = "meter-fill") {
  const clamped = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  barEl.style.width = `${clamped.toFixed(1)}%`;
  const level = usageLevel(percent);
  barEl.className = level ? `${baseClass} ${level}` : baseClass;
}

function setTimeAxis(startEl, midEl, endEl, dates) {
  const valid = dates.filter((d) => d instanceof Date && !Number.isNaN(d.getTime()));
  if (valid.length === 0) {
    startEl.textContent = "--:--:--";
    midEl.textContent = "--:--:--";
    endEl.textContent = "--:--:--";
    return;
  }

  startEl.textContent = formatLocalTime(valid[0]);
  midEl.textContent = valid.length >= 3 ? formatLocalTime(valid[Math.floor((valid.length - 1) / 2)]) : "";
  endEl.textContent = valid.length >= 2 ? formatLocalTime(valid[valid.length - 1]) : "";
}

function minMax(values) {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return null;
  return { min: Math.min(...valid), max: Math.max(...valid) };
}

function renderDashboard(rows) {
  const latest = rows[0];
  const oldestFirst = [...rows].reverse();

  const latestDate = parseUtcTimestamp(latest.ts);
  const ageSeconds = latestDate ? (Date.now() - latestDate.getTime()) / 1000 : null;
  const isStale = ageSeconds !== null && ageSeconds > STALE_AFTER_SECONDS;
  const timeLabel = latestDate ? formatLocalTime(latestDate) : formatLocalTime(new Date());

  if (isStale) {
    const ageLabel = formatAge(ageSeconds);
    setStatus("is-warn", "Stale", `${ageLabel} ago`);
    setBanner(
      true,
      "is-stale",
      "Stale data",
      `Newest sample is ${ageLabel} old (${timeLabel}). Check the collector container.`
    );
  } else {
    setStatus("is-ok", "Live", timeLabel);
    setBanner(false);
  }

  el.footerUpdated.textContent = `LAST SAMPLE // ${timeLabel}`;

  // Overview glance strip
  el.glanceCpu.textContent = formatPercent(latest.cpu_percent);
  el.glanceMem.textContent = formatPercent(latest.mem_percent);
  el.glanceDisk.textContent = formatPercent(latest.disk_percent);
  el.glanceLoad.textContent = formatLoad(latest.load1);

  // CPU
  const cpuValues = oldestFirst.map((r) => r.cpu_percent);
  const cpuStats = minMax(cpuValues);
  el.cpuValue.textContent = formatPercent(latest.cpu_percent);
  setMeter(el.cpuBar, latest.cpu_percent);
  el.cpuMeta.textContent = cpuStats
    ? `Min ${cpuStats.min.toFixed(1)}% · Peak ${cpuStats.max.toFixed(1)}%`
    : "Range --";

  // Memory (KiB -> bytes)
  const memTotalBytes = Number.isFinite(latest.mem_total_kb) ? latest.mem_total_kb * 1024 : null;
  const memAvailBytes = Number.isFinite(latest.mem_available_kb)
    ? latest.mem_available_kb * 1024
    : null;
  const memUsedBytes =
    memTotalBytes !== null && memAvailBytes !== null
      ? Math.max(0, memTotalBytes - memAvailBytes)
      : null;

  el.memValue.textContent = formatPercent(latest.mem_percent);
  setMeter(el.memBar, latest.mem_percent, "meter-fill is-mem");
  el.memMeta.textContent =
    memUsedBytes !== null && memTotalBytes !== null
      ? `${formatBytes(memUsedBytes)} / ${formatBytes(memTotalBytes)} used`
      : "-- / -- used";

  // Disk
  el.diskValue.textContent = formatPercent(latest.disk_percent);
  setMeter(el.diskBar, latest.disk_percent);
  el.diskMeta.textContent =
    Number.isFinite(latest.disk_used_bytes) && Number.isFinite(latest.disk_total_bytes)
      ? `${formatBytes(latest.disk_used_bytes)} / ${formatBytes(latest.disk_total_bytes)} used`
      : "-- / -- used";

  // Load average
  el.load1.textContent = formatLoad(latest.load1);
  el.load5.textContent = formatLoad(latest.load5);
  el.load15.textContent = formatLoad(latest.load15);

  // Network rates
  const netRates = computeNetworkRates(oldestFirst);
  const latestNet = netRates.length > 0 ? netRates[netRates.length - 1] : null;
  el.netRxNow.textContent = formatRate(latestNet?.rx);
  el.netTxNow.textContent = formatRate(latestNet?.tx);

  // Update 3D Three.js world
  const maxPct = Math.max(
    latest.cpu_percent || 0,
    latest.mem_percent || 0,
    latest.disk_percent || 0
  );
  const status = isStale ? "warn" : maxPct >= 90 ? "crit" : maxPct >= 75 ? "warn" : "ok";
  setRailState(
    status === "ok" ? "" : `is-${status}`,
    isStale ? "STALE" : status === "crit" ? "CRITICAL" : status === "warn" ? "ELEVATED" : "NOMINAL"
  );

  world.updateTelemetry({
    cpuPercent: latest.cpu_percent || 0,
    memPercent: latest.mem_percent || 0,
    diskPercent: latest.disk_percent || 0,
    loads: [latest.load1 || 0, latest.load5 || 0, latest.load15 || 0],
    netRx: latestNet?.rx || 0,
    netTx: latestNet?.tx || 0,
    status,
  });

  // CPU History SVG chart
  const sampleDates = oldestFirst.map((r) => parseUtcTimestamp(r.ts));
  const defaultCpuSummary = cpuStats
    ? `Now ${formatPercent(latest.cpu_percent)} · Peak ${cpuStats.max.toFixed(1)}%`
    : "--";
  el.cpuSummary.textContent = defaultCpuSummary;

  renderChart(el.cpuChart, {
    maxValue: 100,
    series: [
      {
        values: cpuValues,
        lineClass: "chart-line-cpu",
        dotClass: "chart-dot-cpu",
        areaColorVar: "--accent",
      },
    ],
    onHover: (idx) => {
      el.cpuSummary.textContent =
        idx === null
          ? defaultCpuSummary
          : `${formatLocalTime(sampleDates[idx])} · ${formatPercent(cpuValues[idx])}`;
    },
  });
  setTimeAxis(el.cpuXStart, el.cpuXMid, el.cpuXEnd, sampleDates);

  // Memory History SVG chart
  const memValues = oldestFirst.map((r) => r.mem_percent);
  const memStats = minMax(memValues);
  const defaultMemSummary = memStats
    ? `Now ${formatPercent(latest.mem_percent)} · Peak ${memStats.max.toFixed(1)}%`
    : "--";
  el.memSummary.textContent = defaultMemSummary;

  renderChart(el.memChart, {
    maxValue: 100,
    series: [
      {
        values: memValues,
        lineClass: "chart-line-mem",
        dotClass: "chart-dot-mem",
        areaColorVar: "--series-mem",
      },
    ],
    onHover: (idx) => {
      el.memSummary.textContent =
        idx === null
          ? defaultMemSummary
          : `${formatLocalTime(sampleDates[idx])} · ${formatPercent(memValues[idx])}`;
    },
  });
  setTimeAxis(el.memXStart, el.memXMid, el.memXEnd, sampleDates);

  // Network I/O SVG chart
  const rxValues = netRates.map((r) => r.rx);
  const txValues = netRates.map((r) => r.tx);
  const rxStats = minMax(rxValues);
  const txStats = minMax(txValues);
  const peakRate = Math.max(rxStats?.max ?? 0, txStats?.max ?? 0);
  const netYMaxValue = computeNiceMax(peakRate, 1024);

  el.netYMax.textContent = formatRate(netYMaxValue);
  el.netYMid.textContent = formatRate(netYMaxValue / 2);
  el.netYMin.textContent = "0 B/s";

  const defaultNetSummary =
    netRates.length > 0
      ? `Peak RX ${formatRate(rxStats?.max)} · TX ${formatRate(txStats?.max)}`
      : "Waiting for 2nd sample";
  el.netSummary.textContent = defaultNetSummary;

  renderChart(el.netChart, {
    maxValue: netYMaxValue,
    series: [
      {
        values: rxValues,
        lineClass: "chart-line-rx",
        dotClass: "chart-dot-rx",
        areaColorVar: "--accent",
      },
      {
        values: txValues,
        lineClass: "chart-line-tx",
        dotClass: "chart-dot-tx",
      },
    ],
    onHover: (idx) => {
      if (idx === null) {
        el.netSummary.textContent = defaultNetSummary;
        return;
      }
      const pt = netRates[idx];
      el.netSummary.textContent = `${formatLocalTime(pt.date)} · RX ${formatRate(pt.rx)} · TX ${formatRate(pt.tx)}`;
    },
  });
  setTimeAxis(
    el.netXStart,
    el.netXMid,
    el.netXEnd,
    netRates.map((r) => r.date)
  );
}

function renderEmpty() {
  setStatus("is-warn", "No data", "0 samples");
  setBanner(
    true,
    "is-empty",
    "No host samples yet",
    "The API responded, but no metrics have been recorded yet."
  );
  setRailState("is-warn", "NO DATA");
  el.footerUpdated.textContent = "NO SAMPLES RECORDED";

  renderChart(el.cpuChart, { maxValue: 100, series: [] });
  renderChart(el.memChart, { maxValue: 100, series: [] });
  renderChart(el.netChart, { maxValue: 1024, series: [] });
}

async function refresh() {
  try {
    const rows = await recentSamples(SAMPLE_LIMIT);
    if (!Array.isArray(rows) || rows.length === 0) {
      renderEmpty();
    } else {
      renderDashboard(rows);
    }
  } catch (error) {
    setStatus("is-crit", "API unreachable", error.message);
    setBanner(
      true,
      "is-error",
      "API unreachable",
      `Could not fetch host metrics (${error.message}). Retrying every 2 seconds.`
    );
    setRailState("is-crit", "OFFLINE");
    world.updateTelemetry({ status: "crit" });
  }

  setTimeout(refresh, POLL_INTERVAL_MS);
}

refresh();