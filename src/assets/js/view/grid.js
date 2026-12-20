/** 卡片视图：每一个节点是一扇 1999 年的小窗口。 */
import { h } from "../lib/dom.js";
import { derived, pickProbes, probeCell, statusOf } from "../lib/node.js";
import { bytes, rate, tone, ago } from "../lib/format.js";

const METERS = [
  ["cpu", "CPU"],
  ["mem", "MEM"],
  ["disk", "DISK"],
  ["traffic", "TRAFFIC"],
];

export function createCard(node, ctx) {
  const ui = { meters: {} };
  const d = derived(node);
  const st = statusOf(node);

  ui.lamp = h("i", { class: `lamp tone-${st.tone === "ok" ? "ok" : st.tone === "bad" ? "bad" : "off"}` });
  ui.name = h("span", { class: "node-name" }, node.name);
  ui.flag = h("span", { class: "flag" }, node.country || "--");
  const title = h("div", { class: "node-title" }, ui.lamp, ui.name, ui.flag);

  ui.group = h("span", { class: "group" }, node.group || "未分组");
  ui.os = h("span", { class: "os" }, node.os || "未知系统");
  const meta = h("div", { class: "node-meta" }, ui.group, ui.os);

  const meters = h("div", { class: "meters" });
  for (const [key, label] of METERS) {
    const fill = h("div", { class: "fill" });
    const track = h("div", { class: "track" }, fill);
    const value = h("span", { class: "meter-value" }, "—");
    const row = h("div", { class: "meter", dataset: { m: key } },
      h("span", { class: "meter-label" }, label), track, value);
    ui.meters[key] = { row, fill, value };
    meters.append(row);
  }

  ui.netDown = h("b", {}, "—");
  ui.netUp = h("b", {}, "—");
  ui.totalDown = h("span", {}, "");
  ui.totalUp = h("span", {}, "");
  const net = h("div", { class: "net-line" },
    h("span", {}, "↓ ", ui.netDown, " · ", ui.totalDown),
    h("span", {}, "↑ ", ui.netUp, " · ", ui.totalUp));

  let lat = null;
  ui.latCells = [];
  if (ctx.config.showNodePing !== false) {
    lat = h("div", { class: "lat" + (ctx.config.cardPingLayout === "rows" ? " is-rows" : "") });
    for (let i = 0; i < 3; i++) {
      const name = h("span", { class: "lat-name" }, "—");
      const value = h("span", { class: "lat-value tone-none" }, "—");
      ui.latCells.push({ name, value });
      lat.append(h("div", { class: "lat-cell" }, name, value));
    }
  }

  const body = h("div", { class: "node-body" }, meta, meters, net, lat);
  ui.stamp = h("span", { class: "stamp", hidden: true }, "");
  // div 而不是 article：role="button" 在 <article> 上不是合法的 ARIA-in-HTML 组合（axe: aria-allowed-role）。
  const el = h("div", {
    class: "node" + (node.online ? "" : " is-off"),
    dataset: { id: String(node.id) },
    tabindex: "0",
    role: "button",
    "aria-label": `${node.name} 节点详情`,
  }, title, body, ui.stamp);

  el._ui = ui;
  updateCard(el, node, ctx);
  return el;
}

export function updateCard(el, node, ctx) {
  const ui = el._ui;
  const d = derived(node);
  const st = statusOf(node);

  el.classList.toggle("is-off", !node.online);
  ui.lamp.className = `lamp tone-${st.tone === "ok" ? "ok" : st.tone === "bad" ? "bad" : "off"}`;
  ui.name.textContent = node.name;
  ui.name.title = node.name;
  ui.flag.textContent = node.country || "--";
  ui.group.textContent = node.group || "未分组";
  ui.os.textContent = node.os || "未知系统";
  ui.os.title = [node.os, node.kernel, node.arch].filter(Boolean).join(" · ");

  setMeter(ui.meters.cpu, d.cpu);
  setMeter(ui.meters.mem, d.mem);
  setMeter(ui.meters.disk, d.disk);
  setMeter(ui.meters.traffic, d.traffic);

  ui.netDown.textContent = rate(d.rx);
  ui.netUp.textContent = rate(d.tx);
  ui.totalDown.textContent = bytes(d.totalRx, d.base);
  ui.totalUp.textContent = bytes(d.totalTx, d.base);

  const probes = pickProbes(ctx.pings?.get(node.id), ctx.config.cardPingLines);
  ui.latCells.forEach((cell, i) => {
    const probe = probes[i];
    const view = probeCell(probe);
    cell.name.textContent = probe ? probe.name : "—";
    cell.name.title = probe ? probe.name : "";
    cell.value.textContent = probe ? view.text : (node.online ? "N/A" : "—");
    cell.value.className = `lat-value tone-${view.tone}`;
    cell.value.title = view.title;
  });

  if (!node.online) {
    ui.stamp.hidden = false;
    ui.stamp.className = "stamp";
    ui.stamp.textContent = Number.isFinite(node.last_seen_ago) ? `OFFLINE ${ago(node.last_seen_ago)}` : "OFFLINE";
  } else if (!node.metrics) {
    // 在线但还没上报：不给文字的话只剩一个灰灯，卡片看着像「掉数据」；表格里本来就有 NO DATA 药丸。
    ui.stamp.hidden = false;
    ui.stamp.className = "stamp is-quiet";
    ui.stamp.textContent = st.label;
  } else {
    ui.stamp.hidden = true;
    ui.stamp.className = "stamp";
    ui.stamp.textContent = "";
  }
  // 读屏先听到的是这个 label：状态比「节点详情」重要。
  el.setAttribute("aria-label", `${node.name}，${st.label}，打开节点详情`);
}

function setMeter(meter, value) {
  if (!meter) return;
  if (!Number.isFinite(value)) {
    meter.value.textContent = "—";
    meter.row.dataset.tone = "none";
    meter.fill.style.setProperty("--pct", "0");
    meter.fill.style.visibility = "hidden";
    return;
  }
  meter.value.textContent = `${Math.round(value)}%`;
  meter.row.dataset.tone = tone(value);
  meter.fill.style.visibility = "visible";
  meter.fill.style.setProperty("--pct", String(Math.max(0, Math.min(100, value))));
}
