/**
 * 每日汇率。
 *
 * 主题是静态包，没有自己的后端，所以「实时汇率」只能由访客的浏览器每天取一次：
 *   · **按需**：只有当前站点里真的存在「非结算货币」的节点时才发请求——纯 CNY 的站点一次都不联网；
 *   · **每天一次**：取到就存 localStorage，24 小时内不再请求；过期了先用旧值渲染、后台再换；
 *   · **取不到就回落**：离线、被 CSP 挡住、接口改版，一律静默退到内置快照，页面不会因此少一块；
 *   · **后台手填的汇率表排第一**：站长写了就以站长的为准，内置次之，接口取到的排在两者之间。
 *
 * 接口形状认四种：Frankfurter v1（`{base:"CNY", date, rates:{USD:0.139}}`）、
 * Frankfurter v2（`[{date, base, quote, rate}]` 数组）、open.er-api
 * （`{base_code:"CNY", time_last_update_utc, rates:{...}}`）与 currency-api
 * （`{date, cny:{usd:0.149, …}}` 小写键），
 * 值都是「1 CNY 兑多少外币」，落库前统一取倒数变成「1 外币 = 多少 CNY」。
 */
import { store } from "./dom.js";
import { RATES } from "./money.js";

const KEY = "1999:fx";
const TTL = 24 * 60 * 60 * 1000;
const SUPPORTED = new Set(Object.keys(RATES));

/** 默认多源：按顺序尝试，任一成功即用；三个都失败才回落内置快照。都无 key、带 CORS。
 *   ① open.er-api：覆盖广、每天多次更新；
 *   ② currency-api（jsdelivr CDN）：对国内网络友好、小写键；
 *   ③ Frankfurter v2（ECB 参考价，23 个外币；旧域名 api.frankfurter.app 已 301 到 .dev，
 *      而 301 响应没有 CORS 头，浏览器会在重定向处拦掉，所以这里直接写 .dev）。
 * 后台 `ratesUrl` 填了自定义地址时只请求那一个，不再自动切换（同源反代 / CSP 白名单可控）。 */
export const DEFAULT_SOURCES = [
  "https://open.er-api.com/v6/latest/CNY",
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json",
  "https://api.frankfurter.dev/v2/rates?base=CNY&quotes=USD,EUR,GBP,JPY,HKD,TWD,SGD,AUD,CAD,RUB,KRW,THB,PLN,CHF,BRL,NZD,INR,AED,SEK,MYR,PHP,TRY,ZAR",
];
/** 兼容旧引用：Frankfurter v2 仍是最后一个源。 */
export const DEFAULT_URL = DEFAULT_SOURCES[2];

/** 合理性区间：与内置参考值相差不出一倍（0.5×–2×），防接口抽风/脏缓存把成本算成天文数字。
 *  内置表里没有的币种不做限制（自定义接口可以给额外的币种）。 */
function plausible(code, value) {
  if (!Number.isFinite(value) || value <= 0) return false;
  const base = RATES[code];
  return !base || (value >= base * 0.5 && value <= base * 2);
}

/** 读缓存。坏数据当没存过；宁可回落内置值，也不能让一个脏 JSON 把成本卡片算错。 */
export function readFx() {
  try {
    const entry = JSON.parse(store.get(KEY) || "null");
    if (!entry || typeof entry !== "object" || !entry.rates) return null;
    const rates = {};
    for (const [code, value] of Object.entries(entry.rates)) {
      if (/^[A-Z]{3}$/.test(code) && plausible(code, value)) rates[code] = value;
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
 * 没给 `url` 时按 DEFAULT_SOURCES 顺序逐个尝试；给了 `url` 就只请求它。
 * 每个源各自用 AbortController 兜超时，全部失败才 throw 给调用方决定怎么回落。
 */
export async function fetchFx({ url, timeoutMs = 4500 } = {}) {
  const targets = url ? [url] : DEFAULT_SOURCES;
  const narrow = !url;
  let lastError = null;
  for (const target of targets) {
    try {
      return await fetchOne(target, timeoutMs, { narrow });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("汇率接口不可用");
}

async function fetchOne(target, timeoutMs, options) {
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
    return normalizeFx(json, target, options);
  } finally {
    clearTimeout(timer);
  }
}

/** 单个币种值 → 「1 外币 = N CNY」；默认源只收 24 种可选币种，自定义接口额外返回的 3 字母币种也保留。 */
function toCnyValue(code, perCny, narrow) {
  if (!/^[A-Z]{3}$/.test(code) || !Number.isFinite(perCny) || perCny <= 0) return null;
  if (narrow && !SUPPORTED.has(code)) return null;
  const value = 1 / perCny;
  return plausible(code, value) ? value : null;
}

function normalizeFx(json, url, { narrow = false } = {}) {
  if (!json || typeof json !== "object") throw new Error("汇率接口返回的不是 JSON 对象");
  const object = Array.isArray(json) ? null : json;
  const source = object?.source || hostOf(url);
  const today = new Date().toISOString().slice(0, 10);
  // ① Frankfurter v2：数组 [{ date, base, quote, rate }, ...]
  if (Array.isArray(json)) {
    const base = String(json[0]?.base || "").toUpperCase();
    if (base !== "CNY") throw new Error("汇率接口的 base 不是 CNY");
    const rates = {};
    let date = "";
    for (const row of json) {
      const code = String(row?.quote || "").toUpperCase();
      const value = toCnyValue(code, Number(row?.rate), narrow);
      if (value === null) continue;
      rates[code] = value;
      if (!date && row.date) date = String(row.date);
    }
    if (!Object.keys(rates).length) throw new Error("汇率接口没有可用的币种");
    return { ts: Date.now(), date: date || today, source, rates };
  }
  // ② currency-api（jsdelivr）：{ date, cny: { usd: 0.149, ... } }
  if (json.cny && typeof json.cny === "object") {
    const rates = {};
    for (const [rawCode, value] of Object.entries(json.cny)) {
      const code = String(rawCode).toUpperCase();
      const cnyValue = toCnyValue(code, Number(value), narrow);
      if (cnyValue === null) continue;
      rates[code] = cnyValue;
    }
    if (!Object.keys(rates).length) throw new Error("汇率接口没有可用的币种");
    return { ts: Date.now(), date: typeof json.date === "string" ? json.date : today, source, rates };
  }
  // ③ 通用对象（Frankfurter v1 / open.er-api）：{ base/base_code: "CNY", rates: { USD: 0.149, ... } }
  const base = String(json.base || json.base_code || "").toUpperCase();
  if (base !== "CNY") throw new Error("汇率接口的 base 不是 CNY");
  const rates = {};
  for (const [rawCode, value] of Object.entries(json.rates || {})) {
    const code = String(rawCode).toUpperCase();
    const cnyValue = toCnyValue(code, Number(value), narrow);
    if (cnyValue === null) continue;
    rates[code] = cnyValue;
  }
  if (!Object.keys(rates).length) throw new Error("汇率接口没有可用的币种");
  const date = json.date
    || (json.time_last_update_utc ? new Date(json.time_last_update_utc).toISOString().slice(0, 10) : today);
  return { ts: Date.now(), date, source, rates };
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
