# Monitor 1999

**给极简探针（Monitor）做的一张 Windows 98 桌面。** 青色底、银色窗、海军蓝标题栏——
每台服务器是一扇小窗口，四条分段进度条一眼看清负载，点开是一张五个选项卡的属性对话框。

纯静态、零依赖、零 CDN，主题包 531 KB，`README` 里没有一处需要联网才能看懂的图。

[![license](https://img.shields.io/badge/license-MIT-1c1b18)](LICENSE)
[![version](https://img.shields.io/badge/version-2.0.1-0b2a6b)](https://github.com/akanotanin/monitor-theme-1999/releases)
[![dependencies](https://img.shields.io/badge/dependencies-0-2f7a3a)](#工程)
[![package](https://img.shields.io/badge/package-531%20KB-96650a)](https://github.com/akanotanin/monitor-theme-1999/releases/latest)

![Monitor 1999 桌面预览](preview.png)

## 目录

- [它是什么](#它是什么)
- [截图](#截图)
- [安装](#安装)
- [功能](#功能)
- [主题设置](#主题设置)
- [数据从哪来](#数据从哪来)
- [每天一次实时汇率](#每天一次实时汇率)
- [工程](#工程)
- [兼容性](#兼容性)
- [路线图](#路线图)
- [许可](#许可)

## 它是什么

极简探针（Monitor）的第三方主题，形态是一张桌面 + 一扇监控窗口：

- **窗口化的节点卡**：标题栏、状态灯、国家码，四条**分段式**进度条（一格一格填，不是平滑渐变），
  离线时整张卡片压暗并盖一枚歪着的 `OFFLINE 3m` 印章。
- **表格优先**：13 列密集列表，表头点一下就排序——机器一多，卡片就看不过来了。
- **属性对话框**：General / Performance / Latency / Network / Billing 五个选项卡，
  曲线是手写 canvas，不背图表库。
- **1999 的网页味**：页脚的访客计数器、`BEST VIEWED AT 1024×768`、88×31 徽章，
  以及一个可选的 CRT 扫描线开关。

## 截图

| 卡片视图 | 表格视图 |
| --- | --- |
| ![卡片](shots/v2-desktop-grid.png) | ![表格](shots/v2-desktop-table.png) |

| 详情 · 延迟曲线 | 详情 · 性能 |
| --- | --- |
| ![延迟](shots/v2-dialog-latency.png) | ![性能](shots/v2-dialog-perf.png) |

| 手机 | CRT |
| --- | --- |
| ![手机](shots/v2-mobile.png) | ![CRT](shots/v2-desktop-crt.png) |

## 安装

**方式一：上传主题包（推荐首次安装）**

1. 到 [Releases](https://github.com/akanotanin/monitor-theme-1999/releases/latest) 下载 `theme.tar.gz`；
2. Hub 后台 →「主题」→「上传主题」，选这个包；
3. 在主题列表里把 Monitor 1999 设为当前主题。

**方式二：从 GitHub 更新（已装过的情况）**

主题卡片上点「从 GitHub 更新」即可。Hub 会拉取最新 Release 的 `theme.tar.gz`。

> 从 2.0.0 升级到 2.0.1 时如果打开还是旧界面：2.0.0 的资源没有内容指纹，浏览器可能按
> `immutable` 缓存了旧 JS。2.0.1 起资源地址带 `?v=` 指纹，更新后自动换新；过渡期按一次
> `Ctrl/Cmd + Shift + R` 即可。

**方式三：从源码构建**

```bash
git clone https://github.com/akanotanin/monitor-theme-1999.git
cd monitor-theme-1999
npm run package          # → release/theme.tar.gz（附 sha256）
```

本仓库不需要 `npm install`：没有构建依赖，`scripts/` 用 Node 内置模块 + `tar` 完成打包。

## 功能

### 视图

- **卡片 / 表格**两套视图，访客的选择记在本机，站长可在后台设默认值；
- **分组筛选**：按 Hub 后台给节点设的分组切「全部 / 组名 / 未分组」，页头统计与成本口径一起跟着变；
- **搜索**（按名字 / 分组 / 系统 / 国家 / CPU）与**排序**（名称、状态、负载、CPU、内存、磁盘、流量、
  流量速率、到期时间），表格表头直接点；
- 键盘：`/` 搜索、`1`/`2` 切视图、`J`/`K` 上下选、`Enter` 打开详情、`Esc` 关闭、`F5` 刷新。

### 每张卡片

- 名称、分组、系统、国家码、状态灯；
- CPU / 内存 / 磁盘 / 本月流量四条分段进度条，75% 转琥珀、90% 转红；
- 实时上下行速率与累计流量；
- 三网延迟：按探测线路显示最新延迟（丢包 ≥5% 时才额外标出），线路名与排布可在后台配。

### 详情对话框

| 选项卡 | 内容 |
| --- | --- |
| General | 硬件（CPU 型号 / 核心 / 架构 / 虚拟化 / 内存 / 磁盘）、系统（OS / 内核 / Agent / Load / 进程 / 连接数）、节点备注 |
| Performance | CPU / 内存两张曲线，1H / 6H / 24H 切换，头部带当前值 |
| Latency | 每条探测线路一条曲线（超时点断线不连桥）+ NOW / MIN / AVG / P50 / P99 / 丢包统计 |
| Network | 实时上下行、本月与累计流量、TCP / UDP、吞吐双线图、计量口径 |
| Billing | 每月成本、剩余价值、到期印章，以及**这版用的是哪套汇率** |

对话框支持 `_`（折叠）/ `□`（放大）/ `✕`（关闭），`Esc` 关闭，打开时焦点锁在对话框内。

### 状态跑马灯

页头下方一条：**离线 / 7 天内到期 / 流量超 90%** 三档告警，各取前两台点名，多出来的写 `+N`；
没有告警时变绿底 `ALL SYSTEMS NOMINAL`。离线机器不参与流量告警——它们停在最后一次读数上，
报出来是假警报。

### 1999 的彩蛋

- 页脚访客计数器（真的每次访问 +1，存本机）；
- 四枚 88×31 徽章：HTML 4.01 / CSS 2.0 / Netscape NOW! / MONITOR INSIDE；
- CRT 扫描线 + 暗角，默认关，访客可在工具条自己开，站长可设默认值；
- 动画遵循 `prefers-reduced-motion`。

## 主题设置

Hub 后台「主题 → 主题设置」，改完对访客立即生效。

| 分组 | 键 | 默认 | 说明 |
| --- | --- | --- | --- |
| 外观 | `accentColor` | `navy` | 标题栏配色：navy / teal / red / green / plum |
| | `crtEffect` | 关 | 整页扫描线 + 暗角（访客仍可自己开关） |
| 卡片与视图 | `defaultViewMode` | `grid` | 访客首次打开的视图：grid / table |
| | `showTicker` | 开 | 页头下方的告警跑马灯 |
| | `showNodePing` | 开 | 卡片底部显示三网延迟 |
| | `cardPingLines` | 空 | 卡片显示哪几条探测线路（每行一个名字，留空＝有数据的前 3 条） |
| | `cardPingLayout` | `columns` | 延迟排布：columns 三列 / rows 每条一行 |
| 成本 | `showCostMonthCard` | 开 | 状态栏的每月成本 |
| | `showCostCard` | 开 | 状态栏的剩余价值 |
| | `costCurrency` | `CNY` | 结算货币：CNY / USD / EUR / GBP / JPY |
| | `costRates` | 空 | 手动汇率表，每行 `货币=汇率`（例 `USD=7.2`），优先级最高 |
| | `ratesAuto` | 开 | 每天自动取一次实时汇率（见下节） |
| | `ratesUrl` | 空 | 自定义汇率接口地址，留空用内置 ECB 接口 |
| 运行 | `dataUpdateInterval` | `3` | 实时数据刷新间隔（秒，建议 2–10） |

## 数据从哪来

主题只读 Hub 的公开接口，全部同源、GET、无凭据：

| 接口 | 用途 | 频率 |
| --- | --- | --- |
| `GET /api/nodes` | 节点列表与实时指标 | 每 `dataUpdateInterval` 秒；页面切后台时暂停 |
| `GET /api/nodes/:id/metrics?series=metrics` | 资源历史曲线 | 打开详情时按窗口取一次 |
| `GET /api/nodes/:id/metrics?series=ping` | 延迟曲线 | 同上 |
| `GET /api/me` | 站名、历史保留天数 | 启动时一次 |
| `GET /api/themes/1999/config` | 主题设置 | 启动时一次（取不到用默认值） |

几条口径：

- **历史窗口跟着 Hub 的保留天数**（`/api/me` 的 `history_days`），老 Hub 没有该字段时按 7 天；
- **离线时长用 `last_seen_ago`**（Hub 的时钟），不拿访客浏览器的钟去减；
- **流量按 `traffic_base` 换算**（1 GB = 1000 还是 1024 MB），与商家后台的口径一致；
- **拿到什么画什么**：没有历史就写 `NO HISTORY`，不拿 0 画一条贴底的假线；
- 节点名、系统、备注等 agent 上报的字符串一律按**纯文本**渲染。

## 每天一次实时汇率

成本卡片要跨币种折算，内置汇率会过时。主题是纯静态包、没有后端，所以这条链路设计成
**访客浏览器每人每天一次**：

1. **按需**：只有站点里存在「非结算货币」的节点时才发请求——纯 CNY 的站点一次都不联网；
2. **缓存 24 小时**：取到存 `localStorage`（键 `1999:fx`），过期先用旧值渲染、后台再换；
3. **三层优先级**：后台 `costRates` 手填 > 每日接口 > 内置快照（2026-06-01），
   Billing 选项卡的小字会写明这版用的是哪套；
4. **失败静默**：离线、CSP 拦截、接口改版、跨境不通，一律回落内置快照，页面照常显示。

默认接口是 ECB 参考汇率（Frankfurter，无 key、带 CORS）。
接口形状：`{"base":"CNY","date":"2026-12-01","rates":{"USD":0.1389}}`（1 CNY 兑多少外币，
主题取倒数存成「1 外币 = 多少 CNY」）。

> 中国大陆访问 ECB 不一定稳，推荐在 `ratesUrl` 填一个**同源反代**（Nginx / Cloudflare Worker），
> 顺带把结果缓存 24 小时——这样全站访客共用一份，也不用每人每天各打一次外部接口。

## 工程

| | |
| --- | --- |
| 运行时依赖 | **0**（无 React、无图表库、无 CDN） |
| JS | 11 个 ES module，约 76 KB（gzip ≈ 29 KB） |
| CSS | 约 32 KB（gzip ≈ 7.9 KB） |
| 字体 | JetBrains Mono 400 / 500，两档共 182 KB（OFL） |
| 首屏 | HTML 3.4 KB + CSS + JS，无阻塞脚本；图表按需画 |
| 主题包 | 531 KB（含 `preview.png`），29 项，附 sha256 |
| 浏览器 | 支持 ES modules、canvas、`AbortController` 的现代浏览器 |

**用到的命令**

```bash
npm run preview        # 先构建 dist/，再起本地桩 hub（含演示数据与桩汇率接口）：http://127.0.0.1:5199
npm run shot           # 用本机 Chrome 重拍 shots/ 里的截图
npm run preview-image  # 生成 preview.png（主题卡片缩略图）
npm run package        # 构建 dist/ 并打包 release/theme.tar.gz + sha256
```

**目录**

```
src/index.html          桌面 + 窗口外壳（构建时复制到 dist/index.html）
src/assets/css/         base.css（桌面/窗口/菜单/工具条/页脚）+ nodes.css（卡片/表格/对话框）
src/assets/js/main.js   状态、轮询、视图、菜单、跑马灯、汇率调度、快捷键
src/assets/js/lib/      api / format / money / fx / node / dom（纯函数）
src/assets/js/view/     grid / table / dialog / charts（手写 canvas）
src/assets/fonts/       JetBrains Mono（子集见 THIRD-PARTY.md）
theme.json              主题清单与 14 项设置（根目录，构建时一并进 dist/）
tools/                  本地桩 hub、截图、预览图（不打进主题包）
scripts/build.mjs       dist/ = 复制 + 自检
scripts/package.mjs     theme.tar.gz + sha256
data/nodes.json         演示数据（48 台，6 个分组）
```

**设计上的几个决定**

- 实时数据在 DOM 上**打补丁**而不是整块重渲染：只有值变了的节点会改文本/宽度，卡片不重建，
  进度条的过渡不会每次从头播；
- **资源带内容指纹**：构建时给 `index.html` / CSS `url()` / JS `import` 里的每个本地资源加 `?v=<构建指纹>`。
  hub 对 `dist/assets/` 下的一切回 `immutable` 缓存一年，文件名不变的话老访客会一直跑旧 JS——指纹一换，地址就换；
- 图表是 8 KB 的手写 canvas，Y 轴刻度按 4 等分取整（不出现 `188ms` 这种刻度）；
- 窗口边框用两个 box-shadow 变量（`--bevel-out` / `--bevel-in`）做出 Win98 的 3D 斜面，
  再叠一层硬阴影当桌面投影；没有一张贴图。

## 兼容性

- **Hub 1.4.1+**：完整支持（历史窗口、站点图标、纯文本渲染、后台暂停轮询）；
- **Hub 1.6+**：额外支持 `traffic_base` 千进制换算；
- **更老的 Hub**：能跑，但缺字段的部分会降级——延迟曲线可能为空、历史只有 7 天；
- 站点若配置了 CSP，需要允许 `connect-src` 到汇率接口（或把 `ratesUrl` 换成同源地址）。

## 路线图

- [ ] 延迟数据改批量接口 / 只取视口内，减少每台一次的请求；
- [ ] 详情页深链可读（现在是 `#/node/<id>` 只写不读，刷新不会自动打开）；
- [ ] 纯函数补 `node:test`，加三个视口的布局快照；
- [ ] 对比度、`aria-live` 刷新播报、200% 缩放的可访问性审计；
- [ ] zh/en 文案表；
- [ ] 构建时预压缩（br / gzip）。

## 许可

MIT · © 2026 [akanotanin](https://github.com/akanotanin)。字体许可见 [THIRD-PARTY.md](THIRD-PARTY.md)。
