/** 详情：一扇 1999 年的「属性」对话框，五个选项卡。 */
import { api } from "../lib/api.js";
import { h } from "../lib/dom.js";
import { bytes, rate, pct, uptime, ago, axisClock } from "../lib/format.js";
import { derived, statusOf, normalizePing, probeStats } from "../lib/node.js";
import * as M from "../lib/money.js";
import { drawChart, niceAxis } from "./charts.js";

const TABS = [
  ["general", "General"],
  ["perf", "Performance"],
  ["lat", "Latency"],
  ["net", "Network"],
  ["billing", "Billing"],
];

/** 时间范围按站点保留天数生成，不写死（开发文档的口径）：整档位保留，末尾补上保留期本身。 */
const WINDOWS = [[1, "1H"], [6, "6H"], [24, "24H"], [168, "7D"], [720, "30D"], [2160, "90D"]];

function rangesFor(days) {
  const whole = Math.max(1, Math.round(Number(days) || 7)) * 24;
  const label = (hours) => (hours % 24 === 0 ? `${hours / 24}D` : `${hours}H`);
  // 比某个整档位多不到四分之一时去掉那一档，免得「90 天」「92 天」两个按钮并列。
  return [...WINDOWS.filter(([hours]) => hours * 1.25 <= whole), [whole, label(whole)]];
}

/** 探测线路的配色：与主题同一套（海军蓝 / 墨绿 / 砖红），最多四条线。 */
const PROBE_COLORS = ["#0b2a6b", "#0a6a4a", "#a02a1d", "#7a5a00"];

