/** 入口：状态、轮询、视图切换、菜单、跑马灯、快捷键。 */
import { api } from "./lib/api.js";
import { h, clear, store, debounce } from "./lib/dom.js";
import * as F from "./lib/format.js";
import * as M from "./lib/money.js";
import { derived, sortValue, normalizePing, pickProbes } from "./lib/node.js";
import { readFx, fetchFx, saveFx, isFresh, mergeRates, fxLabel } from "./lib/fx.js";
import { createCard, updateCard } from "./view/grid.js";
import { createTable, updateRow } from "./view/table.js";
import { openDialog } from "./view/dialog.js";

const SHORT = "1999";
/** 版本号只在 About 里露一次；构建时由 scripts/build.mjs 从 theme.json 注入。 */
const VERSION = "__THEME_VERSION__";
/** 汇率接口失败后的冷却时长：失败一次就等半小时再试，别跟着 3 秒的轮询重发。 */
const FX_RETRY_MS = 30 * 60 * 1000;
const DEFAULTS = {
  accentColor: "navy",
  defaultViewMode: "grid",
  showNodePing: true,
  cardPingLines: "",
  cardPingLayout: "columns",
  showCostMonthCard: true,
  showCostCard: true,
  costCurrency: "CNY",
  costRates: "",
  ratesAuto: true,
  ratesUrl: "",
  dataUpdateInterval: 3,
  showTicker: true,
  crtEffect: false,
};

const S = {
  nodes: [],
  me: null,
  config: { ...DEFAULTS },
  view: store.get("1999:view") || "grid",
  group: null,
  query: "",
  sort: { key: "sort", dir: 1 },
  crt: store.get("1999:crt") === "1",
  selected: null,
  lastUpdate: 0,
  error: null,
  cards: new Map(),
  rows: new Map(),
  pings: new Map(),
  pingAt: new Map(),
  pingQueue: [],
  pingBusy: 0,
  sig: "",
  groupsSig: "",
  dialog: null,
  hashChecked: false,
  /** 每日汇率：缓存里那一份 + 是否正在取 + 上次失败原因（失败静默回落内置值）。 */
  fx: readFx(),
  fxLoading: false,
  fxError: null,
  fxRetryAt: 0,
  menu: { close: null },
};

const el = {
  site: document.getElementById("site-name"),
  stat: document.getElementById("titlebar-stat"),
  menubar: document.getElementById("menubar"),
  search: document.getElementById("search"),
  crt: document.getElementById("crt-toggle"),
  syncText: document.getElementById("sync-text"),
  syncLamp: document.getElementById("sync-lamp"),
  ticker: document.getElementById("ticker"),
  tickerText: document.getElementById("ticker-text"),
  tickerLamp: document.getElementById("ticker-lamp"),
  overview: document.getElementById("overview"),
  groups: document.getElementById("groups"),
  content: document.getElementById("content"),
  stUpdate: document.getElementById("st-update"),
  stCount: document.getElementById("st-count"),
  stCost: document.getElementById("st-cost"),
  layer: document.getElementById("layer"),
};

const OVERVIEW = [
  ["nodes", "NODES"],
  ["online", "ONLINE"],
  ["cpu", "AVG CPU"],
  ["ram", "AVG RAM"],
  ["down", "↓ DOWN"],
  ["up", "↑ UP"],
];

const overviewRefs = new Map();

/* ───────────────────────────────────────────────────────────── boot */

async function boot() {
  document.documentElement.dataset.accent = "navy";
  buildOverview();
  bindChrome();
  bindKeyboard();
  renderMenus();

  const [me, config] = await Promise.all([api.me(), api.config(SHORT)]);
  S.me = me;
  S.config = { ...DEFAULTS, ...(config || {}) };
  if (me?.site_name) el.site.textContent = me.site_name;
  if (me?.site_name) document.title = `${me.site_name} — Monitor 1999`;
  document.documentElement.dataset.accent = S.config.accentColor || "navy";
  applyInitialView();
  applyInitialCrt();
  syncViewButtons();
  el.crt.setAttribute("aria-pressed", String(S.crt));
  el.ticker.hidden = S.config.showTicker === false;
  bindCounters();
  tick();
}

/** 访客在工具条上按过就以访客为准（1999:view / 1999:crt），否则用站长设置。 */
function applyInitialView() {
  const saved = store.get("1999:view");
  // 只认这两个值：localStorage 里可能是旧版本写的、手改的、或别的主题留下的脏值，
  // 直接拿来当 S.view 会让两个 seg 按钮都不高亮、视图和按钮对不上。
  if (saved === "grid" || saved === "table") S.view = saved;
  else S.view = S.config.defaultViewMode === "table" ? "table" : "grid";
}

