// 截图：node tools/shot.mjs [url] [前缀]
// 用本机 Chrome（playwright-core 只负责驱动，不下载浏览器）。
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pw = require("C:/Users/desup/Downloads/Compressed/dsh-tui-setup/.tmp/pw/node_modules/playwright-core");

const URL = process.argv[2] || "http://127.0.0.1:5199";
const PREFIX = process.argv[3] || "shots/v2";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const browser = await pw.chromium.launch({ executablePath: CHROME, headless: true, args: ["--hide-scrollbars"] });
const errors = [];

async function open(width, height, dpr = 2) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForSelector(".node, table.nodes", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1400);
  return { ctx, page };
}

const shot = (page, name, opts = {}) => page.screenshot({ path: `${PREFIX}-${name}.png`, ...opts });

/* 桌面：卡片 / 表格 / 底部 / 对话框 / CRT */
{
  const { ctx, page } = await open(1440, 1000);
  await shot(page, "desktop-grid");
  await page.click('[data-view="table"]');
  await page.waitForTimeout(600);
  await shot(page, "desktop-table");
  await page.click('[data-view="grid"]');
  await page.waitForTimeout(400);

  await page.click(".node");
  await page.waitForTimeout(900);
  await shot(page, "dialog-general");
  await page.click(".dlg-tab:nth-child(2)");
  await page.waitForTimeout(900);
  await shot(page, "dialog-perf");
  await page.click(".dlg-tab:nth-child(3)");
  await page.waitForTimeout(900);
  await shot(page, "dialog-latency");
  await page.click(".dlg-tab:nth-child(5)");
  await page.waitForTimeout(400);
  await shot(page, "dialog-billing");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(400);
  await shot(page, "desktop-bottom");

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click("#crt-toggle");
  await page.waitForTimeout(400);
  await shot(page, "desktop-crt");
  await page.click("#crt-toggle");
  await ctx.close();
}

/* 平板 1024 */
{
  const { ctx, page } = await open(1024, 820, 2);
  await shot(page, "tablet");
  await ctx.close();
}

/* 手机：顶部 / 底部 */
{
  const { ctx, page } = await open(390, 844, 2);
  await shot(page, "mobile");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(400);
  await shot(page, "mobile-bottom");
  await ctx.close();
}

await browser.close();
console.log(errors.length ? `PAGE ERRORS:\n${errors.map((e) => " - " + e).join("\n")}` : "no page errors");
