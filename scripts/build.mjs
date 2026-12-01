// 构建：纯静态主题，构建 = 复制 + 自检（HTML 引到的本地资源必须都在包里）。
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { readFileSync } from "node:fs";

const FILES = ["index.html", "favicon.svg", "theme.json"];
const DIRS = ["assets"];

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });

const missing = [];
for (const file of FILES) {
  if (!existsSync(file)) missing.push(file);
  else cpSync(file, `dist/${file}`, { recursive: true });
}
for (const dir of DIRS) {
  if (!existsSync(dir)) missing.push(dir);
  else cpSync(dir, `dist/${dir}`, { recursive: true });
}
if (missing.length) throw new Error(`构建缺少：\n  ${missing.join("\n  ")}`);

const html = readFileSync("index.html", "utf8");
for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  if (href.startsWith("http") || href.startsWith("/")) continue;
  if (!existsSync(`dist/${href}`)) throw new Error(`dist/ 里缺 ${href}（index.html 引用了它）`);
}
for (const file of [
  "dist/theme.json",
  "dist/assets/css/base.css",
  "dist/assets/css/nodes.css",
  "dist/assets/js/main.js",
  "dist/assets/fonts/jetbrains-mono-400.woff2",
]) {
  if (!existsSync(file)) throw new Error(`dist/ 里缺 ${file}`);
}

const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    entry.isDirectory() ? walk(path, out) : out.push(path);
  }
  return out;
};
const files = walk("dist");
const size = files.reduce((sum, f) => sum + statSync(f).size, 0);
console.log(`dist/：${files.length} 个文件，${(size / 1024).toFixed(0)} KB`);