/** crtEffect 是初始值：访客点过 CRT 按钮后，localStorage 里的选择优先。 */
function applyInitialCrt() {
  const saved = store.get("1999:crt");
  if (saved !== null) S.crt = saved === "1";
  else S.crt = S.config.crtEffect === true;
  document.body.classList.toggle("crt", S.crt);
}

function syncViewButtons() {
  for (const btn of document.querySelectorAll(".seg-btn")) {
    const on = btn.dataset.view === S.view;
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-pressed", String(on));
  }
}

function bindCounters() {
  const visits = Number(store.get("1999:visits") || 0) + 1;
  store.set("1999:visits", String(visits));
  const digits = String(1999 + visits).padStart(6, "0");
  const odo = document.querySelector(".odo");
  if (odo) odo.replaceChildren(...[...digits].map((d) => h("i", {}, d)));
}

/* ───────────────────────────────────────────────────────────── data */

let timer = 0;
let controller = null;

async function tick() {
  if (document.hidden) return schedule();
  controller?.abort();
  controller = new AbortController();
  try {
    const nodes = await api.nodes(controller.signal);
    S.nodes = nodes;
    S.lastUpdate = Date.now();
    S.error = null;
  } catch (error) {
    if (error.name !== "AbortError") S.error = error.message || "link down";
  }
  update();
  schedule();
}

function schedule() {
  clearTimeout(timer);
  const interval = Math.min(60, Math.max(1, Number(S.config.dataUpdateInterval) || 3));
  timer = setTimeout(tick, interval * 1000);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) tick();
});

// 在地址栏里改 hash（含粘贴深链）不会重载页面：重新尝试按 #/node/<id> 打开。
window.addEventListener("hashchange", () => {
  S.hashChecked = false;
  restoreHash();
});

function update() {
  // 首轮数据（成功或失败）到了以后才撤掉加载骨架，并露出状态栏与页脚。
  document.documentElement.classList.remove("is-booting");
  el.content.setAttribute("aria-busy", "false");
  renderChrome();
  renderGroups();
  renderContent();
  restoreHash();
  void maybeRefreshFx();
}

/* ───────────────────────────────────────────────────────────── 每日汇率 ──
 * 只有「站点里存在非结算货币的节点」时才联网；取到的值存 24 小时，过期先用旧的、
 * 后台再换。失败静默回落内置快照——成本卡片宁可差一点，也不能因此空一块。 */

function effectiveRates() {
  return mergeRates(S.fx?.rates, M.parseRateOverrides(S.config.costRates));
}

function manualRateCount() {
  return Object.keys(M.parseRateOverrides(S.config.costRates)).length;
}

function fxDescription() {
  return fxLabel(S.fx, { manual: manualRateCount(), builtinAsOf: M.RATES_AS_OF });
}

function needsFx(list) {
  const cur = (S.config.costCurrency || "CNY").toUpperCase();
  return list.some((n) => (n.currency || "CNY").toUpperCase() !== cur && Number(n.price) > 0);
}

async function maybeRefreshFx() {
  if (S.config.ratesAuto === false) return;
  if (S.fxLoading || isFresh(S.fx)) return;
  if (!needsFx(S.nodes)) return;
  // 失败也要冷却：否则离线/被墙的站点每个轮询都重发一次，注释里承诺的是「每天一次」。
  if (Date.now() < S.fxRetryAt) return;
  S.fxLoading = true;
  try {
    const entry = await fetchFx({ url: S.config.ratesUrl || undefined });
    S.fx = entry;
    saveFx(entry);
    S.fxError = null;
    S.fxRetryAt = 0;
    renderChrome();
  } catch (error) {
    // 接口被墙 / CSP 挡 / 超时：留着上一次的值（可能是内置快照），界面不弹错。
    S.fxError = error?.message || "汇率接口不可用";
    S.fxRetryAt = Date.now() + FX_RETRY_MS;
  } finally {
    S.fxLoading = false;
  }
}

/* ───────────────────────────────────────────────────────────── chrome */

function buildOverview() {
  clear(el.overview);
  for (const [key, label] of OVERVIEW) {
    const value = h("span", { class: "cell-value" }, "—");
    const sub = h("span", { class: "cell-sub" }, "\u00a0");
    el.overview.append(h("div", { class: "cell" },
      h("span", { class: "cell-label" }, label), value, sub));
    overviewRefs.set(key, { value, sub });
  }
}

