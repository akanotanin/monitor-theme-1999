// 公共的 playwright-core 解析 + 本机 Chrome 路径。
// 本仓库不装依赖：优先 PLAYWRIGHT_CORE 环境变量，其次本机 node_modules / 旧 .tmp/pw。
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const candidates = [
  process.env.PLAYWRIGHT_CORE,
  "playwright-core",
  join(process.cwd(), ".tmp/pw/node_modules/playwright-core"),
  join(process.cwd(), "node_modules/playwright-core"),
].filter(Boolean);

let pw = null;
for (const candidate of candidates) {
  try { pw = require(candidate); break; } catch { /* 试下一个 */ }
}
if (!pw) {
  console.error("找不到 playwright-core：在仓库根目录执行 `npm i --no-save playwright-core`（不写进 package.json），或设置 PLAYWRIGHT_CORE=<playwright-core 目录> 后重试。");
  process.exit(1);
}

export const playwright = pw;
export const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
