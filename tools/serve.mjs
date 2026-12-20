// 本地桩 hub：静态伺服主题 + 伪造极简探针（Monitor）的公开接口。
//
// 用法：node tools/serve.mjs [端口=5199]
//   /api/nodes                        节点列表（带抖动，看起来是活的）
//   /api/me                           站点名 / history_days
//   /api/themes/1999/config           主题设置（默认值，可被 data/config.json 覆盖）
//   /api/nodes/:id/metrics?series=…   历史曲线 / 三网延迟
//
// 只为了让设计稿在没有任何真实 hub 的情况下能跑、能截图，不是 hub 的替代品。
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'

const PORT = Number(process.argv[2] || 5199)
const ROOT = process.cwd()
// 只伺服构建产物：npm run preview 会先跑一遍 build。
const DIST = join(ROOT, 'dist')
if (!existsSync(join(DIST, 'index.html'))) {
  console.error('没有 dist/：先跑 npm run build（npm run preview 会自动构建）')
  process.exit(1)
}
const NODES = JSON.parse(readFileSync(join(ROOT, 'data/nodes.json'), 'utf8')).nodes

const CONFIG = existsSync(join(ROOT, 'data/config.json'))
  ? JSON.parse(readFileSync(join(ROOT, 'data/config.json'), 'utf8'))
  : { accentColor: 'navy', defaultViewMode: 'grid', showNodePing: true, cardPingLines: '', cardPingLayout: 'columns',
      showCostMonthCard: true, showCostCard: true, costCurrency: 'CNY', costRates: '',
      ratesAuto: true, ratesUrl: '/__fx', dataUpdateInterval: 3,
      showTicker: true, crtEffect: false, density: 'comfortable' }

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8',
}

/* 一个确定性的伪随机：同一个节点、同一个点，刷新多次画出来的线一样。 */
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const round = (v, d = 0) => Number(v.toFixed(d))

/** 每个节点一条基础曲线：日周期 + 慢漂移 + 偶发尖峰。 */
function cpuAt(id, ts, base) {
  const hour = (ts / 3_600_000) % 24
  const daily = Math.sin(((hour - 3) / 24) * Math.PI * 2) * 0.5 + 0.5
  const drift = Math.sin(ts / 5_400_000 + id) * 0.12
  const spike = hash(id * 97 + Math.floor(ts / 600_000)) > 0.94 ? 22 : 0
  return clamp(base * (0.55 + daily * 0.55) + drift * 30 + spike, 1, 99)
}

function history(id, hours, points) {
  const node = NODES.find((n) => n.id === id)
  if (!node) return null
  const now = Date.now()
  const span = hours * 3_600_000
  const out = []
  for (let i = points - 1; i >= 0; i--) {
    const ts = now - (i * span) / (points - 1)
    const cpu = round(cpuAt(id, ts, node.metrics?.cpu ?? 30), 1)
    const mem = clamp((node.metrics?.mem_total ? (node.metrics.mem_used / node.metrics.mem_total) * 100 : 45)
      + Math.sin(ts / 7_200_000 + id) * 4 + (hash(id * 31 + i) - 0.5) * 3, 1, 99)
    out.push({
      ts,
      cpu,
      mem_used: round((node.metrics?.mem_total ?? 1e9) * (mem / 100)),
      disk_used: node.metrics?.disk_used ?? 1e10,
      net_rx: round(Math.max(0, (node.metrics?.net_rx ?? 1e6) * (0.4 + Math.abs(Math.sin(ts / 3_600_000 + id)) * 1.6))),
      net_tx: round(Math.max(0, (node.metrics?.net_tx ?? 1e5) * (0.4 + Math.abs(Math.cos(ts / 4_200_000 + id)) * 1.5))),
      tcp: Math.round(30 + hash(id + i) * 220),
      udp: Math.round(2 + hash(id * 7 + i) * 12),
      procs: 180 + Math.round(hash(id * 13 + i) * 160),
    })
  }
  return out
}