function renderChrome() {
  // 概览、状态栏、成本都跟着选中的分组走（切了分组就只算这组），跑马灯仍是全站告警。
  const scoped = S.group === null ? S.nodes : S.nodes.filter((n) => (n.group || "") === S.group);
  const list = scoped;
  const up = list.filter((n) => n.online).length;
  const total = list.length;
  el.stat.textContent = S.error && !S.nodes.length ? "LINK DOWN" : `${up} UP / ${total}`;

  const syncLamp = S.error ? "bad" : S.lastUpdate ? "ok" : "warn";
  el.syncLamp.className = `lamp tone-${syncLamp}`;
  el.syncText.textContent = S.error
    ? "SYNC LOST"
    : S.lastUpdate
      ? `SYNC ${F.clock(S.lastUpdate)}`
      : "SYNC …";

  const online = list.filter((n) => n.online && n.metrics);
  const avg = (pick) => {
    const vals = online.map(pick).filter((v) => Number.isFinite(v));
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const cpu = avg((n) => n.metrics.cpu);
  const ram = avg((n) => (n.metrics.mem_used / n.metrics.mem_total) * 100);
  const down = list.reduce((sum, n) => sum + (n.online && n.metrics ? n.metrics.net_rx : 0), 0);
  const upRate = list.reduce((sum, n) => sum + (n.online && n.metrics ? n.metrics.net_tx : 0), 0);

  const groups = new Set(scoped.map((n) => n.group).filter(Boolean)).size;
  const avgSub = online.length ? `across ${online.length} online` : "";
  setCell("nodes", String(total), S.group === null ? `${groups} groups` : `of ${S.nodes.length} total`);
  setCell("online", String(up), total ? `${Math.round((up / total) * 100)}% up` : "");
  setCell("cpu", cpu === null ? "—" : F.pct(cpu), cpu === null ? "" : avgSub, cpu === null ? null : F.tone(cpu));
  setCell("ram", ram === null ? "—" : F.pct(ram), ram === null ? "" : avgSub, ram === null ? null : F.tone(ram));
  setCell("down", F.rate(down), "fleet total");
  setCell("up", F.rate(upRate), "fleet total");

  el.stUpdate.textContent = `LAST UPDATE ${S.lastUpdate ? F.clock(S.lastUpdate) : "—"}`;
  updateStatusCount();

  const rates = effectiveRates();
  const cur = S.config.costCurrency || "CNY";
  let monthly = 0;
  let residual = 0;
  let skipped = 0;
  for (const n of list) {
    const m = M.monthlyCost(n, rates);
    const r = M.residualValue(n, rates);
    if (m === null) skipped++;
    else monthly += m;
    if (r !== null) residual += r;
  }
  const showMonth = S.config.showCostMonthCard !== false;
  const showResidual = S.config.showCostCard !== false;
  const parts = [];
  if (showMonth) parts.push(`${M.money(monthly, cur, rates)}/MO`);
  if (showResidual) parts.push(`${M.money(residual, cur, rates)} RESIDUAL`);
  // SKIPPED 只是「每月成本」那一项的口径说明，两个都关掉时不该单独留下一句。
  if (skipped && (showMonth || showResidual)) parts.push(`${skipped} SKIPPED`);
  el.stCost.textContent = parts.length ? parts.join(" · ") : "COST HIDDEN";
  el.stCost.title = parts.length ? `汇率：${fxDescription()}` : "";

  renderTicker(S.nodes);
}

function setCell(key, value, sub, tone = null) {
  const ref = overviewRefs.get(key);
  if (!ref) return;
  ref.value.textContent = value;
  ref.value.className = `cell-value${tone ? ` tone-${tone}` : ""}`;
  // 空说明也留一个不换行空格：行高不塌，概览卡片高度才稳定。
  ref.sub.textContent = sub || "\u00a0";
}

/** 状态栏计数；搜索时把「命中数 / 当前范围总数」写清楚（分组）或只写命中数。 */
function setCount(list, of = null) {
  const total = list.length;
  const up = list.filter((n) => n.online).length;
  el.stCount.textContent = `${total}${of !== null ? ` OF ${of}` : ""} NODE${total === 1 && of === null ? "" : "S"} · ${up} UP · ${total - up} DOWN`;
}

/** 统一算「该显示哪一批」的计数：renderChrome（汇率回来后）与 renderContent 都得走同一个口径，否则搜索时会被刷回全站数。 */
function updateStatusCount(list = visible()) {
  const scoped = S.group === null ? S.nodes : S.nodes.filter((n) => (n.group || "") === S.group);
  setCount(list, S.query.trim() ? scoped.length : null);
}

function renderTicker(list) {
  if (S.config.showTicker === false) return;
  const offline = list.filter((n) => !n.online);
  const expiring = list.filter((n) => Number.isFinite(n.expires_in) && n.expires_in >= 0 && n.expires_in <= 7);
  const heavy = list.filter((n) => {
    if (!n.online) return false;
    const d = derived(n);
    return d.traffic !== null && d.traffic >= 90;
  });

  const chunk = (label, items, format) => {
    if (!items.length) return "";
    const names = items.slice(0, 2).map(format).join(", ");
    const more = items.length > 2 ? ` +${items.length - 2}` : "";
    return `<b>${items.length} ${label}</b> ▸ ${names}${more}`;
  };
  const parts = [
    chunk("OFFLINE", offline, (n) => escape(n.name)),
    chunk("EXPIRING ≤7D", expiring, (n) => `${escape(n.name)} ${n.expires_in}d`),
    chunk("OVER 90% TRAFFIC", heavy, (n) => `${escape(n.name)} ${Math.round(derived(n).traffic)}%`),
  ].filter(Boolean);

  const alarms = parts.length > 0;
  // 空站点不是「一切正常」：0 台机器也点亮绿灯会读成「全员在岗」。
  const empty = list.length === 0;
  el.ticker.classList.toggle("is-ok", !alarms && !empty);
  el.tickerLamp.textContent = alarms || empty ? "●" : "✓";
  el.tickerLamp.className = alarms ? "crit" : "";

  // 内容没变就别重写：innerHTML/textContent 每轮重设会重建子节点，把跑马灯动画从头拉起。
  if (alarms) {
    const html = parts.join(" &nbsp;▸&nbsp; ");
    if (el.tickerText.dataset.html !== html) {
      el.tickerText.dataset.html = html;
      el.tickerText.innerHTML = html;
    }
    el.ticker.title = parts.map((p) => p.replace(/<[^>]+>/g, "")).join(" ▸ ");
  } else if (empty) {
    const text = "NO NODES — WAITING FOR THE FIRST REPORT";
    if (el.tickerText.dataset.html !== "") {
      el.tickerText.dataset.html = "";
      el.tickerText.textContent = text;
    } else if (el.tickerText.textContent !== text) {
      el.tickerText.textContent = text;
    }
    el.ticker.title = "";
  } else {
    const online = list.filter((n) => n.online).length;
    const n = list.length;
    const text = `ALL SYSTEMS NOMINAL — ${n} NODE${n === 1 ? "" : "S"} · ${online} ONLINE · ${S.lastUpdate ? "LAST CHECK " + F.clock(S.lastUpdate) : "WAITING"}`;
    if (el.tickerText.dataset.html !== "") {
      el.tickerText.dataset.html = "";
      el.tickerText.textContent = text;
    } else if (el.tickerText.textContent !== text) {
      el.tickerText.textContent = text;
    }
    el.ticker.title = "";
  }

  requestAnimationFrame(() => {
    const span = el.tickerText;
    const track = span.parentElement;
    if (!track) return;
    // 窄屏/减少动效下文本会换行：高度超过一行也算「溢出」，否则下一轮会把类误摘掉又变回裁切。
    const wrapped = span.getBoundingClientRect().height > 24;
    el.ticker.classList.toggle("is-overflow", wrapped || span.scrollWidth > track.clientWidth + 4);
  });
}

function escape(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

/* ───────────────────────────────────────────────────────────── groups */

function groupList(nodes) {
  const out = [];
  const seen = new Set();
  for (const n of nodes) {
    const key = n.group || "";
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label: key || "未分组", count: nodes.filter((x) => (x.group || "") === key).length });
  }
  // 「未分组」永远排最后
  return [out.filter((g) => g.key !== ""), out.filter((g) => g.key === "")].flat();
}

