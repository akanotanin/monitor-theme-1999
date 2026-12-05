// 构建：src/ → dist/，加内容指纹，最后自检。
//
// 仓库布局与官方主题一致：源码在 src/，theme.json 在根目录；dist/ 是构建产物，不进仓库。
//
// 为什么每个本地资源都要带 `?v=<构建指纹>`：hub 把 `dist/assets/` 下的一切当作
// 「名字里带内容哈希的不可变资源」，回 `public, max-age=31536000, immutable`。
// 文件名不变的话，老访客的浏览器一年都不会重新取——主题更新了，他们还在跑旧 JS。
// 所以这里在构建时把 index.html 的引用、CSS 的 url()、JS 的 import 一律改成带指纹的地址。
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";

const SRC = "src";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });

const missing = [];
for (const [from, to] of [
  [`${SRC}/index.html`, "dist/index.html"],
  [`${SRC}/favicon.svg`, "dist/favicon.svg"],
  ["theme.json", "dist/theme.json"],
]) {
  if (!existsSync(from)) missing.push(from);
  else cpSync(from, to);
}
if (!existsSync(`${SRC}/assets`)) missing.push(`${SRC}/assets`);
else cpSync(`${SRC}/assets`, "dist/assets", { recursive: true });
if (missing.length) throw new Error(`构建缺少：\n  ${missing.join("\n  ")}`);

// 自检放在改写之前：此时引用还是磁盘上的真实路径。
const html = readFileSync(`${SRC}/index.html`, "utf8");
for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  if (href.startsWith("http") || href.startsWith("/") || href.startsWith("data:")) continue;
  if (!existsSync(`dist/${href}`)) throw new Error(`dist/ 里缺 ${href}（src/index.html 引用了它）`);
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

// 版本号的单一来源是 theme.json：源码里写 __THEME_VERSION__，构建时替换。
// 否则 main.js 的 VERSION 常量会和 theme.json 脱节，「关于」里显示上一版。
const meta = JSON.parse(readFileSync("theme.json", "utf8"));
for (const file of walk("dist").filter((f) => f.endsWith(".js"))) {
  const text = readFileSync(file, "utf8");
  if (text.includes("__THEME_VERSION__")) writeFileSync(file, text.replaceAll("__THEME_VERSION__", meta.version));
}
for (const file of walk("dist").filter((f) => f.endsWith(".js"))) {
  if (readFileSync(file, "utf8").includes("__THEME_VERSION__")) throw new Error(`${file} 里还留着 __THEME_VERSION__`);
}

// 指纹取所有产物内容的 SHA-256 前 10 位：任何一个文件变了，全站 URL 一起换。
const digest = createHash("sha256");
for (const file of walk("dist").sort()) digest.update(file).update(readFileSync(file));
const stamp = digest.digest("hex").slice(0, 10);

const isLocal = (spec) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(spec);
const versioned = (spec) => (spec.includes("?") ? `${spec}&v=${stamp}` : `${spec}?v=${stamp}`);

// index.html：src / href
writeFileSync("dist/index.html", readFileSync("dist/index.html", "utf8").replace(
  /(\b(?:src|href))="([^"]+)"/g,
  (whole, attr, spec) => (isLocal(spec) ? `${attr}="${versioned(spec)}"` : whole),
));

// CSS：url(...)
for (const file of walk("dist").filter((f) => f.endsWith(".css"))) {
  writeFileSync(file, readFileSync(file, "utf8").replace(
    /url\(\s*(['"]?)([^'")]+)\1\s*\)/g,
    (whole, quote, spec) => (isLocal(spec) ? `url(${quote}${versioned(spec)}${quote})` : whole),
  ));
}

// JS：ES module 的 import / export ... from
for (const file of walk("dist").filter((f) => f.endsWith(".js"))) {
  writeFileSync(file, readFileSync(file, "utf8").replace(
    /(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.[^"']+)\2/g,
    (whole, head, quote, spec) => `${head}${quote}${versioned(spec)}${quote}`,
  ));
}

// 命中检查：改写后的每个本地地址，去掉 ?v= 之后必须真实存在。
for (const [, spec] of readFileSync("dist/index.html", "utf8").matchAll(/(?:href|src)="([^"]+\?v=[^"]+)"/g)) {
  if (!existsSync(`dist/${spec.split("?")[0]}`)) throw new Error(`指纹化后找不到 ${spec}`);
}

const files = walk("dist");
const size = files.reduce((sum, f) => sum + statSync(f).size, 0);
console.log(`dist/：${files.length} 个文件，${(size / 1024).toFixed(0)} KB，资源指纹 ${stamp}`);
