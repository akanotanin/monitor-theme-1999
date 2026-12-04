// 生成主题预览图 preview.png ——「角色 + 主题名」封面（面板主题卡片上那张）。
//
// 用法：node tools/preview-cover.mjs [输出路径] [形态]
//   node tools/preview-cover.mjs                 # 默认 win：青色桌面 + 一扇 Win98 窗口，角色站在右侧
//   node tools/preview-cover.mjs shots/x.png pure   # 纯桌面版（无窗口框）
//   调试：NOMASCOT=1 只出文字层 / NOTEXT=1 只出角色层（给 tools/measure_gap.py 量空档用）
//
// 为什么是「角色 + 主题名」而不是直接拍站点：
//   面板卡片上只有约 300px 宽，缩到那个尺寸还认得出的只有大字和角色；站点截图里的数字会糊成噪点。
//
// 配色全部取自 src/assets/css/base.css 的 :root（不许另造色）：
//   --desktop #0b6a6a · --face #d8d4cc · --paper #fcfbf7 · --title #0b2a6b
//   --hi #ffffff · --hi-2 #f1eee7 · --lo #918d85 · --dark #1c1b18
//   --ink #17160f · --ink-dim #5f5b52 · --ink-faint #8a857a
//
// 尺寸 1440×810 CSS @ DPR 2 = 2880×1620，与其它主题的封面同机位。
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const OUT = process.argv[2] || process.env.PREVIEW_OUT || 'preview.png'
const FORM = process.argv[3] || 'win'
const W = 1440, H = 810, DPR = 2
const MASCOT = 'preview-src/mascot.png'
const MONO400 = 'src/assets/fonts/jetbrains-mono-400.woff2'
const MONO500 = 'src/assets/fonts/jetbrains-mono-500.woff2'

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => existsSync(p)) || 'chrome'

if (!existsSync(MASCOT)) throw new Error(`缺少 ${MASCOT}（角色图，tools/mascot-cutout.py 从白底/格子底原图抠）`)

// 角色图 1413×1520（宽高比 0.930，双臂平举把宽度撑满），贴画布右下角。
// ch = 角色贴在画布上的 CSS 高；right / bottom 是贴边量（负值 = 出血）。
// ★角色左右两侧是张开的双臂与发梢，**不能出血**：输过一版 right:-46，右侧头发被画布切掉。
//   现行口径：头顶留 ≥40、右边留 ≥20，只有底部（源图里腿本来就被切断）允许压出画布。
// 调试可临时用环境变量覆盖：MCH / MRIGHT / MBOTTOM / WWIN / WLEFT
const M = {
  ch: Number(process.env.MCH || 762),
  right: Number(process.env.MRIGHT ?? 26),
  bottom: Number(process.env.MBOTTOM ?? -8),
}
// 窗口：左缘 78，宽 558；里头是 kicker / 1999 / 副标题 / 状态栏
const WIN = { left: Number(process.env.WLEFT || 78), width: Number(process.env.WWIN || 558) }

const uri = (f, mime) => `data:${mime};base64,${readFileSync(f).toString('base64')}`
const font = (f) => `@font-face{font-family:"JBM";font-style:normal;font-weight:400 700;src:url(${uri(f, 'font/woff2')}) format("woff2")}`

const head = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
${font(MONO400)}${font(MONO500)}
:root{
  --desktop:#0b6a6a;--face:#d8d4cc;--paper:#fcfbf7;--title:#0b2a6b;--title-2:#7aa8d6;
  --hi:#ffffff;--hi-2:#f1eee7;--lo:#918d85;--dark:#1c1b18;
  --ink:#17160f;--ink-dim:#5f5b52;--ink-faint:#8a857a;--ok:#2f7a3a;
  --bevel-out:inset -1px -1px 0 var(--dark),inset 1px 1px 0 var(--hi),inset -2px -2px 0 var(--lo),inset 2px 2px 0 var(--hi-2);
  --bevel-in:inset 1px 1px 0 var(--dark),inset -1px -1px 0 var(--hi),inset 2px 2px 0 var(--lo),inset -2px -2px 0 var(--hi-2);
  --ui:Tahoma,"MS Sans Serif","Segoe UI",system-ui,sans-serif;
  --mono:"JBM",ui-monospace,"Cascadia Mono",monospace;
}
*{box-sizing:border-box;margin:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:var(--desktop);color:var(--ink);
  font-family:var(--ui);-webkit-font-smoothing:antialiased}
body{position:relative}
/* 桌面：1999 的青底 + 极淡的棋盘网点，纯色在缩略图上会显脏 */
.desk{position:absolute;inset:0;background-image:
  linear-gradient(45deg,rgba(255,255,255,.028) 25%,transparent 25%,transparent 75%,rgba(255,255,255,.028) 75%),
  linear-gradient(45deg,rgba(255,255,255,.028) 25%,transparent 25%,transparent 75%,rgba(255,255,255,.028) 75%);
  background-size:16px 16px;background-position:0 0,8px 8px}
.mascot{position:absolute;right:${M.right}px;bottom:${M.bottom}px;height:${M.ch}px;
  filter:drop-shadow(7px 6px 0 rgba(11,42,107,.30))}