function renderGroups() {
  const tabs = [{ key: null, label: "全部", count: S.nodes.length }, ...groupList(S.nodes)];
  // 一个分组都没有时，整行收起：页面和没有分组功能时一样，不留一枚孤零零的「全部」。
  const hasGroups = tabs.length > 1;
  el.groups.hidden = !hasGroups;
  const sig = tabs.map((t) => `${t.key}:${t.count}`).join("|");
  // key 为 "" 是「未分组」，与 null（全部）语义不同，不能一起当 falsy 处理。
  const stillValid = S.group === null || tabs.some((t) => t.key === S.group);
  if (!stillValid) S.group = null;
  if (sig === S.groupsSig) return;
  S.groupsSig = sig;
  clear(el.groups);
  if (!hasGroups) return;
  for (const tab of tabs) {
    const on = S.group === tab.key;
    el.groups.append(h("button", {
      class: "tab" + (on ? " is-on" : ""),
      type: "button",
      "aria-pressed": String(on),
      onclick: () => {
        S.group = tab.key;
        S.groupsSig = "";
        S.selected = null;
        renderGroups();
        renderChrome();
        renderContent(true);
        renderMenus();
      },
    }, tab.label, h("span", { class: "count" }, String(tab.count))));
  }
}

/* ───────────────────────────────────────────────────────────── content */

