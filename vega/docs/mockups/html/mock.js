// Vega static mock-up: shared navigation and small SVG charts.
// Fake data only. There is no backend and no model call in this folder.

const STEPS = [
  { file: "01-goals.html", title: "Goals and events" },
  { file: "02-import.html", title: "Connect and import" },
  { file: "03-activity.html", title: "Activity detail" },
  { file: "04-training-log.html", title: "Training log" },
  { file: "05-weekly-plan.html", title: "Weekly plan" },
  { file: "06-ask-coach.html", title: "Ask your coach" },
];

function renderShell() {
  const step = Number(document.body.dataset.step || 0);
  const nav = document.querySelector(".nav");
  if (nav) {
    nav.innerHTML = `
      <div class="brand"><span class="brand-mark">V</span>Vega</div>
      <div class="nav-label">Main workflow</div>
      <ol>${STEPS.map((s, i) => `
        <li><a href="${s.file}" class="${i + 1 === step ? "active" : ""}">
          <span class="num">${i + 1}</span>${s.title}</a></li>`).join("")}
      </ol>
      <div class="nav-label">Mock-up</div>
      <ol><li><a href="index.html"><span class="num">≡</span>All screens</a></li></ol>
      <div class="athlete"><span class="avatar">SR</span>
        <div>Sam Rivera<small>Fictional athlete · fake data</small></div></div>`;
  }
  const flow = document.querySelector(".flow");
  if (flow && step) {
    const prev = STEPS[step - 2];
    const next = STEPS[step];
    flow.innerHTML = `
      ${prev ? `<a class="btn" href="${prev.file}">← ${prev.title}</a>` : `<a class="btn" href="index.html">← All screens</a>`}
      <span class="hint">Step ${step} of ${STEPS.length} in the main workflow</span>
      ${next ? `<a class="btn primary" href="${next.file}">Next: ${next.title} →</a>` : `<a class="btn primary" href="01-goals.html">Back to the start ↺</a>`}`;
  }
}

