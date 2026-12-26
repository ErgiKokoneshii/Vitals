const SVG_NS = "http://www.w3.org/2000/svg";
const NICE_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1024];

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
  return el;
}

export function computeNiceMax(peakValue, minFloor = 1024) {
  if (!Number.isFinite(peakValue) || peakValue <= 0) {
    return minFloor;
  }

  const target = peakValue * 1.15;
  if (target < 1024) {
    for (const step of [10, 25, 50, 100, 250, 500, 1024]) {
      if (target <= step) return step;
    }
  }

  const power = Math.floor(Math.log(target) / Math.log(1024));
  const unitBase = 1024 ** power;
  const scaled = target / unitBase;

  for (const step of NICE_STEPS) {
    if (scaled <= step) {
      return step * unitBase;
    }
  }
  return 1024 * unitBase;
}

function splitSegments(values, width, height, maxValue, padY) {
  const count = values.length;
  const xStep = count > 1 ? width / (count - 1) : 0;
  const usableHeight = height - padY * 2;
  const safeMax = maxValue > 0 ? maxValue : 1;

  const segments = [];
  let current = [];

  for (let i = 0; i < count; i += 1) {
    const raw = values[i];
    if (raw === null || raw === undefined || !Number.isFinite(raw)) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
      continue;
    }

    const ratio = Math.max(0, Math.min(1, raw / safeMax));
    const x = count === 1 ? width / 2 : i * xStep;
    const y = padY + (1 - ratio) * usableHeight;
    current.push({ x, y });
  }

  if (current.length > 0) {
    segments.push(current);
  }

  return segments;
}

function monotoneSegmentPath(points) {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) {
    const p = points[0];
    return `M ${(p.x - 2).toFixed(2)},${p.y.toFixed(2)} L ${(p.x + 2).toFixed(2)},${p.y.toFixed(2)}`;
  }
  if (n === 2) {
    return `M ${points[0].x.toFixed(2)},${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)},${points[1].y.toFixed(2)}`;
  }

  const slopes = [];
  for (let i = 0; i < n - 1; i += 1) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    slopes.push(dx !== 0 ? dy / dx : 0);
  }

  const tangents = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
    }
  }

  // Clamp tangents (Fritsch-Carlson) so curves never overshoot peaks or valleys
  for (let i = 0; i < n - 1; i += 1) {
    if (slopes[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }

    const alpha = tangents[i] / slopes[i];
    const beta = tangents[i + 1] / slopes[i];
    const magnitudeSq = alpha * alpha + beta * beta;

    if (magnitudeSq > 9) {
      const scale = 3 / Math.sqrt(magnitudeSq);
      tangents[i] = scale * alpha * slopes[i];
      tangents[i + 1] = scale * beta * slopes[i];
    }
  }

  let d = `M ${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = p1.x - p0.x;

    const cx1 = p0.x + h / 3;
    const cy1 = p0.y + (tangents[i] * h) / 3;
    const cx2 = p1.x - h / 3;
    const cy2 = p1.y - (tangents[i + 1] * h) / 3;

    d += ` C ${cx1.toFixed(2)},${cy1.toFixed(2)} ${cx2.toFixed(2)},${cy2.toFixed(2)} ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`;
  }

  return d;
}

export function renderChart(svg, { maxValue = 100, series = [] }) {
  const vb = svg.viewBox?.baseVal;
  const width = vb && vb.width > 0 ? vb.width : 600;
  const height = vb && vb.height > 0 ? vb.height : 180;
  const padY = 2;

  const nodes = [];

  for (const fraction of [0.25, 0.5, 0.75]) {
    const y = (height * fraction).toFixed(2);
    nodes.push(
      svgEl("line", {
        x1: 0,
        y1: y,
        x2: width,
        y2: y,
        class: "chart-gridline",
      })
    );
  }

  const areaPaths = [];
  const linePaths = [];

  for (const item of series) {
    const segments = splitSegments(item.values || [], width, height, maxValue, padY);
    if (segments.length === 0) continue;

    const lineChunks = [];
    const areaChunks = [];

    for (const seg of segments) {
      const curve = monotoneSegmentPath(seg);
      lineChunks.push(curve);

      if (item.areaClass && seg.length >= 2) {
        const first = seg[0];
        const last = seg[seg.length - 1];
        areaChunks.push(
          `${curve} L ${last.x.toFixed(2)},${height.toFixed(2)} L ${first.x.toFixed(2)},${height.toFixed(2)} Z`
        );
      }
    }

    if (areaChunks.length > 0) {
      areaPaths.push(
        svgEl("path", {
          d: areaChunks.join(" "),
          class: item.areaClass,
        })
      );
    }

    if (lineChunks.length > 0) {
      linePaths.push(
        svgEl("path", {
          d: lineChunks.join(" "),
          class: item.lineClass,
        })
      );
    }
  }

  svg.replaceChildren(...nodes, ...areaPaths, ...linePaths);
}