function visible() {
  const query = S.query.trim().toLowerCase();
  let list = S.nodes;
  if (S.group !== null) list = list.filter((n) => (n.group || "") === S.group);
  if (query) {
    list = list.filter((n) =>
      [n.name, n.group, n.os, n.country, n.cpu_name].filter(Boolean).some((v) => String(v).toLowerCase().includes(query)));
  }
  const dir = S.sort.dir;
  // 缺数据（Ping 超时 / 无 metrics / 没填到期日）一律沉底，与升降序无关。
  // 表格 Ping 列显示的是 pickProbes 取出的第一条线路；排序必须用同一个数，否则看着像乱序。
  const shownPing = (node) => pickProbes(S.pings.get(node.id), S.config.cardPingLines, 1)[0]?.ms ?? null;
  return [...list].sort((a, b) => {
    const va = sortValue(a, S.sort.key, shownPing(a));
    const vb = sortValue(b, S.sort.key, shownPing(b));
    const aMissing = va === null;
    const bMissing = vb === null;
    if (aMissing || bMissing) {
      if (aMissing && bMissing) return (a.sort ?? a.id) - (b.sort ?? b.id);
      return aMissing ? 1 : -1;
    }
    if (va === vb) return (a.sort ?? a.id) - (b.sort ?? b.id);
    if (typeof va === "string") return va.localeCompare(vb) * dir;
    return (va - vb) * dir;
  });
}

function renderContent(force = false) {
  const list = visible();
  const sig = [S.view, S.group, S.query, S.sort.key, S.sort.dir, list.map((n) => n.id).join(",")].join("~");
  if (!force && sig === S.sig) {
    for (const node of list) {
      const card = S.cards.get(node.id);
      if (card) updateCard(card, node, ctx());
      const row = S.rows.get(node.id);
      if (row) updateRow(row, node, ctx());
    }
  } else {
    S.sig = sig;
    rebuild(list);
  }
  updateStatusCount(list);
  queuePings(list);
}

function rebuild(list) {
  S.cards.clear();
  S.rows.clear();
  S.selected = null;
  el.content.className = "content";
  clear(el.content);

  if (!list.length) {
    const failed = Boolean(S.error) && !S.nodes.length;
    el.content.append(h("div", { class: "empty" },
      h("b", {}, failed ? "Link down" : S.nodes.length ? "No match" : "No nodes"),
      failed
        ? `读取节点列表失败（${S.error}），稍后会自动重试；也可以按 F5 立即刷新。`
        : S.nodes.length ? "没有节点匹配当前筛选，试试改搜索词或切回「全部」。" : "Hub 还没有公开节点。"));
    return;
  }

  if (S.view === "table") {
    el.content.classList.add("is-table");
    const table = createTable(list, ctx(), S.sort, onSort);
    S.rows = table.rows;
    el.content.append(table.el);
  } else {
    const grid = h("div", { class: "grid" });
    for (const node of list) {
      const card = createCard(node, ctx());
      S.cards.set(node.id, card);
      grid.append(card);
    }
    el.content.append(grid);
  }
}

function ctx() {
  return { config: S.config, pings: S.pings };
}

function onSort(key) {
  // 重排会重建整个表头：焦点若不还回去，键盘用户每按一次排序就掉回 body。
  const hadFocus = document.activeElement?.closest?.(".th-btn");
  if (S.sort.key === key) S.sort.dir *= -1;
  else S.sort.dir = ["name", "group", "status", "expires"].includes(key) ? 1 : -1;
  S.sort.key = key;
  renderContent(true);
  renderMenus();
  if (hadFocus) el.content.querySelector(`.th-btn[data-sort="${key}"]`)?.focus();
}

/* ───────────────────────────────────────────────────────────── pings */

function queuePings(list) {
  if (S.config.showNodePing === false) return;
  const now = Date.now();
  for (const node of list) {
    if (!node.online) continue;
    if (now - (S.pingAt.get(node.id) || 0) < 30000) continue;
    if (S.pingQueue.includes(node.id)) continue;
    S.pingQueue.push(node.id);
  }
  drainPings();
}

