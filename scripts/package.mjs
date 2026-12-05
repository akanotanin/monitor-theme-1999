// 打主题包：dist/ + 清单 + 许可 → release/theme.tar.gz（hub 后台「上传主题」直接用这个）。
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

execFileSync(process.execPath, ["scripts/build.mjs"], { stdio: "inherit" });

const meta = JSON.parse(readFileSync("theme.json", "utf8"));
if (!/^[A-Za-z0-9_-]+$/.test(meta.short)) throw new Error(`theme.json 的 short 不合法：${meta.short}`);
for (const need of ["LICENSE", "THIRD-PARTY.md", "preview.png"]) {
  if (!existsSync(need)) throw new Error(`缺少 ${need}（预览图先跑 npm run preview-image）`);
}

rmSync("release", { recursive: true, force: true });
const staging = "release/staging";
mkdirSync(staging, { recursive: true });
const entries = ["theme.json", "LICENSE", "THIRD-PARTY.md", "preview.png", "dist"];
for (const entry of entries) cpSync(entry, `${staging}/${entry}`, { recursive: true });
execFileSync("tar", ["-czf", "release/theme.tar.gz", "-C", staging, ...entries], { stdio: "inherit" });

const listing = execFileSync("tar", ["-tzf", "release/theme.tar.gz"], { encoding: "utf8" }).trim().split(/\r?\n/);
for (const need of ["theme.json", "LICENSE", "THIRD-PARTY.md", "preview.png", "dist/index.html", "dist/assets/js/main.js"]) {
  if (!listing.includes(need)) throw new Error(`包内缺 ${need}`);
}

const versioned = `release/monitor-theme-${meta.short}-${meta.version}.tar.gz`;
cpSync("release/theme.tar.gz", versioned);
const digest = createHash("sha256").update(readFileSync("release/theme.tar.gz")).digest("hex");
// 写在发布名旁边很容易被人拿去对 theme.tar.gz 校验，而 release 上的 asset 名就是 theme.tar.gz —— 
// 校验文件里必须写 asset 真名，否则 sha256sum -c 必然 "FAILED open or read"。
writeFileSync(`${versioned}.sha256`, `${digest}  theme.tar.gz\n`);
console.log(`主题包：${versioned}（${(statSync(versioned).size / 1024).toFixed(0)} KB，${listing.length} 项）`);
console.log(`sha256：${digest}`);
