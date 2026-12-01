// 拍主题预览图：preview.png（放在包根目录，hub 的主题卡片用它当缩略图）。
// 用法：node tools/preview.mjs [url]
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pw = require("C:/Users/desup/Downloads/Compressed/dsh-tui-setup/.tmp/pw/node_modules/playwright-core");

const URL = process.argv[2] || "http://127.0.0.1:5199";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const browser = await pw.chromium.launch({ executablePath: CHROME, headless: true, args: ["--hide-scrollbars"] });
const dpr = Number(process.env.PREVIEW_DPR || 1.5);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(URL, { waitUntil: "networkidle" });
await page.waitForSelector(".node", { timeout: 8000 });
// 等延迟与汇率都回来：预览图里「N/A」和「内置汇率」都不好看
await page.waitForTimeout(2200);
await page.screenshot({ path: "preview.png" });
await browser.close();
console.log(errors.length ? `截图完成，但有页面错误：${errors.join("; ")}` : "preview.png 已更新");