async function drainPings() {
  while (S.pingBusy < 3 && S.pingQueue.length) {
    const id = S.pingQueue.shift();
    S.pingBusy++;
    api.ping(id, 1, 40)
      .then((data) => {
        if (!data) return;
        S.pings.set(id, normalizePing(data));
        S.pingAt.set(id, Date.now());
        const node = S.nodes.find((n) => n.id === id);
        if (!node) return;
        // 正按 Ping 排序时，新到的读数会改变次序；只更新单元格的话顺序会一直是旧的。
        if (S.sort.key === "ping") {
          renderContent(true);
          return;
        }
        const card = S.cards.get(id);
        if (card) updateCard(card, node, ctx());
        const row = S.rows.get(id);
        if (row) updateRow(row, node, ctx());
      })
      .catch(() => {})
      .finally(() => {
        S.pingBusy--;
        drainPings();
      });
  }
}

/* ───────────────────────────────────────────────────────────── menus */

function renderMenus() {
  clear(el.menubar);
  let openPopup = null;
  let openButton = null;
  const menus = [
    {
      label: "File",
      items: [
        { label: "Refresh now", hint: "F5", run: () => tick() },
        { label: "Admin panel", hint: "/admin", run: () => { location.href = "/admin"; } },
        { sep: true },
        { label: "About Monitor 1999", run: showAbout },
      ],
    },
    {
      label: "View",
      items: [
        { label: "Grid", hint: "1", tick: S.view === "grid", run: () => setView("grid") },
        { label: "Table", hint: "2", tick: S.view === "table", run: () => setView("table") },
        { sep: true },
        { label: "Sort by name", tick: S.sort.key === "name" && S.sort.dir > 0, run: () => { S.sort = { key: "name", dir: 1 }; renderContent(true); renderMenus(); } },
        { label: "Sort by CPU", tick: S.sort.key === "cpu", run: () => { S.sort = { key: "cpu", dir: -1 }; renderContent(true); renderMenus(); } },
        { label: "Sort by expiry", tick: S.sort.key === "expires", run: () => { S.sort = { key: "expires", dir: 1 }; renderContent(true); renderMenus(); } },
        { sep: true },
        { label: "CRT scanlines", tick: S.crt, run: toggleCrt },
        { label: "Alert ticker", tick: S.config.showTicker !== false, run: toggleTicker },
      ],
    },
    {
      label: "Go",
      items: [
        { label: "All nodes", tick: S.group === null, run: () => { S.group = null; S.groupsSig = ""; renderGroups(); renderChrome(); renderContent(true); } },
        { sep: true },
        ...groupList(S.nodes).map((g) => ({
          label: g.label,
          hint: String(g.count),
          tick: S.group === g.key,
          run: () => { S.group = g.key; S.groupsSig = ""; renderGroups(); renderChrome(); renderContent(true); },
        })),
      ],
    },
    {
      label: "Help",
      items: [
        { label: "Keyboard shortcuts", run: showAbout },
        { label: "Design notes", run: () => window.open("https://github.com/akanotanin/monitor-theme-1999#readme", "_blank") },
        { sep: true },
        { label: "Monitor on GitHub", run: () => window.open("https://github.com/monitor-probe/monitor", "_blank") },
      ],
    },
  ];

  const closeMenu = (restoreFocus = false) => {
    const opener = openButton;
    if (opener) S.menu.lastButton = opener;
    openPopup?.setAttribute("hidden", "");
    openButton?.setAttribute("aria-expanded", "false");
    openPopup = null;
    openButton = null;
    if (restoreFocus && opener) opener.focus();
  };

  menus.forEach((menu, i) => {
    const button = h("button", {
      id: `menu-btn-${i}`,
      class: "menu-item",
      type: "button",
      "aria-haspopup": "menu",
      "aria-expanded": "false",
      "aria-controls": `menu-popup-${i}`,
    }, menu.label);

    const popup = h("div", { id: `menu-popup-${i}`, class: "menu-popup", hidden: true, role: "menu", "aria-labelledby": `menu-btn-${i}` });
    for (const item of menu.items) {
      if (item.sep) {
        popup.append(h("div", { class: "menu-sep" }));
        continue;
      }
      popup.append(h("button", {
        class: "menu-row",
        type: "button",
        role: "menuitem",
        onclick: () => {
          closeMenu();
          item.run?.();
          // 切视图/排序/开关类动作会重建菜单栏，焦点会掉到 body；还回原来的菜单按钮（打开对话框的除外）。
          requestAnimationFrame(() => {
            if (!document.activeElement || document.activeElement === document.body) {
              document.getElementById(button.id)?.focus();
            }
          });
        },
      }, h("span", { class: "tick" }, item.tick ? "✓" : ""), item.label,
        item.hint ? h("span", { class: "hint" }, item.hint) : null));
    }

    button.addEventListener("click", (event) => {
      event.stopPropagation();
      if (openPopup === popup) return closeMenu();
      closeMenu();
      popup.style.left = `${button.offsetLeft}px`;
      popup.removeAttribute("hidden");
      button.setAttribute("aria-expanded", "true");
      openPopup = popup;
      openButton = button;
      popup.querySelector(".menu-row")?.focus();
    });

    button.addEventListener("mouseenter", () => {
      if (!openPopup || openPopup === popup) return;
      closeMenu();
      button.click();
    });

    popup.addEventListener("keydown", (event) => {
      const rows = [...popup.querySelectorAll(".menu-row")];
      const index = rows.indexOf(document.activeElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        rows[(index + 1) % rows.length]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        rows[(index - 1 + rows.length) % rows.length]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        rows[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        rows[rows.length - 1]?.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      } else if (event.key === "Tab") {
        event.preventDefault();
        closeMenu(true);
      } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const items = [...el.menubar.querySelectorAll(".menu-item")];
        const current = items.indexOf(button);
        const next = items[(current + (event.key === "ArrowRight" ? 1 : -1) + items.length) % items.length];
        closeMenu();
        next?.focus();
        next?.click();
      }
    });

    el.menubar.append(button, popup);
  });

  S.menu.close = closeMenu;
  S.menu.isOpen = () => openPopup !== null;
}

