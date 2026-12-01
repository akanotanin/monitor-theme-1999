/**
 * 每日汇率。
 *
 * 主题是静态包，没有自己的后端，所以「实时汇率」只能由访客的浏览器每天取一次：
 *   · **按需**：只有当前站点里真的存在「非结算货币」的节点时才发请求——纯 CNY 的站点一次都不联网；
 *   · **每天一次**：取到就存 localStorage，24 小时内不再请求；过期了先用旧值渲染、后台再换；
 *   · **取不到就回落**：离线、被 CSP 挡住、接口改版，一律静默退到内置快照，页面不会因此少一块；
 *   · **后台手填的汇率表排第一**：站长写了就以站长的为准，内置次之，接口取到的排在两者之间。
 *
 * 接口形状认两种：Frankfurter（`{base:"CNY", date, rates:{USD:0.139}}`）与
 * open.er-api（`{base_code:"CNY", time_last_update_utc, rates:{...}}`），
 * 值都是「1 CNY 兑多少外币」，落库前统一取倒数变成「1 外币 = 多少 CNY」。
 */
import { store } from "./dom.js";
import { RATES } from "./money.js";

const KEY = "1999:fx";
const TTL = 24 * 60 * 60 * 1000;

/** 默认接口：ECB 参考汇率，无 key、带 CORS。中国大陆访问不稳时可在后台换 `ratesUrl`。 */
export const DEFAULT_URL = "https://api.frankfurter.app/latest?from=CNY&to=USD,EUR,GBP,JPY";

/** 读缓存。坏数据当没存过；宁可回落内置值，也不能让一个脏 JSON 把成本卡片算错。 */
export function readFx() {
  try {
    const entry = JSON.parse(store.get(KEY) || "null");
    if (!entry || typeof entry !== "object" || !entry.rates) return null;
    const rates = {};
    for (const [code, value] of Object.entries(entry.rates)) {
      if (/^[A-Z]{3}$/.test(code) && Number.isFinite(value) && value > 0) rates[code] = value;
    }
    if (!Object.keys(rates).length) return null;
    return { ts: Number(entry.ts) || 0, date: entry.date || "", source: entry.source || "", rates };
  } catch {
    return null;
  }
}

export function isFresh(entry, now = Date.now()) {
  return Boolean(entry && entry.ts && now - entry.ts < TTL);
}

export function saveFx(entry) {
  store.set(KEY, JSON.stringify(entry));
}

/**
 * 取一次汇率并归一成「1 外币 = 多少 CNY」。
 * 超时用 AbortController 自己兜（fetch 没有超时参数），失败一律 throw 给调用方决定怎么回落。
 */
export async function fetchFx({ url, timeoutMs = 4500 } = {}) {
  const target = url || DEFAULT_URL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(target, {
      signal: controller.signal,
      credentials: "omit",
      cache: "no-cache",
      headers: { accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return normalizeFx(json, target);
  } finally {
    clearTimeout(timer);
  }
}

function normalizeFx(json, url) {
  const base = String(json?.base || json?.base_code || "").toUpperCase();
  if (base !== "CNY") throw new Error("汇率接口的 base 不是 CNY");
  const rates = {};
  for (const [code, value] of Object.entries(json.rates || {})) {
    const perCny = Number(value);
    if (!/^[A-Z]{3}$/.test(code) || !Number.isFinite(perCny) || perCny <= 0) continue;
    rates[code] = 1 / perCny;
  }
  if (!Object.keys(rates).length) throw new Error("汇率接口没有可用的币种");
  const date = json.date
    || (json.time_last_update_utc ? new Date(json.time_last_update_utc).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
  return { ts: Date.now(), date, source: json.source || hostOf(url), rates };
}

function hostOf(url) {
  try {
    return new URL(url, location.href).host;
  } catch {
    return "fx";
  }
}

/** 合并顺序：内置 < 每日接口 < 后台手填。后面的覆盖前面的同名币种。 */
export function mergeRates(...maps) {
  const out = { ...RATES };
  for (const map of maps) {
    if (!map) continue;
    for (const [code, value] of Object.entries(map)) {
      if (/^[A-Z]{3}$/.test(code) && Number.isFinite(value) && value > 0) out[code] = value;
    }
  }
  return out;
}

/**
 * 成本卡片下面那行小字：这版用的到底是哪套汇率。
 * `manual` 是后台「汇率表」里覆盖掉的币种数。
 */
export function fxLabel(fx, { manual = 0, builtinAsOf = "" } = {}) {
  const manualText = manual ? `后台汇率表覆盖 ${manual} 种` : "";
  if (fx && isFresh(fx)) {
    return [`FX ${fx.source || "API"} ${fx.date}`, manualText].filter(Boolean).join(" · ");
  }
  if (fx && fx.ts) {
    return [`FX ${fx.date}（已过期，重试中）`, manualText].filter(Boolean).join(" · ");
  }
  return [`内置参考汇率${builtinAsOf ? ` ${builtinAsOf}` : ""}`, manualText].filter(Boolean).join(" · ");
}