// ---------- chart helpers ----------
const NS = "http://www.w3.org/2000/svg";
function el(tag, attrs = {}, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
}
function tooltip(host) {
  const t = document.createElement("div");
  t.className = "tip";
  host.appendChild(t);
  return {
    show(x, y, html) { t.innerHTML = html; t.style.left = x + "px"; t.style.top = y + "px"; t.classList.add("on"); },
    hide() { t.classList.remove("on"); },
  };
}
function topRoundedBar(x, y, w, base, r = 4) {
  const rr = Math.min(r, (base - y) / 2, w / 2);
  return `M${x},${base} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${base} Z`;
}
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// Column chart. One series; optional planned column (wash fill) and a cap tick.
function columnChart(host, o) {
  const W = host.clientWidth || 600, H = o.height || 200;
  const m = { l: 40, r: 12, t: 22, b: 26 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const all = o.values.concat(o.planned ? [o.planned.value, o.planned.cap || 0] : []);
  const yMax = o.yMax || Math.max(...all) * 1.15;
  const n = o.values.length + (o.planned ? 1 : 0);
  const band = pw / n, bw = Math.min(24, band * 0.62);
  const y = (v) => m.t + ph - (v / yMax) * ph;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": o.aria || "column chart" });
  const tip = tooltip(host);
  (o.ticks || []).forEach((t) => {
    svg.appendChild(el("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), stroke: css("--grid"), "stroke-width": 1 }));
    svg.appendChild(el("text", { x: m.l - 8, y: y(t) + 4, "text-anchor": "end", "font-size": 11, fill: css("--ink-3") }, t.toLocaleString()));
  });
  svg.appendChild(el("line", { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), stroke: css("--axis"), "stroke-width": 1 }));
  const labels = o.labels.concat(o.planned ? [o.planned.label] : []);
  labels.forEach((lab, i) => {
    const cx = m.l + band * i + band / 2;
    const every = o.labelEvery || 1;
    if (i % every === 0 || i === labels.length - 1)
      svg.appendChild(el("text", { x: cx, y: H - 8, "text-anchor": "middle", "font-size": 11, fill: css("--ink-3") }, lab));
  });
  o.values.forEach((v, i) => {
    const x = m.l + band * i + (band - bw) / 2;
    svg.appendChild(el("path", { d: topRoundedBar(x, y(v), bw, y(0)), fill: css("--series-1") }));
    const hit = el("rect", { x: m.l + band * i, y: m.t, width: band, height: ph, fill: "transparent" });
    hit.addEventListener("mouseenter", () => tip.show(x + bw / 2, y(v), `${o.labels[i]}: <b>${o.fmt ? o.fmt(v) : v}</b>`));
    hit.addEventListener("mouseleave", tip.hide);
    svg.appendChild(hit);
    if (o.labelIndex === i)
      svg.appendChild(el("text", { x: x + bw / 2, y: y(v) - 6, "text-anchor": "middle", "font-size": 12, "font-weight": 650, fill: css("--ink") }, o.fmt ? o.fmt(v) : v));
  });
  if (o.planned) {
    const i = o.values.length, p = o.planned;
    const x = m.l + band * i + (band - bw) / 2;
    svg.appendChild(el("path", { d: topRoundedBar(x, y(p.value), bw, y(0)), fill: css("--series-1"), "fill-opacity": 0.22 }));
    if (p.cap) {
      svg.appendChild(el("line", { x1: x - 8, x2: x + bw + 8, y1: y(p.cap), y2: y(p.cap), stroke: css("--ink"), "stroke-width": 2, "stroke-linecap": "round" }));
      svg.appendChild(el("text", { x: x + bw + 6, y: y(p.cap) - 6, "text-anchor": "end", "font-size": 11, fill: css("--ink-2") }, `cap ${p.cap}`));
    }
  }
  host.appendChild(svg);
}

// Line chart. Up to two series on one shared axis, end labels, crosshair tooltip.
function lineChart(host, o) {
  const W = host.clientWidth || 600, H = o.height || 220;
  const m = { l: 40, r: 92, t: 12, b: 30 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b, n = o.labels.length;
  const x = (i) => m.l + (pw * i) / (n - 1);
  const y = (v) => m.t + ph - ((v - o.yMin) / (o.yMax - o.yMin)) * ph;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": o.aria || "line chart" });
  const surface = css("--surface");
  o.ticks.forEach((t) => {
    svg.appendChild(el("line", { x1: m.l, x2: m.l + pw, y1: y(t), y2: y(t), stroke: css("--grid"), "stroke-width": 1 }));
    svg.appendChild(el("text", { x: m.l - 8, y: y(t) + 4, "text-anchor": "end", "font-size": 11, fill: css("--ink-3") }, t));
  });
  o.labels.forEach((lab, i) => {
    if (i % (o.labelEvery || 1) === 0)
      svg.appendChild(el("text", { x: x(i), y: H - 8, "text-anchor": "middle", "font-size": 11, fill: css("--ink-3") }, lab));
  });
  const cross = el("line", { y1: m.t, y2: m.t + ph, stroke: css("--axis"), "stroke-width": 1, opacity: 0 });
  svg.appendChild(cross);
  o.series.forEach((s) => {
    const d = s.values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
    svg.appendChild(el("path", { d, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    const last = s.values.length - 1;
    svg.appendChild(el("circle", { cx: x(last), cy: y(s.values[last]), r: 4, fill: s.color, stroke: surface, "stroke-width": 2 }));
    svg.appendChild(el("text", { x: x(last) + 10, y: y(s.values[last]) + 4 + (s.labelDy || 0), "font-size": 12, fill: css("--ink") }, `${s.name} ${s.values[last]}`));
  });
  const tip = tooltip(host);
  const hit = el("rect", { x: m.l, y: m.t, width: pw, height: ph, fill: "transparent" });
  hit.addEventListener("mousemove", (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / pw) * (n - 1))));
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("opacity", 1);
    tip.show((x(i) / W) * r.width, m.t, `Week of ${o.labels[i]}<br>` + o.series.map((s) => `${s.name}: <b>${s.values[i]}</b>`).join("<br>"));
  });
  hit.addEventListener("mouseleave", () => { cross.setAttribute("opacity", 0); tip.hide(); });
  svg.appendChild(hit);
  host.appendChild(svg);
}

document.addEventListener("DOMContentLoaded", renderShell);