/* ───────────────────────────────────────────────────────────── actions */

function setView(view) {
  if (S.view === view) return;
  S.view = view;
  store.set("1999:view", view);
  syncViewButtons();
  S.sig = "";
  renderContent(true);
  renderMenus();
}

function toggleCrt() {
  S.crt = !S.crt;
  document.body.classList.toggle("crt", S.crt);
  el.crt.setAttribute("aria-pressed", String(S.crt));
  store.set("1999:crt", S.crt ? "1" : "0");
  renderMenus();
}

function toggleTicker() {
  S.config.showTicker = S.config.showTicker === false;
  el.ticker.hidden = S.config.showTicker === false;
  renderMenus();
}

function showAbout() {
  const active = document.activeElement;
  const opener = S.menu.lastButton;
  const previous = active instanceof HTMLElement && active.isConnected && active.offsetParent !== null
    ? active
    : opener instanceof HTMLElement ? opener : null;
  const dlg = h("div", { class: "dlg", role: "dialog", "aria-modal": "true", "aria-label": "关于" },
    h("div", { class: "dlg-title" },
      h("span", { class: "titlebar-icon", "aria-hidden": "true" }, "◆"),
      h("h2", { class: "title-text" }, "About Monitor 1999"),
      h("span", { class: "dlg-btns" },
        h("button", { class: "dlg-btn", "aria-label": "关闭", onclick: () => closeAbout() }, "✕"))),
    h("div", { class: "dlg-body" },
      h("div", { class: "about" },
        h("p", { class: "about-title" }, `Monitor 1999 — v${VERSION}`),
        h("p", {}, "极简探针（Monitor）的 1999 桌面主题：Windows 98 窗口、表格优先、状态跑马灯。纯静态、资源随包、图表零依赖。"),
        h("p", {}, "作者 akanotanin · MIT"),),
      h("div", { class: "section-title" }, "KEYBOARD"),
      h("dl", { class: "kv" },
        h("dt", {}, "/"), h("dd", {}, "聚焦搜索"),
        h("dt", {}, "1 / 2"), h("dd", {}, "卡片 / 表格视图"),
        h("dt", {}, "J / K"), h("dd", {}, "在节点间移动"),
        h("dt", {}, "Enter"), h("dd", {}, "打开选中节点"),
        h("dt", {}, "Esc"), h("dd", {}, "关闭对话框 / 退出搜索"),
        h("dt", {}, "F5"), h("dd", {}, "立即刷新"))),
    h("div", { class: "dlg-foot" }, h("button", { class: "btn primary", onclick: () => closeAbout() }, "OK")));

  el.layer.replaceChildren(dlg);
  el.layer.hidden = false;
  document.documentElement.style.overflow = "hidden";

  function closeAbout(restoreFocus = true) {
    el.layer.hidden = true;
    el.layer.replaceChildren();
    document.documentElement.style.overflow = "";
    document.removeEventListener("keydown", onKey, true);
    if (restoreFocus && previous?.isConnected && previous.offsetParent !== null) previous.focus();
  }
  function onKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeAbout();
      return;
    }
    if (event.key !== "Tab") return;
    const focusables = [...dlg.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
      .filter((node) => !node.disabled);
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
  dlg.querySelector(".btn").focus();
}

