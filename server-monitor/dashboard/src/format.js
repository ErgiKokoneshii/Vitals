const BYTE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB"];

export function parseUtcTimestamp(ts) {
  if (!ts || typeof ts !== "string") return null;

  let iso = ts.trim().replace(" ", "T");
  const hasZone = /[Zz]|[+-]\d{2}:?\d{2}$/.test(iso);
  if (!hasZone) {
    iso += "Z";
  }

  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatLocalTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return "--:--:--";
  }
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return "--";
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }

  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const decimals = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${BYTE_UNITS[unitIndex]}`;
}

export function formatRate(bytesPerSecond) {
  if (
    bytesPerSecond === null ||
    bytesPerSecond === undefined ||
    !Number.isFinite(bytesPerSecond) ||
    bytesPerSecond < 0
  ) {
    return "--";
  }
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function formatAge(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "--";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}m ${secs}s`;
}

export function usageLevel(percent) {
  if (!Number.isFinite(percent)) return "";
  if (percent >= 90) return "is-crit";
  if (percent >= 75) return "is-warn";
  return "";
}

export function computeNetworkRates(oldestFirstSamples) {
  const rates = [];

  for (let i = 1; i < oldestFirstSamples.length; i += 1) {
    const prev = oldestFirstSamples[i - 1];
    const curr = oldestFirstSamples[i];

    const prevDate = parseUtcTimestamp(prev.ts);
    const currDate = parseUtcTimestamp(curr.ts);
    if (!prevDate || !currDate) continue;

    const dtSeconds = (currDate.getTime() - prevDate.getTime()) / 1000;
    if (dtSeconds <= 0) {
      rates.push({ date: currDate, rx: null, tx: null });
      continue;
    }

    const rxDelta = curr.net_rx_bytes - prev.net_rx_bytes;
    const txDelta = curr.net_tx_bytes - prev.net_tx_bytes;

    rates.push({
      date: currDate,
      rx: rxDelta >= 0 ? rxDelta / dtSeconds : null,
      tx: txDelta >= 0 ? txDelta / dtSeconds : null,
    });
  }

  return rates;
}