.win{position:absolute;left:${WIN.left}px;top:50%;transform:translateY(-50%);width:${WIN.width}px;
  background:var(--face);border:1px solid var(--dark);box-shadow:var(--bevel-out),9px 9px 0 rgba(6,32,32,.34)}
.titlebar{display:flex;align-items:center;gap:8px;height:34px;padding:0 5px 0 6px;
  background:linear-gradient(95deg,var(--title) 0%,var(--title) 46%,var(--title-2) 100%);color:#fff}
.tb-icon{width:20px;height:20px;display:grid;place-items:center;font-size:11px;background:var(--face);
  color:var(--dark);border:1px solid var(--dark);box-shadow:inset 1px 1px 0 var(--hi),inset -1px -1px 0 var(--lo)}
.tb-title{font-weight:700;font-size:15px;letter-spacing:.04em}
.tb-sep{opacity:.65;font-size:14px}
.tb-site{font-size:14px;opacity:.94}
.tb-sp{flex:1}
.tb-btn{width:22px;height:20px;display:grid;place-items:center;font:700 11px/1 var(--ui);
  background:var(--face);color:var(--dark);border:1px solid var(--dark);
  box-shadow:inset 1px 1px 0 var(--hi),inset -1px -1px 0 var(--lo)}
.body{background:var(--paper);padding:40px 38px 34px}
.kicker{font:500 14px var(--mono);letter-spacing:.34em;text-transform:uppercase;color:var(--ink-faint)}
h1{font:700 210px/0.86 var(--ui);letter-spacing:-.028em;color:var(--title);margin-top:14px}
.sub{font-size:23px;line-height:1.45;color:var(--ink-dim);margin-top:22px}
.statusbar{display:grid;grid-template-columns:1.2fr 1fr 1.1fr;gap:2px;padding:2px;background:var(--face);border-top:1px solid var(--hi)}
.statusbar>div{height:22px;display:flex;align-items:center;padding:0 8px;background:var(--face);
  box-shadow:var(--bevel-in);font:400 11px var(--mono);color:var(--ink-dim);letter-spacing:.04em;white-space:nowrap;overflow:hidden}
.lamp{width:9px;height:9px;border:1px solid var(--dark);background:var(--ok);margin-right:7px;
  box-shadow:inset 1px 1px 0 rgba(255,255,255,.6)}
</style></head><body>`

const copy = () => `<div class="win">
  <div class="titlebar">
    <span class="tb-icon">◆</span>
    <span class="tb-title">Monitor 1999</span><span class="tb-sep">—</span><span class="tb-site">preview</span>
    <span class="tb-sp"></span>
    <span class="tb-btn">_</span><span class="tb-btn">□</span><span class="tb-btn">✕</span>
  </div>
  <div class="body">
    <div class="kicker">Monitor Theme</div>
    <h1>1999</h1>
    <div class="sub">极简探针（Monitor）的 1999 桌面主题：<br>Windows 98 窗口、表格优先、状态跑马灯。</div>
  </div>
  <div class="statusbar">
    <div><i class="lamp"></i>ALL SYSTEMS NOMINAL</div>
    <div>BEST VIEWED 1024×768</div>
    <div>NO CDN · 0 DEPENDENCY</div>
  </div>
</div>`

const mascot = () => `<img class="mascot" src="${uri(MASCOT, 'image/png')}">`

const showMascot = process.env.NOMASCOT !== '1'
const showCopy = process.env.NOTEXT !== '1'

let html
if (FORM === 'win') {
  html = `${head}<div class="desk"></div>
${showMascot ? mascot() : ''}
${showCopy ? copy() : ''}
</body></html>`
} else if (FORM === 'pure') {
  html = `${head}<div class="desk"></div>
${showMascot ? mascot() : ''}
<style>
.copy{position:absolute;left:104px;top:50%;transform:translateY(-50%)}
.copy .kicker{color:rgba(255,255,255,.62)}
.copy h1{color:#fff;font-size:250px;text-shadow:8px 8px 0 rgba(6,32,32,.42)}
.copy .sub{color:rgba(255,255,255,.86)}
</style>
${showCopy ? `<div class="copy"><div class="kicker">Monitor Theme</div><h1>1999</h1>
<div class="sub">极简探针（Monitor）的 1999 桌面主题</div></div>` : ''}
</body></html>`
} else {
  throw new Error(`未知形态 ${FORM}（可选：win / pure）`)
}

const dir = mkdtempSync(join(tmpdir(), 'preview-1999-'))
const page = join(dir, 'cover.html')
writeFileSync(page, html)
execFileSync(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--force-device-scale-factor=${DPR}`, `--window-size=${W},${H}`,
  `--user-data-dir=${join(dir, 'prof')}`, `--screenshot=${resolve(OUT)}`, `file:///${page}`,
], { stdio: 'pipe' })

const buf = readFileSync(OUT)
const size = `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`
if (size !== `${W * DPR}x${H * DPR}`) throw new Error(`输出尺寸 ${size}，应为 ${W * DPR}x${H * DPR}`)
if (buf.length < 20000) throw new Error(`输出只有 ${buf.length} 字节，像是空白页`)
console.log(`${OUT}  ${size}  ${(buf.length / 1024).toFixed(0)}KB  形态=${FORM}`)
