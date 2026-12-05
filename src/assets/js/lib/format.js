/** 数字、字节、时间的显示口径。纯函数，没有 DOM。 */

const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

/** 字节：base=1024 是内存/磁盘的老口径，base=1000 是商家计流量（hub 1.6 的 traffic_base）。 */
export function bytes(n, base = 1024) {
  if (!Number.isFinite(n) || n < 0) return "—";
  let v = n;
  let i = 0;
  while (v >= base && i < UNITS.length - 1) {
    v /= base;
    i += 1;
  }
  const digits = v >= 100 || i === 0 ? 0 : v >= 10 ? 1 : 2;
  return `${v.toFixed(digits)} ${UNITS[i]}`;
}

export function rate(n, base = 1024) {
  if (!Number.isFinite(n)) return "—";
  return `${bytes(n, base)}/s`;
}

export function pct(n) {
  if (!Number.isFinite(n)) return "—";
  return `${Math.round(n)}%`;
}

/** 运行时间：12d 4h / 4h 03m / 12m。 */
export function uptime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m`;
}

/** 离线多久：用 hub 给的 last_seen_ago，不拿访客时钟去减。 */
export function ago(sec) {
  if (!Number.isFinite(sec)) return "—";
  if (sec < 60) return `${Math.max(0, Math.round(sec))}s`;
  if (sec < 3600) return `${Math.round(sec / 60)}m`;
  if (sec < 86400) return `${Math.round(sec / 3600)}h`;
  return `${Math.round(sec / 86400)}d`;
}

export function clock(ts) {
  const d = new Date(ts);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((v) => String(v).padStart(2, "0")).join(":");
}

/**
 * hub 的历史序列里 `ts` 是 **Unix 秒**（`db.rs` 直接吐 SQL 的整数秒），
 * 而 `new Date()` 要毫秒——传秒进去会被当成 1970 年，五个刻度全落同一天，
 * 就是「1H 到 30D 底部都写 03:01」的那条 bug。这里统一乘 1000。
 */
const toDate = (ts) => new Date(Number(ts) * 1000);

export function hhmm(ts) {
  const d = toDate(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** 7 天档：只写日号会跨月看不出先后，带上「月/日 时:分」。 */
export function monthDayTime(ts) {
  const d = toDate(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function monthDay(ts) {
  const d = toDate(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/**
 * 时间轴刻度格式按窗口宽度分档：
 *   ≤ 1 天   → HH:MM（一天内，钟点足够定位）
 *   ≤ 7 天   → 月/日 HH:MM（跨天才分得清先后）
 *   更久     → 月/日
 * 24H 档首末同为同一钟点是事实正确：窗口两端本来就在一天的两头。
 */
export function axisClock(hours) {
  if (hours <= 24) return hhmm;
  if (hours <= 168) return monthDayTime;
  return monthDay;
}

/** 阈值分档：进度条、延迟、温度共用一套。 */
export function tone(value, warn = 75, bad = 90) {
  if (!Number.isFinite(value)) return "none";
  if (value >= bad) return "bad";
  if (value >= warn) return "warn";
  return "ok";
}

export function latencyTone(ms) {
  if (!Number.isFinite(ms)) return "none";
  if (ms >= 200) return "bad";
  if (ms >= 100) return "warn";
  return "ok";
}

export function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

export function ratio(used, total) {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return null;
  return clamp((used / total) * 100, 0, 100);
}
