/** 节点派生值：卡片、表格、跑马灯共用一套算法，避免三处各算各的。 */
import { ratio, latencyTone } from "./format.js";

export function derived(node) {
  const m = node.metrics;
  const base = node.traffic_base === 1000 ? 1000 : 1024;
  const used = Number.isFinite(node.month_used)
    ? node.month_used
    : m && Number.isFinite(m.month_rx) && Number.isFinite(m.month_tx)
      ? m.month_rx + m.month_tx
      : null;
  return {
    base,
    cpu: m ? m.cpu : null,
    mem: m ? ratio(m.mem_used, m.mem_total) : null,
    disk: m ? ratio(m.disk_used, m.disk_total) : null,
    traffic: node.traffic_limit > 0 && used !== null ? ratio(used, node.traffic_limit) : null,
    used,
    rx: m ? m.net_rx : null,
    tx: m ? m.net_tx : null,
    totalRx: m ? m.total_rx : null,
    totalTx: m ? m.total_tx : null,
    uptime: m ? m.uptime : null,
    load: m ? m.load : null,
    tcp: m ? m.tcp : null,
    udp: m ? m.udp : null,
    procs: m ? m.procs : null,
  };
}

export function statusOf(node) {
  if (!node.online) return { label: "OFFLINE", tone: "bad" };
  if (!node.metrics) return { label: "NO DATA", tone: "off" };
  return { label: "ONLINE", tone: "ok" };
}

/** 卡片上那三条线路：站长填了名字就按名字取，留空按后台顺序取前三条。 */
export function pickProbes(pings, lines, max = 3) {
  const all = pings ?? [];
  const wanted = String(lines || "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!wanted.length) return all.slice(0, max);
  const byName = new Map(all.map((p) => [p.name, p]));
  return wanted.map((name) => byName.get(name)).filter(Boolean).slice(0, max);
}

export function probeCell(probe) {
  if (!probe) return { text: "—", tone: "none", title: "无数据" };
  const ms = probe.ms;
  const tone = latencyTone(ms);
  const loss = Number(probe.loss) || 0;
  const text = ms === null ? "TIMEOUT" : `${Math.round(ms)}ms${loss >= 5 ? ` ${Math.round(loss)}%` : ""}`;
  return { text, tone, title: `${probe.name} · ${ms === null ? "全部超时" : `${Math.round(ms)}ms`} · 丢包 ${probe.loss ?? 0}%` };
}

/**
 * 探测回包 → 一条条线路。卡片（最新值）和详情（整条曲线）共用这一份归一化：
 *   · `ping`   一串采样，`task_id` 是探测任务的 id，`latency` 是这一桶的中位往返（全超时为 null）
 *   · `probes` id → 管理员给探测任务起的名字（「电信」「联通」「移动」之类）
 *   · `loss`   整个窗口的丢包率，按 id 给
 * 超时点保留成 null，画图时断线，不连桥。
 */
export function normalizePing(data) {
  if (!data) return [];
  const names = data.probes || {};
  const loss = data.loss || {};
  const ids = [...new Set((data.ping || []).map((point) => point.task_id))].sort((a, b) => a - b);
  return ids
    .map((id) => {
      const points = (data.ping || [])
        .filter((point) => point.task_id === id)
        .sort((a, b) => a.ts - b.ts);
      const last = [...points].reverse().find((point) => Number.isFinite(point.latency));
      return {
        id,
        name: names[String(id)] || `探测 ${id}`,
        points,
        ms: last ? last.latency : null,
        loss: Number(loss[String(id)] ?? 0),
      };
    })
    .filter((probe) => probe.points.length > 0);
}

/** 一条线路窗口内的统计：MIN / AVG / MAX / P50 / P99，只算有读数的点。 */
export function probeStats(points) {
  const values = points.map((p) => p.latency).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!values.length) return null;
  const at = (p) => values[Math.min(values.length - 1, Math.floor(p * values.length))];
  const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
  return { min: values[0], max: values[values.length - 1], avg, p50: at(0.5), p99: at(0.99) };
}

/**
 * 排序键。缺数据一律返回 `null`（由调用方统一沉底），
 * 不要用 -1 / 1e9 这类魔法数——升序时 -1 会把「没有数据」的节点顶到最前。
 */
export function sortValue(node, key, pingMs = null) {
  const d = derived(node);
  switch (key) {
    case "name": return node.name.toLowerCase();
    case "group": return (node.group || "￣").toLowerCase();
    // 与 pill 的三色一致：ONLINE(绿) → NO DATA(灰) → OFFLINE(红)，
    // 只按 online 二分会让「在线但没数据」和「在线有数据」混排，看着像没排。
    case "status": return node.online ? (node.metrics ? 0 : 1) : 2;
    case "uptime": return Number.isFinite(d.uptime) ? d.uptime : null;
    case "load": return Array.isArray(d.load) && Number.isFinite(d.load[0]) ? d.load[0] : null;
    case "cpu": return Number.isFinite(d.cpu) ? d.cpu : null;
    case "mem": return Number.isFinite(d.mem) ? d.mem : null;
    case "disk": return Number.isFinite(d.disk) ? d.disk : null;
    case "traffic": return Number.isFinite(d.traffic) ? d.traffic : null;
    case "rx": return Number.isFinite(d.rx) ? d.rx : null;
    case "tx": return Number.isFinite(d.tx) ? d.tx : null;
    // 表格「Ping」列显示的是第一条线路的最近往返，排序必须用同一个数，否则看着像乱序。
    case "ping": return Number.isFinite(pingMs) ? pingMs : null;
    case "expires": return Number.isFinite(node.expires_in) ? node.expires_in : null;
    default: return node.sort ?? node.id;
  }
}