export function openDialog(node, ctx, onClose) {
  const layer = document.getElementById("layer");
  const previous = document.activeElement;
  const state = { tab: "general", hours: 1, points: [], ping: null, token: 0, charts: {}, lat: {}, ranges: rangesFor(ctx.historyDays), clockFor: axisClock(1) };

  const title = h("h2", { class: "title-text", id: "dlg-title" }, `${node.name} — Node Properties`);
  const body = h("div", { class: "dlg-body", role: "tabpanel", id: "dlg-panel", "aria-labelledby": "dlg-title" });
  const tabs = h("div", { class: "dlg-tabs", role: "tablist", "aria-label": "详情分类", tabindex: "-1" });

  const tabButtons = TABS.map(([key, label]) => {
    const btn = h("button", {
      class: "dlg-tab" + (key === state.tab ? " is-on" : ""),
      role: "tab",
      id: `dlg-tab-${key}`,
      type: "button",
      "aria-selected": String(key === state.tab),
      "aria-controls": "dlg-panel",
      tabindex: key === state.tab ? "0" : "-1",
      onclick: () => select(key),
    }, label);
    tabs.append(btn);
    return { key, btn };
  });

  const dlg = h("div", { class: "dlg", role: "dialog", "aria-modal": "true", "aria-labelledby": "dlg-title" },
    h("div", { class: "dlg-title" },
      h("span", { class: "titlebar-icon", "aria-hidden": "true" }, "◆"),
      title,
      h("span", { class: "dlg-btns" },
        h("button", { class: "dlg-btn", title: "折叠", "aria-label": "折叠", onclick: () => dlg.classList.toggle("is-min") }, "_"),
        h("button", { class: "dlg-btn", title: "放大", "aria-label": "放大", onclick: () => dlg.classList.toggle("is-max") }, "□"),
        h("button", { class: "dlg-btn", title: "关闭", "aria-label": "关闭", onclick: () => close() }, "✕"))),
    tabs,
    body,
    h("div", { class: "dlg-foot" },
      h("button", { class: "btn primary", onclick: () => close() }, "OK"),
      h("button", { class: "btn", onclick: () => close() }, "Cancel")));

  layer.replaceChildren(dlg);
  layer.hidden = false;
  document.documentElement.style.overflow = "hidden";

  function select(key) {
    state.tab = key;
    for (const t of tabButtons) {
      const on = t.key === key;
      t.btn.classList.toggle("is-on", on);
      t.btn.setAttribute("aria-selected", String(on));
      t.btn.tabIndex = on ? 0 : -1;
    }
    body.setAttribute("aria-labelledby", `dlg-tab-${key}`);
    render();
  }

  function close() {
    layer.hidden = true;
    layer.replaceChildren();
    document.documentElement.style.overflow = "";
    document.removeEventListener("keydown", onKey, true);
    ro.disconnect();
    window.removeEventListener("resize", relayout);
    if (previous && previous.focus) previous.focus();
    onClose?.();
  }

  function onKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const focusables = [...dlg.querySelectorAll("button, [href], input, [tabindex]:not([tabindex='-1'])")]
      .filter((el) => !el.disabled && el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  document.addEventListener("keydown", onKey, true);

  // tablist 的方向键：焦点在任一 tab 时用左右键切换，符合 ARIA tabs 的键盘约定。
  tabs.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const i = tabButtons.findIndex((t) => t.btn === document.activeElement);
    if (i < 0) return;
    event.preventDefault();
    const last = tabButtons.length - 1;
    const next = event.key === "Home" ? 0
      : event.key === "End" ? last
        : event.key === "ArrowRight" ? (i + 1) % tabButtons.length
          : (i - 1 + tabButtons.length) % tabButtons.length;
    select(tabButtons[next].key);
    tabButtons[next].btn.focus();
  });

  /* ── tab bodies ─────────────────────────────────────────────── */

  function render() {
    body.replaceChildren();
    if (state.tab === "general") body.append(generalTab());
    if (state.tab === "perf") body.append(perfTab());
    if (state.tab === "lat") body.append(latTab());
    if (state.tab === "net") body.append(netTab());
    if (state.tab === "billing") body.append(billingTab());
    requestAnimationFrame(drawCharts);
  }

  // 折叠/放大/窗口尺寸变化都会改变 canvas 的 CSS 宽度，位图不跟着重算就是拉伸模糊。
  const relayout = () => requestAnimationFrame(drawCharts);
  const ro = new ResizeObserver(relayout);
  ro.observe(dlg);
  for (const btn of dlg.querySelectorAll(".dlg-btn")) btn.addEventListener("click", relayout);
  window.addEventListener("resize", relayout);

  /** 1H / 6H / 24H / … 那排按钮，Performance 与 Latency 两个选项卡共用。 */
  function rangeBar() {
    return h("div", { class: "ranges" }, state.ranges.map(([hours, label]) =>
      h("button", {
        class: "range" + (state.hours === hours ? " is-on" : ""),
        type: "button",
        // 只靠 is-on 的底色表达档位，读屏完全听不出来；补 aria-pressed。
        "aria-pressed": String(state.hours === hours),
        onclick: () => { state.hours = hours; load(); },
      }, label)));
  }

  function section(titleText, ...kids) {
    return [h("div", { class: "section-title" }, titleText), ...kids];
  }

  function kv(pairs, mono = new Set()) {
    const dl = h("dl", { class: "kv" });
    for (const [k, v] of pairs) {
      dl.append(h("dt", {}, k), h("dd", { class: mono.has(k) ? "mono" : "", title: String(v ?? "") }, String(v ?? "—")));
    }
    return dl;
  }

  function generalTab() {
    const d = derived(node);
    const st = statusOf(node);
    const m = node.metrics ?? {};
    const notes = String(node.public_remark || "").split(/[,，]/).map((s) => s.trim()).filter(Boolean);

    const left = kv([
      ["Name", node.name],
      ["Group", node.group || "未分组"],
      ["Country", node.country || "—"],
      ["Status", st.label + (node.online ? "" : ` · ${ago(node.last_seen_ago)}`)],
      ["Uptime", uptime(d.uptime)],
      ["Last seen", Number.isFinite(node.last_seen_ago) ? (node.last_seen_ago === 0 ? "刚刚" : `${ago(node.last_seen_ago)} 前`) : "—"],
    ]);
    const right = kv([
      ["CPU", node.cpu_name || "—"],
      ["Cores", String(node.cpu_cores ?? "—")],
      ["Arch", node.arch || "—"],
      ["Virt", node.virt || "—"],
      ["Memory", node.mem_total ? bytes(node.mem_total) : "—"],
      ["Swap", node.swap_total ? bytes(node.swap_total) : "0"],
      ["Disk", node.disk_total ? bytes(node.disk_total) : "—"],
    ]);

    const os = kv([
      ["OS", node.os || "—"],
      ["Kernel", node.kernel || "—"],
      ["Agent", node.agent_version || "—"],
      ["Load", Array.isArray(d.load) ? d.load.map((v) => v.toFixed(2)).join(" · ") : "—"],
      ["Procs", Number.isFinite(d.procs) ? String(d.procs) : "—"],
      ["TCP / UDP", `${m.tcp ?? "—"} / ${m.udp ?? "—"}`],
    ]);

    return h("div", {},
      ...section("SYSTEM", h("div", { class: "cols-2" }, left, right)),
      ...section("SOFTWARE", os),
      ...(notes.length
        ? section("NOTES", h("div", { class: "notes" }, notes.map((n) => h("div", { class: "note" }, n))))
        : []));
  }

  function perfTab() {
    const d = derived(node);
    const chart = (key, label, color, yMax, yFormat) => {
      const canvas = h("canvas", { role: "img", "aria-label": label });
      const value = h("span", { class: "v" }, "—");
      const box = h("div", { class: "chart-box" },
        h("div", { class: "chart-head" }, h("span", { class: "k" }, label), value), canvas);
      state.charts[key] = { canvas, value, color, yMax, yFormat };
      return box;
    };

    const ranges = rangeBar();

    const stats = kv([
      ["CPU now", pct(d.cpu)],
      ["Memory", `${pct(d.mem)} · ${bytes(node.metrics?.mem_used)} / ${bytes(node.mem_total)}`],
      ["Load 1 / 5 / 15", Array.isArray(d.load) ? d.load.map((v) => v.toFixed(2)).join(" · ") : "—"],
      ["Processes", Number.isFinite(d.procs) ? String(d.procs) : "—"],
    ]);

    return h("div", {},
      h("div", { class: "section-title" }, "RESOURCE HISTORY", ranges),
      h("div", { class: "chart-grid" },
        chart("cpu", "CPU", "#0b2a6b", 100, (v) => `${Math.round(v)}%`),
        chart("mem", "MEMORY", "#0a6a4a", 100, (v) => `${Math.round(v)}%`)),
      ...section("AT A GLANCE", stats),
      h("div", { class: "hint-line" }, "数据来自 hub 的历史桶；窗口长度受站点保留天数限制。"));
  }

  /**
   * 三网延迟：每条探测线路一条曲线 + 一张统计表（MIN / AVG / MAX / P50 / P99 / 丢包）。
   * 超时的采样点是 null，画图时断线——不连桥，免得把一段全红看成"很稳"。
   */
  function latTab() {
    const canvas = h("canvas", { role: "img", "aria-label": "延迟曲线" });
    state.charts.lat = { canvas };
    state.lat.legend = h("div", { class: "lat-legend" });
    state.lat.table = h("div", { class: "lat-table" });

    return h("div", {},
      h("div", { class: "section-title" }, "LATENCY HISTORY", rangeBar()),
      h("div", { class: "chart-box" },
        h("div", { class: "chart-head" },
          h("span", { class: "k" }, "ROUND-TRIP / PROBE"),
          state.lat.legend),
        canvas),
      state.lat.table,
      h("div", { class: "hint-line" }, "曲线来自 hub 的探测历史；超时按断点绘制。窗口长度受站点保留天数限制。"));
  }

  function netTab() {
    const d = derived(node);
    const m = node.metrics ?? {};
    const canvas = h("canvas", { role: "img", "aria-label": "网络吞吐" });
    state.charts.net = { canvas, color: "#0b2a6b" };

    const big = (label, value, sub) => h("div", { class: "big-stat" },
      h("span", { class: "k" }, label), h("span", { class: "v mono" }, value), h("span", { class: "s" }, sub));

    const month = kv([
      ["Traffic this month", `${bytes(d.used, d.base)}${node.traffic_limit ? ` / ${bytes(node.traffic_limit, d.base)}` : ""}`],
      ["Month RX / TX", `${bytes(m.month_rx, d.base)} / ${bytes(m.month_tx, d.base)}`],
      ["Total RX / TX", `${bytes(m.total_rx, d.base)} / ${bytes(m.total_tx, d.base)}`],
      ["Metering", d.base === 1000 ? "1 GB = 1000 MB（商家口径）" : "1 GB = 1024 MB"],
    ]);
    const conn = kv([
      ["TCP", Number.isFinite(d.tcp) ? String(d.tcp) : "—"],
      ["UDP", Number.isFinite(d.udp) ? String(d.udp) : "—"],
      ["Interfaces", String(node.metrics?.iface ?? "—")],
      ["Agent", node.agent_version || "—"],
    ]);

    return h("div", {},
      h("div", { class: "stat-row" },
        big("↓ DOWN", rate(d.rx), "current"),
        big("↑ UP", rate(d.tx), "current"),
        big("MONTH", bytes(d.used, d.base), node.traffic_limit ? `${pct(d.traffic)} 已用` : "无额度")),
      h("div", { class: "chart-box", style: { marginTop: "10px" } },
        h("div", { class: "chart-head" },
          h("span", { class: "k" }, "THROUGHPUT"),
          h("span", { class: "lat-legend", "aria-hidden": "true" },
            h("span", { class: "lat-legend-item" }, h("i", { class: "swatch", style: { background: "#0b2a6b" } }), "RX"),
            h("span", { class: "lat-legend-item" }, h("i", { class: "swatch", style: { background: "#a02a1d" } }), "TX"))),
        canvas),
      h("div", { class: "cols-2", style: { marginTop: "12px" } }, month, conn));
  }

  function billingTab() {
    const rates = ctx.rates ?? M.parseRates(ctx.config.costRates);
    const cur = ctx.config.costCurrency || "CNY";
    const monthly = M.monthlyCost(node, rates);
    const residual = M.residualValue(node, rates);
    const left = node.expires_in;
    const stamp = Number.isFinite(left)
      ? (left < 0 ? "EXPIRED" : left === 0 ? "TODAY" : `${left}D LEFT`)
      : "NO DATE";

    return h("div", {},
      ...section("COST", h("div", { class: "stat-row" },
        h("div", { class: "big-stat" }, h("span", { class: "k" }, "MONTHLY"), h("span", { class: "v mono" }, M.money(monthly, cur, rates)), h("span", { class: "s" }, monthly === null ? "一次性付款" : "折算每月")),
        h("div", { class: "big-stat" }, h("span", { class: "k" }, "RESIDUAL"), h("span", { class: "v mono" }, M.money(residual, cur, rates)), h("span", { class: "s" }, "未用掉的预付")))),
      h("div", { class: "expires-row" }, h("span", { class: `stamp-big ${Number.isFinite(left) && left > 7 ? "is-ok" : ""}` }, stamp),
        h("span", { class: "muted" }, node.expires_at ? `到期日 ${node.expires_at.slice(0, 10)}` : "后台未填到期时间")),
      ...section("PLAN", kv([
        ["Price", node.price ? `${M.SYMBOL[node.currency] ?? ""}${node.price} ${node.currency}` : "未填"],
        ["Billing cycle", node.billing_cycle || "—"],
        ["Cycle days", String(M.cycleDays(node.billing_cycle) || "—")],
        ["Settlement", cur],
      ])),
      h("div", { class: "hint-line" },
        `汇率：${ctx.fx || "内置参考汇率"}。开启「每天自动获取汇率」后，访客浏览器每天取一次公开汇率接口；`
        + "取不到（离线、被 CSP 挡、接口改版）就静默回落内置快照。后台「汇率表」按币种覆盖。"));
  }

  /* ── charts ─────────────────────────────────────────────────── */

  function drawCharts() {
    const points = state.points;
    const xFormat = state.clockFor;

    if (state.tab === "perf") {
      drawInto("cpu", points.map((p) => ({ ts: p.ts, v: p.cpu })), state.charts.cpu.yMax, state.charts.cpu.yFormat, xFormat);
      const lastCpu = [...points].reverse().find((p) => Number.isFinite(p.cpu));
      if (lastCpu) state.charts.cpu.value.textContent = pct(lastCpu.cpu);
      drawInto("mem", points.map((p) => ({ ts: p.ts, v: p.mem_used && node.mem_total ? (p.mem_used / node.mem_total) * 100 : null })), 100, (v) => `${Math.round(v)}%`, xFormat);
      const lastMem = [...points].reverse().find((p) => Number.isFinite(p.mem_used));
      if (lastMem && node.mem_total) state.charts.mem.value.textContent = pct((lastMem.mem_used / node.mem_total) * 100);
      state.charts.cpu.canvas.setAttribute("aria-label", lastCpu ? `CPU 使用率历史曲线，最新 ${pct(lastCpu.cpu)}` : "CPU 使用率历史曲线，暂无数据");
      state.charts.mem.canvas.setAttribute("aria-label", lastMem && node.mem_total ? `内存使用率历史曲线，最新 ${pct((lastMem.mem_used / node.mem_total) * 100)}` : "内存使用率历史曲线，暂无数据");
    }
    if (state.tab === "lat") {
      renderLatency(xFormat);
      return;
    }
    if (state.tab === "net") {
      const c = state.charts.net;
      if (!c) return;
      const max = niceAxis(Math.max(...points.map((p) => Math.max(p.net_rx || 0, p.net_tx || 0)), 1) * 1.1);
      drawChart(c.canvas, [
        { points: points.map((p) => ({ ts: p.ts, v: p.net_rx })), color: "#0b2a6b", fill: "rgba(11,42,107,0.10)" },
        { points: points.map((p) => ({ ts: p.ts, v: p.net_tx })), color: "#a02a1d" },
      ], { yMax: max, yFormat: (v) => bytes(v, derived(node).base), xFormat });
      const lastNet = [...points].reverse().find((p) => Number.isFinite(p.net_rx) || Number.isFinite(p.net_tx));
      c.canvas.setAttribute("aria-label", lastNet
        ? `网络吞吐曲线，最新下行 ${rate(lastNet.net_rx)}，上行 ${rate(lastNet.net_tx)}`
        : "网络吞吐曲线，暂无数据");
    }
  }

  /** 延迟选项卡：曲线 + 图例 + 每条线路的统计表。 */
  function renderLatency(xFormat) {
    const canvas = state.charts.lat?.canvas;
    if (!canvas) return;
    const probes = normalizePing(state.ping);

    if (state.lat.legend) {
      state.lat.legend.replaceChildren(...probes.slice(0, 4).map((probe, i) =>
        h("span", { class: "lat-legend-item" },
          h("i", { class: "swatch", style: { background: PROBE_COLORS[i % PROBE_COLORS.length] } }),
          `${probe.name} ${probe.ms === null ? "—" : `${Math.round(probe.ms)}ms`}`)));
    }

    const series = probes.slice(0, 4).map((probe, i) => ({
      points: probe.points.map((point) => ({ ts: point.ts, v: point.latency })),
      color: PROBE_COLORS[i % PROBE_COLORS.length],
    }));
    const values = series.flatMap((s) => s.points.map((p) => p.v)).filter((v) => Number.isFinite(v));
    const max = niceAxis((values.length ? Math.max(...values) : 100) * 1.15);
    drawChart(canvas, series, { yMax: max, yFormat: (v) => `${Math.round(v)}ms`, xFormat });
    canvas.setAttribute("aria-label", probes.length
      ? `延迟曲线，${probes.map((probe) => `${probe.name} ${probe.ms === null ? "超时" : `${Math.round(probe.ms)}ms`}`).join("、")}`
      : "延迟曲线，暂无探测数据");

    if (state.lat.table) state.lat.table.replaceChildren(latencyTable(probes));
  }

  function latencyTable(probes) {
    const head = h("tr", {}, ...["Probe", "Now", "Min", "Avg", "P50", "P99", "Loss"].map((label, i) =>
      h("th", { class: i === 0 ? "" : "num" }, label)));
    const rows = h("tbody");
    for (const [i, probe] of probes.entries()) {
      const st = probeStats(probe.points);
      const ms = (v) => (v === null || v === undefined ? "—" : `${Math.round(v)}ms`);
      const loss = Math.round(probe.loss);
      rows.append(h("tr", {},
        h("td", {},
          h("i", { class: "swatch", style: { background: PROBE_COLORS[i % PROBE_COLORS.length] } }),
          probe.name),
        h("td", { class: "num" }, ms(probe.ms)),
        h("td", { class: "num" }, ms(st?.min)),
        h("td", { class: "num" }, ms(st?.avg)),
        h("td", { class: "num" }, ms(st?.p50)),
        h("td", { class: "num" }, ms(st?.p99)),
        h("td", { class: "num" + (loss >= 5 ? " is-bad" : "") }, `${loss}%`)));
    }
    if (!probes.length) {
      rows.append(h("tr", {}, h("td", { colspan: "7", class: "lat-empty" },
        "NO PING TASKS —— 站点没有配置探测任务，或 hub 没有下发这段历史。")));
    }
    return h("table", {}, h("thead", {}, head), rows);
  }

  function drawInto(key, points, yMax, yFormat, xFormat) {
    const c = state.charts[key];
    if (!c) return;
    drawChart(c.canvas, [{ points, color: c.color, fill: c.color + "1a" }], { yMax, yFormat, xFormat });
  }

  async function load() {
    const token = ++state.token;
    body.querySelectorAll(".range").forEach((el, i) => {
      const on = state.ranges[i][0] === state.hours;
      el.classList.toggle("is-on", on);
      el.setAttribute("aria-pressed", String(on));
    });
    state.clockFor = axisClock(state.hours);
    const points = state.hours <= 1 ? 60 : state.hours <= 6 ? 120 : 180;
    // 资源曲线与延迟曲线各发一支：老 hub / 没配探测任务时延迟那支空着，不影响资源图。
    const [metrics, ping] = await Promise.allSettled([
      api.metrics(node.id, state.hours, points),
      api.ping(node.id, state.hours, Math.min(240, points)),
    ]);
    if (token !== state.token) return;
    if (metrics.status === "fulfilled") state.points = metrics.value ?? [];
    if (ping.status === "fulfilled") state.ping = ping.value;
    drawCharts();
  }

  render();
  load();
  requestAnimationFrame(() => dlg.querySelector(".dlg-tab")?.focus());

  return { close };
}
