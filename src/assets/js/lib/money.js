/** 成本卡片的那套口径：付款周期折天、内置参考汇率、剩余价值。
 * 规则与 v1 一致：一次性付款推不出每月成本；没有到期日的节点不计入剩余价值。 */

const CYCLE_DAYS = {
  monthly: 30, "月付": 30,
  quarterly: 90, "季付": 90,
  semiannual: 180, "半年付": 180,
  yearly: 365, "年付": 365,
  biennial: 730, "两年付": 730,
  triennial: 1095, "三年付": 1095,
  once: 0, "一次性": 0,
};

/** 内置参考汇率（1 单位外币 = 多少 CNY）。访客端默认不联网，只有主题设置开了「每天自动获取汇率」
 *  才会去取实时值；这张表是兜底，也是接口失败/被 CSP 挡住时的落点。 */
export const RATES = { CNY: 1, USD: 7.2, EUR: 7.8, GBP: 9.2, JPY: 0.048 };
/** 内置这张表的快照日期，界面上要把它写出来，别让访客以为那是今天的价。 */
export const RATES_AS_OF = "2026-06-01";
export const SYMBOL = { CNY: "¥", USD: "$", EUR: "€", GBP: "£", JPY: "¥" };

export function cycleDays(cycle) {
  const key = String(cycle || "").toLowerCase();
  if (CYCLE_DAYS[key] !== undefined) return CYCLE_DAYS[key];
  // hub 1.6 起付款周期还可以写成「<n>m」，n 是月数（1–1200），比如 60m 是五年。
  // 有名字的长度只会以名字出现，不会出现 12m，所以两条路不会打架。
  const custom = /^(\d+)m$/.exec(key);
  if (custom) {
    const months = Number(custom[1]);
    if (months >= 1 && months <= 1200) return months * 30;
  }
  return 0;
}

/** 后台「汇率表」里手填的那几行，只返回覆盖项（不含内置值）。 */
export function parseRateOverrides(text) {
  const out = {};
  for (const line of String(text || "").split(/\n+/)) {
    const m = line.match(/^\s*([A-Z]{3})\s*=\s*([\d.]+)\s*$/i);
    if (m && Number(m[2]) > 0) out[m[1].toUpperCase()] = Number(m[2]);
  }
  return out;
}

/** 内置值 + 后台覆盖。每日接口取到的汇率由调用方用 mergeRates 叠在两者之间。 */
export function parseRates(text) {
  return { ...RATES, ...parseRateOverrides(text) };
}

export function toCny(amount, currency, rates) {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const r = rates[String(currency || "CNY").toUpperCase()] ?? 0;
  if (!r) return null;
  return amount * r;
}

/** 每月固定支出（CNY）。一次性付款没有这个概念。 */
export function monthlyCost(node, rates) {
  const days = cycleDays(node.billing_cycle);
  const cny = toCny(node.price, node.currency, rates);
  if (!days || cny === null) return null;
  return (cny / days) * 30;
}

/** 还没用掉的预付金额（CNY）：剩余天数按 hub 算好的 expires_in，不拿访客的钟去减。 */
export function residualValue(node, rates) {
  const days = cycleDays(node.billing_cycle);
  const cny = toCny(node.price, node.currency, rates);
  const left = node.expires_in;
  if (!days || cny === null || !Number.isFinite(left) || left < 0) return null;
  return (cny / days) * Math.min(left, days);
}

export function money(cny, currency, rates) {
  if (!Number.isFinite(cny)) return "—";
  const rate = rates[currency] ?? 1;
  const value = cny / (rate || 1);
  const digits = Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 100 ? 0 : 1;
  return `${SYMBOL[currency] ?? ""}${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
