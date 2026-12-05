/** 表格视图：1999 年的列表控件。节点多的时候比卡片好使。 */
import { h } from "../lib/dom.js";
import { derived, pickProbes, statusOf } from "../lib/node.js";
import { bytes, rate, latencyTone, tone } from "../lib/format.js";

export const COLUMNS = [
  { key: "name", label: "Node", cls: "name-col" },
  { key: "group", label: "Group" },
  { key: "status", label: "Status" },
  { key: "uptime", label: "Uptime" },
  { key: "load", label: "Load 1m", num: true },
  { key: "cpu", label: "CPU", num: true },
  { key: "mem", label: "Mem", num: true },
  { key: "disk", label: "Disk", num: true },
  { key: "traffic", label: "Traffic", num: true },
  { key: "rx", label: "↓ RX", num: true },
  { key: "tx", label: "↑ TX", num: true },
  { key: "ping", label: "Ping", num: true },
  { key: "expires", label: "Expires", num: true },
];

export function createTable(nodes, ctx, sort, onSort) {
  const headRow = h("tr");
  // 关掉节点 Ping 后，这一列整列一起收（留一列「—」比不显示更让人以为坏了）。
  const columns = ctx.config.showNodePing === false ? COLUMNS.filter((c) => c.key !== "ping") : COLUMNS;
  for (const col of columns) {
    const active = sort.key === col.key;
    const arrow = active ? (sort.dir > 0 ? "▲" : "▼") : "";
    const btn = h("button", {
      class: "th-btn",
      type: "button",
      "data-sort": col.key,
      "aria-label": `按 ${col.label} 排序`,
      onclick: () => onSort(col.key),
    }, col.label, arrow ? h("span", { class: "arrow" }, arrow) : null);
    headRow.append(h("th", {
      class: col.num ? "num" : "",
      scope: "col",
      "aria-sort": active ? (sort.dir > 0 ? "ascending" : "descending") : "none",
    }, btn));
  }

  const tbody = h("tbody");
  const rows = new Map();
  for (const node of nodes) {
    const row = buildRow(node, ctx, columns);
    rows.set(node.id, row);
    tbody.append(row.el);
  }

  // 列宽与列一一对应；隐藏 Ping 时把它的 72px 也给出去，避免表头与表体各算一套。
  const WIDTHS = { name: 260, group: 104, status: 92, uptime: 82, load: 66, cpu: 62, mem: 62, disk: 64, traffic: 76, rx: 94, tx: 94, ping: 72, expires: 68 };
  const widths = columns.map((c) => String(WIDTHS[c.key] ?? 68));
  const cols = h("colgroup", {}, widths.map((w) => h("col", w ? { style: { width: `${w}px` } } : {})));
  headRow.append(h("th", { class: "spacer", scope: "col" }, ""));
  const table = h("table", { class: "nodes" }, cols, h("thead", {}, headRow), tbody);
  const el = h("div", { class: "table-scroll" }, table);
  return { el, rows };
}

function buildRow(node, ctx, columns = COLUMNS) {
  const d = derived(node);
  const cells = {};

  const lamp = h("i", { class: "lamp" });
  const name = h("span", { class: "name" }, node.name);
  cells.name = h("td", {}, h("div", { class: "name-cell" }, lamp, name,
    h("span", { class: "flag", style: { fontSize: "9px", color: "var(--ink-faint)", fontFamily: "var(--mono)" } }, node.country || "--")));

  cells.group = h("td", {}, node.group || "未分组");
  cells.status = h("td", {});
  cells.uptime = h("td", { class: "uptime" }, "");
  cells.load = h("td", { class: "num" }, "");
  cells.cpu = h("td", { class: "num" }, "");
  cells.mem = h("td", { class: "num" }, "");
  cells.disk = h("td", { class: "num" }, "");
  cells.traffic = h("td", { class: "num" }, "");
  cells.rx = h("td", { class: "num" }, "");
  cells.tx = h("td", { class: "num" }, "");
  cells.ping = h("td", { class: "num" }, "");
  cells.expires = h("td", { class: "num" }, "");

  const el = h("tr", {
    dataset: { id: String(node.id) },
    tabindex: "-1",
  }, ...columns.map((c) => cells[c.key]).filter(Boolean));

  const row = { el, cells, lamp, name };
  updateRow(row, node, ctx);
  return row;
}

export function updateRow(row, node, ctx) {
  const d = derived(node);
  const st = statusOf(node);
  row.el.classList.toggle("is-off", !node.online);
  row.lamp.className = `lamp tone-${st.tone === "ok" ? "ok" : st.tone === "bad" ? "bad" : "off"}`;
  row.name.textContent = node.name;
  row.name.title = node.name;

  row.cells.group.textContent = node.group || "未分组";
  row.cells.uptime.textContent = Number.isFinite(d.uptime) && d.uptime > 0
    ? `${Math.floor(d.uptime / 86400)}d ${Math.floor((d.uptime % 86400) / 3600)}h`
    : "—";
  row.cells.uptime.style.color = "var(--ink-dim)";
  row.cells.load.textContent = Array.isArray(d.load) ? d.load[0].toFixed(2) : "—";
  row.cells.status.replaceChildren(h("span", { class: `pill tone-${st.tone}` }, st.label));

  const num = (cell, value, suffix = "%", code = null) => {
    if (!Number.isFinite(value)) {
      cell.textContent = "—";
      cell.style.color = "var(--ink-faint)";
      return;
    }
    cell.textContent = `${Math.round(value)}${suffix}`;
    const t = tone(value);
    cell.style.color = t === "bad" ? "var(--bad)" : t === "warn" ? "var(--warn)" : "";
  };
  num(row.cells.cpu, d.cpu);
  num(row.cells.mem, d.mem);
  num(row.cells.disk, d.disk);
  num(row.cells.traffic, d.traffic);

  row.cells.rx.textContent = rate(d.rx);
  row.cells.tx.textContent = rate(d.tx);
  row.cells.rx.title = bytes(d.totalRx, d.base);
  row.cells.tx.title = bytes(d.totalTx, d.base);

  const probes = pickProbes(ctx.pings?.get(node.id), ctx.config.cardPingLines, 1);
  const probe = probes[0];
  if (row.cells.ping) {
    row.cells.ping.textContent = probe ? (probe.ms === null ? "TIMEOUT" : `${Math.round(probe.ms)}ms`) : "—";
    row.cells.ping.title = probe ? `${probe.name} · 丢包 ${probe.loss ?? 0}%` : "无数据";
    row.cells.ping.style.color = latencyTone(probes[0]?.ms) === "bad" ? "var(--bad)" : "";
  }

  const left = node.expires_in;
  if (Number.isFinite(left)) {
    row.cells.expires.textContent = left < 0 ? "EXPIRED" : `${left}d`;
    row.cells.expires.style.color = left <= 7 ? "var(--bad)" : "";
    row.cells.expires.title = node.expires_at || "";
  } else {
    row.cells.expires.textContent = "—";
    row.cells.expires.style.color = "var(--ink-faint)";
  }
}