function pingSeries(id, hours, points) {
  const now = Date.now()
  const span = hours * 3_600_000
  const names = { 1: '电信', 2: '联通', 3: '移动' }
  const ping = []
  const loss = {}
  for (const task of [1, 2, 3]) {
    let lost = 0
    for (let i = points - 1; i >= 0; i--) {
      const ts = now - (i * span) / (points - 1)
      const timeout = hash(id * 13 + task * 7 + i) > 0.975
      if (timeout) lost++
      const base = 12 + task * 18 + id % 9
      // 偶发尖峰：延迟曲线要能看出「抖了一下」，全是一条波浪线不像真的
      const spike = hash(id * 5 + task * 31 + i) > 0.94 ? 40 + hash(id + i) * 70 : 0
      const lat = timeout ? null : round(base + Math.abs(Math.sin(ts / 900_000 + task)) * 26 + (hash(id + i * task) - 0.5) * 14 + spike, 1)
      ping.push({ task_id: task, ts, latency: lat, band: timeout ? undefined : [round(lat - 2, 1), round(lat + 3, 1)], loss: timeout ? 100 : 0 })
    }
    loss[String(task)] = round((lost / points) * 100, 1)
  }
  const last = (task) => [...ping].reverse().find((p) => p.task_id === task && p.latency !== null)?.latency ?? null
  return { ping, probes: names, loss, latest: { 1: last(1), 2: last(2), 3: last(3) } }
}

/** 实时抖动：每来一次请求，活着的节点数值挪一点。 */
function liveNodes() {
  const t = Date.now() / 1000
  return NODES.map((n) => {
    if (!n.online || !n.metrics) return n
    const m = n.metrics
    const cpu = clamp(round(cpuAt(n.id, Date.now(), m.cpu) + (hash(n.id + Math.floor(t / 3)) - 0.5) * 5, 1), 1, 99)
    const mem = clamp(round(m.mem_used * (1 + Math.sin(t / 40 + n.id) * 0.004)), 0, m.mem_total)
    const rx = Math.max(0, Math.round(m.net_rx * (0.55 + Math.abs(Math.sin(t / 23 + n.id)) * 0.9)))
    const tx = Math.max(0, Math.round(m.net_tx * (0.55 + Math.abs(Math.cos(t / 19 + n.id * 2)) * 0.9)))
    return {
      ...n,
      last_seen_ago: 0,
      metrics: {
        ...m, cpu, mem_used: mem, net_rx: rx, net_tx: tx,
        total_rx: m.total_rx + Math.round(t * 1000) * 0, month_rx: m.month_rx, total_tx: m.total_tx, month_tx: m.month_tx,
        tcp: Math.max(0, Math.round((m.tcp ?? 60) + Math.sin(t / 9 + n.id) * 18)),
        udp: Math.max(0, Math.round((m.udp ?? 4) + Math.cos(t / 11 + n.id) * 3)),
        procs: m.procs ?? 200,
      },
    }
  })
}

const server = createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
  const path = url.pathname
  const json = (code, body) => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }

  if (path === '/api/nodes') return json(200, { nodes: liveNodes() })
  if (path === '/api/me') return json(200, { site_name: '1999 LAB', history_days: 14, logged_in: false })
  // 桩汇率接口：形状与 Frankfurter 一致（base=CNY，值为 1 CNY 兑多少外币），日期取今天。
  // 本地预览时主题设置里的 ratesUrl 指向它，于是「每日汇率」那条链路在离线环境也能跑通。
  if (path === '/__fx') return json(200, {
    base: 'CNY',
    date: new Date().toISOString().slice(0, 10),
    source: 'ECB (mock)',
    rates: {
      USD: 0.14927, EUR: 0.13938, GBP: 0.11663, JPY: 24.126, HKD: 1.1702, TWD: 4.9418, SGD: 0.19429,
      AUD: 0.23145, CAD: 0.21546, RUB: 12.4232, KRW: 200.74, THB: 5.0974, PLN: 0.61945, CHF: 0.1296,
      BRL: 0.84926, NZD: 0.27896, INR: 13.7672, AED: 0.54819, SEK: 1.5763, MYR: 0.62413, PHP: 9.5748,
      TRY: 7.6692, ZAR: 2.6412,
    },
  })
  if (path.startsWith('/api/themes/') && path.endsWith('/config')) return json(200, CONFIG)
  const metrics = path.match(/^\/api\/nodes\/(\d+)\/metrics$/)
  if (metrics) {
    const id = Number(metrics[1])
    const hours = Number(url.searchParams.get('hours') || 1)
    const points = Math.min(800, Number(url.searchParams.get('points') || 60))
    const series = url.searchParams.get('series') || 'metrics'
    if (series === 'ping') return json(200, pingSeries(id, hours, Math.min(240, points)))
    return json(200, { metrics: history(id, hours, points) })
  }
  if (path === '/__quit') { res.end('bye'); setTimeout(() => process.exit(0), 50); return }

  // 静态：把 / 映射到 index.html
  let file = join(DIST, normalize(path === '/' ? '/index.html' : path))
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end() }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!existsSync(file)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('404 ' + path) }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' })
  res.end(readFileSync(file))
})

server.listen(PORT, '127.0.0.1', () => console.log(`1999 v2 prototype → http://127.0.0.1:${PORT}`))