/* ───────────────────────────────────────────────────────────── events */

function bindChrome() {
  for (const btn of document.querySelectorAll(".seg-btn")) {
    const on = btn.dataset.view === S.view;
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-pressed", String(on));
    btn.addEventListener("click", () => setView(btn.dataset.view));
  }
  el.crt.addEventListener("click", toggleCrt);

  // 这两个全局监听器只在这里挂一次：renderMenus 每次都会重建按钮，
  // 若跟渲染绑在一起，切分组/排序一次就多一层，永不解绑。
  document.addEventListener("click", () => S.menu.close?.());
  el.menubar.addEventListener("keydown", (event) => {
    if (event.key === "Escape") S.menu.close?.(true);
  });

  el.search.addEventListener("input", debounce(() => {
    S.query = el.search.value;
    renderContent(true);
  }, 110));

  el.content.addEventListener("click", (event) => {
    const nodeEl = event.target.closest(".node, tr[data-id]");
    if (!nodeEl) return;
    openNode(Number(nodeEl.dataset.id));
  });

  el.content.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const nodeEl = event.target.closest(".node, tr[data-id]");
    if (!nodeEl) return;
    event.preventDefault();
    openNode(Number(nodeEl.dataset.id));
  });
}

function openNode(id) {
  const node = S.nodes.find((n) => n.id === id);
  if (!node) return;
  S.dialog = openDialog(node, {
    config: S.config,
    rates: effectiveRates(),
    fx: fxDescription(),
    historyDays: S.me?.history_days ?? 7,
  }, () => {
    S.dialog = null;
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  });
  history.replaceState(null, "", `#/node/${id}`);
}

/** `#/node/<id>` 深链：首轮数据回来后打开对应节点；节点不在了就把 hash 清掉。 */
function restoreHash() {
  if (S.hashChecked || S.dialog || !el.layer.hidden || S.error || !S.nodes.length) return;
  S.hashChecked = true;
  const m = /^#\/node\/(\d+)$/.exec(location.hash);
  if (!m) return;
  const id = Number(m[1]);
  if (S.nodes.some((n) => n.id === id)) openNode(id);
  else history.replaceState(null, "", location.pathname + location.search);
}

function bindKeyboard() {
  document.addEventListener("keydown", (event) => {
    // 详情对话框是模态：键盘只归它自己管，否则「2」会把背后的视图切走并写进 localStorage。
    if (!el.layer.hidden) return;
    // 菜单展开时键盘归菜单（方向键 / Home / End / Esc / Tab 由菜单自己处理），别透传到背景选中节点。
    if (S.menu.isOpen?.()) return;
    const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
    if (typing) {
      if (event.key === "Escape") {
        event.preventDefault();
        el.search.value = "";
        S.query = "";
        el.search.blur();
        renderContent(true);
      }
      return;
    }
    // 焦点在按钮/链接/菜单项上时，Enter/Space 归控件自己——不要在选中过节点时顺手把详情弹出来。
    const onControl = event.target instanceof Element
      && event.target.closest('button, a[href], [role="button"], [role="tab"], [role="menuitem"], summary, [contenteditable="true"]');
    if (onControl && (event.key === "Enter" || event.key === " ")) return;
    if (event.key === "/") {
      event.preventDefault();
      el.search.focus();
    } else if (event.key === "1") {
      setView("grid");
    } else if (event.key === "2") {
      setView("table");
    } else if (event.key === "j" || event.key === "ArrowDown") {
      moveSelection(1);
    } else if (event.key === "k" || event.key === "ArrowUp") {
      moveSelection(-1);
    } else if (event.key === "Enter") {
      if (S.selected !== null) {
        const node = visible()[S.selected];
        if (node) openNode(node.id);
      }
    } else if (event.key === "F5") {
      event.preventDefault();
      tick();
    }
  });
}

function moveSelection(step) {
  const list = visible();
  if (!list.length) return;
  S.selected = Math.max(0, Math.min(list.length - 1, (S.selected ?? -1) + step));
  const node = list[S.selected];
  document.querySelectorAll(".node.is-sel, tr.is-sel").forEach((n) => n.classList.remove("is-sel"));
  const target = S.cards.get(node.id) || S.rows.get(node.id)?.el;
  if (target) {
    target.classList.add("is-sel");
    target.scrollIntoView({ block: "nearest" });
    target.focus?.({ preventScroll: true });
  }
}

boot();
