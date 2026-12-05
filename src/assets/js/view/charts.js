/** 手写的 canvas 折线图：没有图表库，首屏 0 KB 的代价。
 * 只画「网格 + 折线 / 面积 + 坐标标注」，正好够主题用。 */

const GRID = "#dcd8ce";
const AXIS = "#8a857a";

export function niceMax(value) {
  if (!Number.isFinite(value) || value <= 0) return 10;
  const steps = [10, 20, 25, 50, 100, 200, 250, 500, 1000];
  for (const s of steps) if (value <= s) return s;
  const pow = Math.pow(10, Math.floor(Math.log10(value)));
  return Math.ceil(value / pow) * pow;
}

/**
 * 让 Y 轴四格都落在整数上：返回一个能被 `ticks` 整除的上限。
 * 188ms / 63ms 这种刻度是「上限 250 ÷ 4」来的，看着像 bug —— 这里换成 240/180/120/60/0。
 */
export function niceAxis(value, ticks = 4) {
  if (!Number.isFinite(value) || value <= 0) return ticks * 5;
  const raw = value / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => norm <= s + 1e-9) ?? 10;
  return step * mag * ticks;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{points: {ts:number, v:number|null}[], color: string, fill?: string}[]} series
 * @param {{yMax?: number, yFormat?: (n:number)=>string, xFormat?: (ts:number)=>string}} opts
 */
export function drawChart(canvas, series, opts = {}) {
  const ctx = canvas.getContext("2d");
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  const left = 42;
  const right = 7;
  const top = 7;
  const bottom = 17;
  const w = width - left - right;
  const h = height - top - bottom;

  const all = series.flatMap((s) => s.points);
  const values = all.map((p) => p.v).filter((v) => Number.isFinite(v));
  if (!values.length) {
    ctx.fillStyle = AXIS;
    ctx.font = "9px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText("NO HISTORY", width / 2, height / 2);
    return;
  }
  const t0 = Math.min(...all.map((p) => p.ts));
  const t1 = Math.max(...all.map((p) => p.ts));
  const yMax = opts.yMax ?? niceMax(Math.max(...values) * 1.15);
  const x = (ts) => left + ((ts - t0) / Math.max(1, t1 - t0)) * w;
  const y = (v) => top + h - (v / yMax) * h;

  ctx.font = "8.5px 'JetBrains Mono', monospace";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const gy = top + (h * i) / 4;
    ctx.strokeStyle = GRID;
    ctx.setLineDash([1, 3]);
    ctx.beginPath();
    ctx.moveTo(left, gy + 0.5);
    ctx.lineTo(left + w, gy + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = AXIS;
    ctx.textAlign = "right";
    const label = opts.yFormat ? opts.yFormat(yMax * (1 - i / 4)) : String(Math.round(yMax * (1 - i / 4)));
    ctx.fillText(label, left - 5, gy);
  }

  ctx.textBaseline = "top";
  const ticks = 4;
  const marks = [];
  for (let i = 0; i <= ticks; i++) {
    const ts = t0 + ((t1 - t0) * i) / ticks;
    const label = opts.xFormat ? opts.xFormat(ts) : "";
    if (label) marks.push({ i, ts, label });
  }
  // 首末刻度贴边（居中会让首个标签压住 y 轴数字、末个被 canvas 边缘裁掉半截）；
  // 中间居中。窄屏上「月/日 时:分」五个排不下，就隔一个画，首末始终保留。
  const box = (m) => {
    const tw = ctx.measureText(m.label).width;
    if (m.i === 0) return [left, left + tw];
    if (m.i === ticks) return [left + w - tw, left + w];
    const mid = x(m.ts);
    return [mid - tw / 2, mid + tw / 2];
  };
  const fits = (set) => {
    let prev = -Infinity;
    for (const m of set) {
      const [a, b] = box(m);
      if (a < 0 || b > width || a < prev + 3) return false;
      prev = b;
    }
    return set.length > 0;
  };
  const span = t1 - t0;
  const showOne = span <= 0; // 只有一个采样（或全部同刻）时，前后各画一个时间会凭空造出一段跨度。
  const shown = showOne
    ? marks.slice(0, 1)
    : [marks, marks.filter((m) => m.i % 2 === 0), marks.filter((m) => m.i === 0 || m.i === ticks)]
      .find(fits) ?? marks.slice(0, 1);
  for (const m of shown) {
    const [a, b] = box(m);
    ctx.fillStyle = AXIS;
    const text = m.label;
    if (showOne) {
      ctx.textAlign = "center";
      ctx.fillText(text, left + w / 2, top + h + 5);
    } else if (m.i === 0) {
      ctx.textAlign = "left";
      ctx.fillText(text, a, top + h + 5);
    } else if (m.i === ticks) {
      ctx.textAlign = "right";
      ctx.fillText(text, b, top + h + 5);
    } else {
      ctx.textAlign = "center";
      ctx.fillText(text, (a + b) / 2, top + h + 5);
    }
  }

  for (const s of series) {
    const pts = s.points;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = s.color;
    ctx.lineJoin = "round";
    ctx.beginPath();
    let open = false;
    for (const p of pts) {
      if (!Number.isFinite(p.v)) {
        open = false;
        continue;
      }
      const px = x(p.ts);
      const py = y(p.v);
      if (!open) {
        ctx.moveTo(px, py);
        open = true;
      } else ctx.lineTo(px, py);
    }
    ctx.stroke();

    if (s.fill) {
      ctx.fillStyle = s.fill;
      for (const run of runs(pts)) {
        ctx.beginPath();
        run.forEach((p, i) => (i ? ctx.lineTo(x(p.ts), y(p.v)) : ctx.moveTo(x(p.ts), y(p.v))));
        ctx.lineTo(x(run[run.length - 1].ts), top + h);
        ctx.lineTo(x(run[0].ts), top + h);
        ctx.closePath();
        ctx.fill();
      }
    }

    const last = [...pts].reverse().find((p) => Number.isFinite(p.v));
    if (last) {
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(x(last.ts), y(last.v), 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function runs(pts) {
  const out = [];
  let run = [];
  for (const p of pts) {
    if (Number.isFinite(p.v)) run.push(p);
    else if (run.length) {
      out.push(run);
      run = [];
    }
  }
  if (run.length) out.push(run);
  return out;
}
