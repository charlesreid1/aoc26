// Stones under glass: the console around a tape (tape.js) of a Day 1 run.
// render() redraws every panel from the machine at the current frame.
(function () {
  "use strict";
  const S = window.Stones;
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => n.toLocaleString("en-US");
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const css = getComputedStyle(document.documentElement);
  const token = (name) => css.getPropertyValue(name).trim();

  const STONE = ["", "--red", "--orange", "--yellow", "--green", "--blue", "--purple"].map((v) => v && token(v));
  const ROSE = token("--rose"), CYAN = token("--cyan"), INK = token("--ink"), DIM = token("--dim"), FAINT = token("--faint");
  const MONO = '"Share Tech Mono", ui-monospace, Menlo, monospace', UI = '"Chakra Petch", system-ui, sans-serif';
  const LETTER = ["", "R", "O", "Y", "G", "B", "P"];
  const DOMAIN = ["", "constants", "compare, arrays", "arithmetic", "stack moves", "input, output", "loops, branches"];
  const SPEEDS = [2, 20, 200, 2000, 20000, 200000];
  const SPEED_LABEL = ["2", "20", "200", "2k", "20k", "200k"];
  const UNITS = [["op", "Command"], ["line", "Line"], ["pass", "Loop pass"], ["input", "Input line"], ["phase", "Phase"]];
  const STRIDE = 9;             // filmstrip: pixels per frame

  const state = { tape: "part1", f: 0, pos: 0, dir: 0, speed: 200, unit: "line",
    reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches };
  const loaded = {};
  let T = null;                 // the loaded tape and what was built for it
  let raf = 0, lastTick = 0, hashTimer = 0;

  function hex(c) { return [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); }
  function mix(a, b, t) {
    const A = hex(a), B = hex(b);
    return "rgb(" + A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(",") + ")";
  }
  function rgba(c, alpha) { return `rgba(${hex(c).join(",")},${alpha})`; }

  // ---- loading a tape ----------------------------------------------------------------------

  function load(id) {
    if (!loaded[id]) {
      const meta = S.DATA.tapes.find((t) => t.id === id);
      const program = S.compile(meta.lines.join("\n"));
      let lens = null;
      try { lens = S.day01Lens(program); } catch (e) { console.warn(e.message); }
      const input = S.DATA.example.concat(["-1"]);
      const tape = new S.Tape(program, input, lens);
      const n = tape.length;
      const bits = new Uint8Array(n + 2);   // which units start with the command that makes frame g
      [["line", 1], ["pass", 2], ["input", 4], ["phase", 8]].forEach(([u, b]) => {
        tape.marks[u].forEach((f) => { if (f < n) bits[f + 1] |= b; });
      });
      const want = S.day01Expected(input, meta.part);
      const final = S.day01Tally(input, input.length);
      loaded[id] = { id, meta, program, lens, input, tape, bits, want, maxCount: Math.max(1, ...final), strip: null };
    }
    T = loaded[id];
    state.tape = id;
    buildListing();
    buildInput();
    $("tb-tape").textContent = T.meta.title.toUpperCase();
    $("bay-sub").textContent = `Example tape · ${S.DATA.example.length} lines · ${T.meta.sub}`;
    $("deck-sub").textContent = `one frame per executed command · ${fmt(T.tape.length)} frames`;
    $("list-sub").textContent = `${T.meta.file} · ${fmt(T.program.ops.length)} commands on ${T.program.lines.length} lines`;
    $("vfd-total").textContent = "/ " + fmt(T.tape.length);
    $("tape").setAttribute("aria-valuemax", T.tape.length);
    document.querySelectorAll(".cass").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tape === id)));
    document.querySelectorAll(".tile[data-phase]").forEach((b) => { b.hidden = !T.lens; });
  }

  // ---- static parts: annunciator, controls, listing, input cells -----------------------------

  function buildStatic() {
    const tiles = [];
    for (let c = 1; c <= 6; c++) tiles.push(`<div class="tile s${c}" data-stone="${c}"><b>${S.COLORS[c]}</b><small>${DOMAIN[c]}</small></div>`);
    ["Setup", "Build ring", "Count", "Rank", "Print"].forEach((name, k) => {
      const sub = ["stones to lanes", "200 zero words", "a line per pass", "best three keys", "product of IDs"][k];
      tiles.push(`<button class="tile lens" data-phase="${k}" title="Move the head to the start of this phase"><b>${name}</b><small>${sub}</small></button>`);
    });
    tiles.push('<div class="tile hazard" id="t-fault"><b>Fault</b><small>collision or crash</small></div>');
    $("ann").innerHTML = tiles.join("");

    $("speeds").innerHTML = SPEEDS.map((s, k) => `<button role="radio" data-speed="${s}">${SPEED_LABEL[k]}</button>`).join("");
    $("units").innerHTML = UNITS.map(([u, name], k) => `<button role="radio" data-unit="${u}"><kbd>${k + 1}</kbd>${name}</button>`).join("");
    $("cassettes").innerHTML = S.DATA.tapes.map((t) =>
      `<button class="cass" role="radio" data-tape="${t.id}"><b>${t.title}</b>${t.sub}<i>${t.file}</i></button>`).join("");
    $("names").innerHTML = ["k", "p", "x", "w", "t", "j", "pow", "id", "rest", "c", "y", "A", "B", "C", "product"]
      .map((n) => `<div data-name="${n}" class="off"><div class="k"><i class="chip"></i>${n}</div><div class="v">·</div><div class="e"></div></div>`).join("");
  }

  function buildListing() {
    const p = T.program, tape = T.tape, starts = new Map();
    p.ops.forEach((op, k) => starts.set(op.tok, [k, op.ntok]));
    p.blocks.forEach((b) => { if (b.kind === "if") starts.set(b.endTok, [-1, 2]); });
    const code = p.lines.map(() => []);
    for (let t = 0; t < p.toks.length;) {
      const [op, n] = starts.get(t), tk = p.toks[t];
      const text = p.toks.slice(t, t + n).map((x) => x.text).join(" ");
      code[tk.line].push(op < 0 ? `<span class="cmd s${tk.val} void" title="closes the if; compiles to nothing">${text}</span>`
        : `<span class="cmd s${tk.val}" data-op="${op}">${text}</span>`);
      t += n;
    }
    $("listing").innerHTML = p.lines.map((text, k) => {
      const first = p.lineOps[k][0], hits = first < 0 ? "" : tape.opHits[first] ? fmt(tape.opHits[first]) : "never";
      const depth = Math.floor(text.match(/^ */)[0].length / 4);
      return `<div class="ln${first >= 0 && !tape.opHits[first] ? " never" : ""}" style="--d:${depth}"><span class="no">${k + 1}</span>` +
        `<span class="hits">${hits}</span><span class="code">${code[k].join("")}</span><span class="note">${esc(p.notes[k])}</span></div>`;
    }).join("");
    T.lineEls = [...$("listing").children];
    T.opEls = new Array(p.ops.length);
    $("listing").querySelectorAll(".cmd[data-op]").forEach((el) => { T.opEls[+el.dataset.op] = el; });
    T.nowEl = T.nextEl = T.curLine = null;
  }

  function buildInput() {
    $("incells").innerHTML = T.input.map((line) => `<span>${esc(line)}</span>`).join("");
  }

  // ---- canvases ------------------------------------------------------------------------------

  function fit(canvas, h) {
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; canvas.style.height = h + "px"; }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h, dpr };
  }

  function phaseAt(f) {
    if (!T.lens) return -1;
    return f === 0 ? 0 : T.lens.phaseOfOp[T.tape.op[f]];
  }

  // The whole tape: phases, stone mix, stack depth, input ticks. Drawn once per width.
  const BAND = { phase: [0, 15], mix: [19, 40], depth: [63, 22], ticks: [88, 8] };
  function stripImage(w, dpr) {
    if (T.strip && T.strip.w === w && T.strip.dpr === dpr) return T.strip.canvas;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(96 * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const tape = T.tape, n = tape.length;
    if (T.lens) {
      const m = tape.marks.phase;
      ctx.font = `600 9px ${UI}`; ctx.textBaseline = "middle";
      for (let k = 0; k + 1 < m.length; k++) {
        const x0 = (m[k] / n) * w, x1 = (m[k + 1] / n) * w, ph = phaseAt(Math.min(n, m[k] + 1));
        ctx.fillStyle = rgba(CYAN, ph % 2 ? 0.2 : 0.11);
        ctx.fillRect(x0, BAND.phase[0], Math.max(1, x1 - x0 - 1), BAND.phase[1]);
        const name = T.lens.phases[ph].name.toUpperCase();
        if (x1 - x0 > ctx.measureText(name).width + 12) { ctx.fillStyle = CYAN; ctx.fillText(name, x0 + 6, BAND.phase[0] + 8); }
      }
    }
    let depthMax = 1;
    for (let f = 0; f <= n; f++) if (tape.depth[f] > depthMax) depthMax = tape.depth[f];
    ctx.fillStyle = "#0b100e"; ctx.fillRect(0, BAND.mix[0], w, BAND.mix[1]);
    const counts = new Float64Array(7);
    for (let x = 0; x < w; x++) {
      const f0 = Math.floor((x * n) / w) + 1, f1 = Math.max(f0, Math.floor(((x + 1) * n) / w));
      counts.fill(0);
      let deep = 0, total = 0, read = false;
      for (let f = f0; f <= f1 && f <= n; f++) {
        counts[tape.cmd[f] >> 4]++; total++;
        if (tape.depth[f] > deep) deep = tape.depth[f];
        if (T.program.ops[tape.op[f]].code === "input" && !(tape.flag[f] & 1)) read = true;
      }
      let y = BAND.mix[0] + BAND.mix[1];
      for (let c = 1; c <= 6 && total; c++) {
        const hgt = (counts[c] / total) * BAND.mix[1];
        if (hgt > 0) { ctx.fillStyle = STONE[c]; ctx.fillRect(x, y - hgt, 1, hgt); y -= hgt; }
      }
      const dh = (deep / depthMax) * BAND.depth[1];
      ctx.fillStyle = rgba(INK, 0.3); ctx.fillRect(x, BAND.depth[0] + BAND.depth[1] - dh, 1, dh);
      ctx.fillStyle = INK; ctx.fillRect(x, BAND.depth[0] + BAND.depth[1] - dh, 1, 1);
      if (read) { ctx.fillStyle = STONE[5]; ctx.fillRect(x, BAND.ticks[0], 2, BAND.ticks[1]); }
    }
    T.strip = { w, dpr, canvas };
    return canvas;
  }

  function drawTape() {
    const { ctx, w, h, dpr } = fit($("tape"), 96);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w * dpr, h * dpr);
    ctx.drawImage(stripImage(w, dpr), 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const x = Math.round((state.f / T.tape.length) * (w - 1));
    ctx.fillStyle = rgba(ROSE, 0.22); ctx.fillRect(x - 3, 0, 7, h);
    ctx.fillStyle = ROSE; ctx.fillRect(x, 0, 1.5, h);
    ctx.beginPath(); ctx.moveTo(x - 5, 0); ctx.lineTo(x + 6, 0); ctx.lineTo(x + 0.5, 7); ctx.closePath(); ctx.fill();
    $("tape").setAttribute("aria-valuenow", state.f);
    $("tape").setAttribute("aria-valuetext", `frame ${fmt(state.f)} of ${fmt(T.tape.length)}`);
  }

  // The commands around the head. Frame g fills one cell; the head sits after frame f.
  function filmFrameAt(x, w) { return state.f + 1 + Math.floor((x - Math.floor(w / 2) - 1) / STRIDE); }
  function drawFilm() {
    const { ctx, w, h } = fit($("film"), 46);
    ctx.clearRect(0, 0, w, h);
    const tape = T.tape, n = tape.length, x0 = Math.floor(w / 2), half = Math.ceil(x0 / STRIDE) + 1;
    ctx.font = `600 9px ${UI}`; ctx.textBaseline = "middle";
    for (let g = state.f - half; g <= state.f + half + 1; g++) {
      const x = x0 + 1 + (g - state.f - 1) * STRIDE;
      if (g < 1 || g > n) {
        if (g === 0 || g === n + 1) {
          ctx.fillStyle = FAINT; ctx.textAlign = g === 0 ? "right" : "left";
          ctx.fillText(g === 0 ? "START" : "END", g === 0 ? x + STRIDE - 4 : x + 3, 21);
        }
        continue;
      }
      const cmd = tape.cmd[g], color = STONE[cmd >> 4], dir = (cmd >> 2) & 3, past = g <= state.f, bits = T.bits[g];
      ctx.fillStyle = rgba(color, past ? 0.42 : 0.2);
      ctx.fillRect(x, 8, STRIDE - 1, 26);
      ctx.fillStyle = rgba(color, past ? 1 : 0.55);
      if (dir === 0) ctx.fillRect(x, 8, STRIDE - 1, 6);
      else if (dir === 1) ctx.fillRect(x, 28, STRIDE - 1, 6);
      else if (dir === 2) ctx.fillRect(x, 8, 3, 26);
      else ctx.fillRect(x + STRIDE - 4, 8, 3, 26);
      if (tape.flag[g] & 23) { ctx.fillStyle = "#f4ecd6"; ctx.fillRect(x, 2, STRIDE - 1, 3); }
      if (bits & 1) { ctx.fillStyle = rgba(INK, 0.75); ctx.fillRect(x - 1, 36, 1, bits & 2 ? 9 : 5); }
      if (bits & 2) { ctx.fillStyle = STONE[6]; ctx.fillRect(x, 41, STRIDE - 1, 3); }
      if (bits & 4) { ctx.fillStyle = STONE[5]; ctx.fillRect(x, 37, STRIDE - 1, 3); }
    }
    ctx.fillStyle = rgba(ROSE, 0.2); ctx.fillRect(x0 - 3, 0, 7, h);
    ctx.fillStyle = ROSE; ctx.fillRect(x0 - 0.5, 0, 1.5, h);
    ctx.beginPath(); ctx.moveTo(x0 - 5, 0); ctx.lineTo(x0 + 6, 0); ctx.lineTo(x0 + 0.5, 6); ctx.closePath(); ctx.fill();
  }

  function drawField(vm) {
    const el = $("field"), cw = el.clientWidth, cell = Math.max(14, Math.floor((cw - 20) / 12));
    const { ctx, w, h } = fit(el, cell * 6 + 18);
    ctx.clearRect(0, 0, w, h);
    const ox = 18, oy = 1;
    ctx.font = `9.5px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = FAINT;
    for (let c = 0; c < 12; c++) ctx.fillText(String(c), ox + c * cell + cell / 2, oy + 6 * cell + 9);
    for (let r = 0; r < 6; r++) ctx.fillText(String(r), 8, oy + r * cell + cell / 2);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 12; c++) {
      const x = ox + c * cell, y = oy + r * cell, seen = vm.seen[r * 12 + c];
      ctx.fillStyle = "#0c1210"; ctx.fillRect(x + 1, y + 1, cell - 1, cell - 1);
      for (let s = 1; s <= 6; s++) if (seen & (1 << s)) {
        ctx.fillStyle = rgba(STONE[s], 0.75);
        ctx.fillRect(x + 4 + ((s - 1) % 3) * 5, y + cell - 11 + Math.floor((s - 1) / 3) * 5, 3, 3);
      }
    }
    const pad = Math.max(3, Math.round(cell * 0.14));
    for (let s = 1; s <= 6; s++) {
      const moved = vm.frame > 0 && (vm.from[2 * s] !== vm.pos[2 * s] || vm.from[2 * s + 1] !== vm.pos[2 * s + 1]);
      if (moved) {
        ctx.strokeStyle = STONE[s]; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
        ctx.strokeRect(ox + vm.from[2 * s + 1] * cell + pad + 0.5, oy + vm.from[2 * s] * cell + pad + 0.5, cell - 2 * pad, cell - 2 * pad);
        ctx.setLineDash([]);
      }
      const x = ox + vm.pos[2 * s + 1] * cell + pad, y = oy + vm.pos[2 * s] * cell + pad, d = cell - 2 * pad + 1;
      const g = ctx.createRadialGradient(x + d * 0.36, y + d * 0.3, 1, x + d / 2, y + d / 2, d * 0.75);
      g.addColorStop(0, mix(STONE[s], "#ffffff", 0.55)); g.addColorStop(0.5, STONE[s]); g.addColorStop(1, mix(STONE[s], "#000000", 0.5));
      ctx.save();
      ctx.shadowColor = STONE[s]; ctx.shadowBlur = moved ? 16 : 5;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(x, y, d, d, 4); ctx.fill();
      ctx.restore();
      ctx.fillStyle = "#07090a"; ctx.font = `${Math.max(10, Math.round(d * 0.58))}px ${MONO}`;
      ctx.fillText(LETTER[s], x + d / 2, y + d / 2 + 1);
    }
  }

  const ringGeo = { cx: 0, cy: 0, rin: 0, band: 0, rout: 0 };
  const angle = (label) => -Math.PI / 2 + (2 * Math.PI * label) / 200;
  function countColor(c) { return c ? mix("#0F4F4B", "#B8FFFA", Math.log2(1 + c) / Math.log2(1 + T.maxCount)) : "#111c1a"; }
  function sector(ctx, r0, r1, a0, a1) {
    ctx.beginPath(); ctx.arc(ringGeo.cx, ringGeo.cy, r1, a0, a1); ctx.arc(ringGeo.cx, ringGeo.cy, r0, a1, a0, true); ctx.closePath();
  }

  // Ring words by label, with the stack index of each: [{ label, idx, v, lifted }].
  function ringWords(vm) {
    const lens = T.lens, r = lens.ring(vm), out = [];
    for (let i = 0; i < r.n; i++) out.push({ label: lens.label(r, i), idx: r.base + i, v: vm.stack[r.base + i], lifted: false });
    if (r.outIdx >= 0) out.push({ label: r.head, idx: r.outIdx, v: vm.stack[r.outIdx], lifted: true });
    return { r, words: out };
  }
  function named(vm, name, floor) {
    for (let k = vm.sym.length - 1; k >= floor; k--) if (vm.sym[k] === name) return k;
    return -1;
  }

  function drawRing(vm, ring) {
    const el = $("ring"), side = Math.min(el.clientWidth, 470);
    const { ctx, w, h } = fit(el, side);
    ctx.clearRect(0, 0, w, h);
    const G = ringGeo;
    G.cx = w / 2; G.cy = h / 2; G.rout = side / 2 - 32; G.band = Math.max(8, G.rout * 0.085); G.rin = G.rout - 5 * G.band;
    const gap = 0.0035, { r, words } = ring;
    ctx.strokeStyle = rgba(INK, 0.08); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(G.cx, G.cy, G.rout, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(G.cx, G.cy, G.rin, 0, 7); ctx.stroke();
    for (const wd of words) {
      const a0 = angle(wd.label) + gap, a1 = angle(wd.label + 1) - gap, lift = wd.lifted ? 9 : 0;
      const c = T.lens.counters(wd.v);
      if (!c || c.every((x) => x === 0)) {
        ctx.fillStyle = c ? "#111c1a" : "#3a2a1a";
        sector(ctx, G.rin + lift, G.rout + lift, a0, a1); ctx.fill();
      } else {
        for (let j = 0; j < 5; j++) {
          ctx.fillStyle = countColor(c[j]);
          sector(ctx, G.rin + j * G.band + lift, G.rin + (j + 1) * G.band + lift - 0.6, a0, a1); ctx.fill();
        }
      }
      const mk = vm.maker[wd.idx];
      ctx.strokeStyle = mk === 1 ? rgba(STONE[1], 0.6) : STONE[mk] || FAINT; ctx.lineWidth = mk === 1 ? 1.5 : 3;
      ctx.beginPath(); ctx.arc(G.cx, G.cy, G.rout + 3.5 + lift, a0, a1); ctx.stroke();
    }
    ctx.strokeStyle = "#040605"; ctx.lineWidth = 0.6;
    for (let j = 1; j < 5; j++) { ctx.beginPath(); ctx.arc(G.cx, G.cy, G.rin + j * G.band, 0, 7); ctx.stroke(); }

    ctx.font = `9.5px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let k = 0; k < 10; k++) {
      const a = angle(k * 20), c = Math.cos(a), s = Math.sin(a);
      ctx.strokeStyle = rgba(INK, 0.3); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(G.cx + c * (G.rout + 8), G.cy + s * (G.rout + 8)); ctx.lineTo(G.cx + c * (G.rout + 12), G.cy + s * (G.rout + 12)); ctx.stroke();
      ctx.fillStyle = FAINT; ctx.fillText(String(k * 100), G.cx + c * (G.rout + 22), G.cy + s * (G.rout + 22));
    }

    const has = r.n > 0 || r.out;
    if (has) {
      const a = angle(r.head + 0.5), c = Math.cos(a), s = Math.sin(a), lift = r.out && r.outIdx >= 0 ? 9 : 0;
      ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5;
      sector(ctx, G.rin - 1 + lift, G.rout + 1 + lift, angle(r.head), angle(r.head + 1)); ctx.stroke();
      const tip = G.rout + 7 + lift, base = G.rout + 18 + lift, px = -s, py = c;
      ctx.fillStyle = CYAN; ctx.shadowColor = CYAN; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(G.cx + c * tip, G.cy + s * tip);
      ctx.lineTo(G.cx + c * base + px * 5, G.cy + s * base + py * 5); ctx.lineTo(G.cx + c * base - px * 5, G.cy + s * base - py * 5);
      ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
      // The word the head is spinning toward: x / 5, for the value named x.
      const xi = named(vm, "x", r.base + r.n);
      if (xi >= 0 && typeof vm.stack[xi] === "bigint" && vm.stack[xi] >= 0n) {
        const target = Number((vm.stack[xi] / 5n) % 200n), rr = G.rin - 9;
        if (target !== r.head) {
          ctx.strokeStyle = rgba(CYAN, 0.5); ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(G.cx, G.cy, rr, angle(r.head + 0.5), angle(target + 0.5 + (target < r.head ? 200 : 0))); ctx.stroke();
        }
        const ta = angle(target + 0.5);
        ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(G.cx + Math.cos(ta) * rr, G.cy + Math.sin(ta) * rr, 4, 0, 7); ctx.stroke();
      }
    }
    ctx.fillStyle = FAINT; ctx.font = `600 9.5px ${UI}`;
    ctx.fillText(has ? "HEAD WORD" : "NO RING ON THE STACK", G.cx, G.cy - 30);
    if (has) {
      ctx.fillStyle = INK; ctx.font = `36px ${MONO}`; ctx.fillText(String(r.head), G.cx, G.cy);
      ctx.fillStyle = DIM; ctx.font = `12px ${MONO}`; ctx.fillText(`IDs ${r.head * 5} to ${r.head * 5 + 4}`, G.cx, G.cy + 27);
    }
  }

  // ---- panels --------------------------------------------------------------------------------

  const LENS_NAMES = new Set(["k", "p", "x", "w", "t", "j", "pow", "id", "rest", "c", "y", "A", "B", "C", "product", "word", "junk"]);
  const showValue = (v) => (typeof v === "bigint" || typeof v === "boolean" ? String(v) : S.show(v));

  function drawStack(vm, ring) {
    const n = vm.stack.length, rows = [];
    const row = (k) => {
      const s = vm.sym[k], isName = LENS_NAMES.has(s);
      const text = s === null || s === "" ? "" : s === "in" ? "input line" : s;
      rows.push(`<div class="row"><span class="i">${k}</span><i class="chip s${vm.maker[k]}" title="computed by the ${S.COLORS[vm.maker[k]]} stone"></i>` +
        `<span class="v">${esc(showValue(vm.stack[k]))}</span><span class="n${isName ? " nm" : ""}">${esc(text)}</span></div>`);
    };
    const r = ring ? ring.r : null, ringTop = r && r.n > 0 ? r.base + r.n : -1;
    const floor = ringTop >= 0 ? ringTop : 0, shown = Math.min(n - floor, 16);
    rows.push(`<div class="zone">Working values<span>${n - floor} above ${ringTop >= 0 ? "the ring" : "the bottom"}</span></div>`);
    for (let k = n - 1; k >= n - shown; k--) row(k);
    if (n - floor > shown) rows.push(`<div class="zone"><span>${n - floor - shown} more below</span></div>`);
    if (ringTop >= 0) {
      rows.push(`<div class="zone">Counter ring<span>stack index ${r.base} to ${ringTop - 1}, word ${r.top} on top</span></div>`);
      rows.push(`<div class="ringrow2"><span class="i">${r.n}</span><div class="ringbar" style="width:${(r.n / 2).toFixed(1)}%"></div></div>`);
      rows.push('<div class="zone">Setup leftovers<span>never read again</span></div>');
      for (let k = r.base - 1; k >= 0; k--) row(k);
    }
    $("stack").innerHTML = rows.join("");
    $("stack-sub").textContent = `${n} ${n === 1 ? "value" : "values"}` + (vm.aip ? ` · array in progress, ${vm.aip.length} long` : "");
  }

  function drawNames(vm, ring) {
    const floor = ring && ring.r.n > 0 ? ring.r.base + ring.r.n : 0;
    for (const cell of $("names").children) {
      const k = T.lens ? named(vm, cell.dataset.name, floor) : -1;
      cell.className = k < 0 ? "off" : "";
      cell.children[0].firstChild.className = "chip" + (k < 0 ? "" : " s" + vm.maker[k]);
      cell.children[1].textContent = k < 0 ? "·" : showValue(vm.stack[k]);
      cell.children[2].textContent = k < 0 ? "" : T.lens.explain(cell.dataset.name, vm.stack[k]);
    }
  }

  function drawRingPanels(vm, ring) {
    if (!ring) {
      $("recount").textContent = "NO LENS"; $("recount").className = "pill";
      $("recount-note").textContent = "The comments this reading needs are missing from the program.";
      $("headword").innerHTML = ""; $("nz").innerHTML = ""; return;
    }
    const lens = T.lens, { r, words } = ring;
    const rc = lens.recount(vm), read = S.DATA.example.length, got = Math.min(vm.inPos, read);
    const pill = $("recount");
    if (!rc.words) {
      pill.className = "pill"; pill.textContent = "No ring";
      $("recount-note").textContent = vm.inPos ? "The program has unpacked every word." : "The program has not built the ring yet.";
    } else if (rc.state === "lock") {
      pill.className = "pill lens"; pill.textContent = "Recount lock";
      $("recount-note").textContent = `The ${rc.words} words on the stack equal a plain count of the ${got} input lines read.`;
    } else if (rc.state === "hand") {
      pill.className = "pill lens"; pill.textContent = "Line in hand";
      $("recount-note").textContent = `Line ${vm.inPos} is read and waits for its add; ` +
        (vm.inPos > 1 ? `the ring equals a plain count of lines 1 to ${vm.inPos - 1}.` : "every counter on the ring is still 0.");
    } else {
      pill.className = "pill hazard"; pill.textContent = "Mismatch";
      $("recount-note").textContent = "The ring differs from a plain count of the input lines read.";
    }
    $("ring-sub").textContent = `${r.n} ${r.n === 1 ? "word" : "words"} on the ring` +
      (["", ", head word lifted for a spin", ", head word lifted for an add", ", head word being unpacked", ", new word on its way in"][r.out]);

    const head = words.find((wd) => wd.label === r.head), c = head ? lens.counters(head.v) : null;
    const xi = named(vm, "x", r.base + r.n), idi = named(vm, "id", r.base + r.n);
    let aim = -1;
    if (xi >= 0 && typeof vm.stack[xi] === "bigint" && vm.stack[xi] >= 0n && vm.stack[xi] / 5n === BigInt(r.head)) aim = Number(vm.stack[xi] % 5n);
    else if (r.out === 3 && idi >= 0 && vm.stack[idi] / 5n === BigInt(r.head)) aim = Number(vm.stack[idi] % 5n);
    $("headword").innerHTML = [0, 1, 2, 3, 4].map((j) =>
      `<div class="${j === aim ? "aim" : ""}"><div class="k">ID ${r.n > 0 || r.out ? r.head * 5 + j : "·"}</div><div class="v">${c ? c[j] : "·"}</div><div class="e">slot ${j}</div></div>`).join("");

    const nz = [];
    for (const wd of words) {
      const cs = lens.counters(wd.v);
      if (cs) cs.forEach((cnt, j) => { if (cnt) nz.push([wd.label * 5 + j, wd.label, j, cnt]); });
    }
    nz.sort((a, b) => a[0] - b[0]);
    $("nz-sub").textContent = `${nz.length} ${nz.length === 1 ? "ID" : "IDs"} on the ring`;
    $("nz").innerHTML = nz.length ? nz.slice(0, 12).map(([id, wl, j, cnt]) =>
      `<span>ID ${id}</span><span class="w">word ${wl}, slot ${j}</span><div class="bar"><i style="width:${(100 * cnt / T.maxCount).toFixed(1)}%;background:${countColor(cnt)}"></i></div><span>${cnt}</span>`).join("") +
      (nz.length > 12 ? `<span class="none">${nz.length - 12} more IDs not listed</span>` : "")
      : '<span class="none">every counter on the ring is 0</span>';
  }

  function drawCommand(vm) {
    const p = T.program, tape = T.tape, last = vm.last, f = vm.frame;
    const text = $("cmd-text"), flag = $("cmd-flag");
    if (f === 0 || !last) {
      text.textContent = "start"; text.className = "big cmdtext";
      $("cmd-effect").textContent = "No command has run. The six stones sit where the interpreter places them.";
      $("cmd-note").textContent = ""; $("cmd-sub").textContent = `${fmt(p.ops.length)} commands in the program`;
      flag.hidden = true;
    } else {
      text.textContent = S.commandText(last); text.className = "big cmdtext s" + last.color;
      $("cmd-effect").textContent = last.text;
      const line = p.ops[last.op].line;
      $("cmd-note").textContent = `line ${line + 1}` + (p.notes[line] ? `: ${p.notes[line]}` : "");
      $("cmd-sub").textContent = `command ${fmt(last.op + 1)} of ${fmt(p.ops.length)}, run ${fmt(tape.opHits[last.op])} times on this tape`;
      const fault = last.crash ? "Crash" : last.blocked ? "Blocked" : last.side ? "Pushed stone" : last.partial ? "Partly blocked" : "";
      flag.hidden = !fault; flag.textContent = fault; flag.className = "pill hazard";
    }
    const ph = phaseAt(f), pill = $("cmd-phase");
    pill.hidden = ph < 0; pill.className = "pill lens";
    if (ph >= 0) pill.textContent = T.lens.phases[ph].name;
    if (f < tape.length) {
      const nx = tape.command(f + 1);
      $("cmd-next").textContent = `next: ${S.commandText(nx)}, ${p.ops[nx.op].label}`;
    } else {
      $("cmd-next").textContent = tape.halt && tape.halt.code ? `end of tape: the interpreter stops with exit code ${tape.halt.code}` : "end of tape: the program ran past its last command, exit code 0";
    }
  }

  function drawBlocks(vm) {
    const p = T.program, rows = [];
    let b = vm.frame > 0 && vm.last ? p.opBlock[vm.last.op] : -1;
    const chain = [];
    for (; b >= 0; b = p.blocks[b].parent) chain.unshift(b);
    for (const k of chain) {
      const blk = p.blocks[k];
      if (blk.kind === "loop") {
        rows.push(`<div class="blk"><i class="chip s6"></i><span class="kind">Loop</span><span>${esc(p.notes[blk.line] || "line " + (blk.line + 1))}</span>` +
          `<span class="cnt">${vm.entry[k] === vm.pass[k] ? "" : `pass ${fmt(vm.entry[k])} since entry · `}pass ${fmt(vm.pass[k])} of ${fmt(T.tape.passTotal[k])}</span></div>`);
      } else {
        const asked = p.notes[blk.line - 1] && p.notes[blk.line - 1].endsWith("?") ? p.notes[blk.line - 1] : p.notes[blk.line] || "line " + (blk.line + 1);
        const side = blk.elseOp >= 0 && vm.last.op >= blk.elseOp ? "else branch" : "then branch";
        rows.push(`<div class="blk"><i class="chip s6"></i><span class="kind">If</span><span>${esc(asked)}</span><span class="cnt">${side}</span></div>`);
      }
    }
    $("blocks").innerHTML = rows.join("") || '<div class="blk none">top level: no loop or branch around this command</div>';
  }

  function drawIO(vm) {
    const cells = $("incells").children;
    for (let k = 0; k < cells.length; k++) cells[k].className = k < vm.inPos ? (k === vm.inPos - 1 ? "read newest" : "read") : "";
    $("io-sub").textContent = `${vm.inPos} of ${T.input.length} lines read`;
    const out = vm.out.replace(/\n$/, ""), done = vm.out.endsWith("\n"), want = T.want;
    let html = '<div class="hd">Standard output</div>';
    if (!vm.out) html += '<div class="blank">nothing printed yet</div>';
    else {
      const good = want && out === String(want.product);
      html += `<div class="out">${esc(out)}${done && good ? '<span class="rstamp">Checked</span>' : ""}</div>`;
      if (done && want) html += `<div class="blank">${good ? "equals" : "differs from"} ${want.ids.join(" x ")} = ${want.product}, by the rule in Python/solution.py</div>`;
    }
    $("sheet").innerHTML = html;
  }

  function drawListing(vm) {
    const p = T.program, tape = T.tape, f = vm.frame;
    const now = f > 0 ? T.opEls[tape.op[f]] : null, next = f < tape.length ? T.opEls[tape.op[f + 1]] : null;
    if (T.nowEl !== now) { if (T.nowEl) T.nowEl.classList.remove("now"); if (now) now.classList.add("now"); T.nowEl = now; }
    if (T.nextEl !== next) { if (T.nextEl) T.nextEl.classList.remove("nxt"); if (next) next.classList.add("nxt"); T.nextEl = next; }
    const line = T.lineEls[f > 0 ? p.ops[tape.op[f]].line : p.ops[0].line];
    if (T.curLine !== line) {
      if (T.curLine) T.curLine.classList.remove("cur");
      line.classList.add("cur"); T.curLine = line;
      const box = $("listing"), top = line.offsetTop - box.clientHeight * 0.38;
      if (line.offsetTop < box.scrollTop + 30 || line.offsetTop + line.offsetHeight > box.scrollTop + box.clientHeight - 60) box.scrollTop = top;
    }
  }

  function drawDeck(vm) {
    const tape = T.tape, f = vm.frame, width = String(tape.length).length;
    $("vfd-frame").textContent = String(f).padStart(width, "0").replace(/\B(?=(\d{3})+$)/g, ",");
    $("vfd-mode").textContent = state.dir > 0 ? "PLAY" : state.dir < 0 ? "REVERSE" : f === 0 ? "START" : f === tape.length ? "END" : "PAUSE";
    const ph = phaseAt(f), p = T.program;
    const line = f > 0 ? p.ops[tape.op[f]].line : -1;
    $("vfd-where").textContent = (ph >= 0 ? T.lens.phases[ph].name + " · " : "") +
      (line < 0 ? "before the first command" : `line ${line + 1}${p.notes[line] ? ": " + p.notes[line] : ""}`);
    $("k-play").classList.toggle("on", state.dir > 0);
    $("k-rev").classList.toggle("on", state.dir < 0);
    $("k-pause").classList.toggle("on", state.dir === 0);
    $("deck-led").className = "led rose " + (state.dir ? "run" : "idle");
    $("masterLed").className = "led rose " + (state.dir ? "run" : "idle");
  }

  function drawAnnunciator(vm) {
    const last = vm.frame > 0 ? vm.last : null, ph = phaseAt(vm.frame);
    for (const t of $("ann").children) {
      if (t.dataset.stone) t.classList.toggle("on", !!last && +t.dataset.stone === last.color);
      else if (t.dataset.phase) t.classList.toggle("on", +t.dataset.phase === ph);
      else t.classList.toggle("on", !!last && !!(last.crash || last.blocked || last.side || last.partial));
    }
  }

  function render() {
    const vm = T.tape.seek(state.f), ring = T.lens ? ringWords(vm) : null;
    drawDeck(vm); drawTape(); drawFilm(); drawAnnunciator(vm);
    drawField(vm);
    $("field-stamp").textContent = `Field 12 x 6 · collisions so far: ${vm.collisions}` +
      (vm.frame > 0 && vm.last ? ` · ${S.COLORS[vm.last.color]} moved ${S.DIRS[vm.last.dir]}` : "");
    $("field-led").className = $("cmd-led").className = "led " + (vm.frame > 0 && vm.last ? "s" + vm.last.color : "dark");
    if (ring) drawRing(vm, ring);
    drawRingPanels(vm, ring); drawNames(vm, ring); drawStack(vm, ring);
    drawCommand(vm); drawBlocks(vm); drawIO(vm); drawListing(vm);
  }

  // ---- transport -----------------------------------------------------------------------------

  function show(f) {
    state.f = clamp(Math.round(f), 0, T.tape.length);
    render();
    clearTimeout(hashTimer);
    hashTimer = setTimeout(writeHash, 250);
  }
  function go(f) { state.dir = 0; cancelAnimationFrame(raf); state.pos = f; show(f); }

  function setDir(d) {
    if (d === state.dir) return;
    if (d > 0 && state.f >= T.tape.length) state.f = 0;
    if (d < 0 && state.f <= 0) state.f = T.tape.length;
    state.dir = d; state.pos = state.f;
    cancelAnimationFrame(raf);
    if (d) { lastTick = performance.now(); raf = requestAnimationFrame(tick); }
    show(state.f);
  }
  function tick(now) {
    if (!state.dir) return;
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;
    state.pos += state.dir * state.speed * dt;
    const f = clamp(Math.round(state.pos), 0, T.tape.length);
    if (f === 0 && state.dir < 0 || f === T.tape.length && state.dir > 0) { state.dir = 0; show(f); return; }
    if (f !== state.f) show(f);
    raf = requestAnimationFrame(tick);
  }

  function setSpeed(s) {
    state.speed = s;
    document.querySelectorAll("#speeds button").forEach((b) => b.setAttribute("aria-checked", String(+b.dataset.speed === s)));
    writeHash();
  }
  function setUnit(u) {
    state.unit = u;
    document.querySelectorAll("#units button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.unit === u)));
    writeHash();
  }
  function faster(by) { setSpeed(SPEEDS[clamp(SPEEDS.indexOf(state.speed) + by, 0, SPEEDS.length - 1)]); }
  function setTape(id) {
    setDir(0);
    const part = T ? state.f / T.tape.length : 0;
    load(id);
    state.pos = state.f = Math.round(part * T.tape.length);
    show(state.f);
  }

  const ACTIONS = {
    start: () => go(0),
    end: () => go(T.tape.length),
    "unit-back": () => go(T.tape.jump(state.unit, state.f, -1)),
    "unit-fwd": () => go(T.tape.jump(state.unit, state.f, 1)),
    "op-back": () => go(state.f - 1),
    "op-fwd": () => go(state.f + 1),
    rev: () => (state.dir < 0 ? faster(1) : setDir(-1)),
    play: () => (state.dir > 0 ? faster(1) : setDir(1)),
    pause: () => setDir(0),
  };

  function writeHash() {
    const h = `#tape=${state.tape}&f=${state.f}&unit=${state.unit}&speed=${state.speed}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (S.DATA.tapes.some((t) => t.id === q.get("tape"))) state.tape = q.get("tape");
    if (UNITS.some(([u]) => u === q.get("unit"))) state.unit = q.get("unit");
    if (SPEEDS.includes(+q.get("speed"))) state.speed = +q.get("speed");
    return /^\d+$/.test(q.get("f") || "") ? +q.get("f") : 0;
  }

  // ---- pointer and keyboard --------------------------------------------------------------------

  const tip = $("tip");
  function showTip(text, e) {
    tip.textContent = text; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = clamp(e.clientX + 14, 4, window.innerWidth - r.width - 4) + "px";
    tip.style.top = (e.clientY + 18 + r.height > window.innerHeight ? e.clientY - r.height - 10 : e.clientY + 18) + "px";
  }
  const hideTip = () => { tip.hidden = true; };
  function frameText(g) {
    const tape = T.tape, p = T.program;
    if (g < 1) return "frame 0: before the first command";
    const c = tape.command(g), line = p.ops[c.op].line, ph = phaseAt(g);
    return `frame ${fmt(g)}${ph >= 0 ? " · " + T.lens.phases[ph].name : ""}\n${S.commandText(c)}: ${p.ops[c.op].label}\nline ${line + 1}${p.notes[line] ? ": " + p.notes[line] : ""}`;
  }

  function wire() {
    const tapeEl = $("tape"), filmEl = $("film");
    const tapeFrame = (e) => { const r = tapeEl.getBoundingClientRect(); return clamp(Math.round(((e.clientX - r.left) / (r.width - 1)) * T.tape.length), 0, T.tape.length); };
    tapeEl.addEventListener("pointerdown", (e) => { tapeEl.setPointerCapture(e.pointerId); go(tapeFrame(e)); });
    tapeEl.addEventListener("pointermove", (e) => { if (e.buttons & 1) go(tapeFrame(e)); showTip(frameText(tapeFrame(e)), e); });
    tapeEl.addEventListener("pointerleave", hideTip);

    let drag = null;
    const filmFrame = (e) => { const r = filmEl.getBoundingClientRect(); return filmFrameAt(e.clientX - r.left, r.width); };
    filmEl.addEventListener("pointerdown", (e) => { filmEl.setPointerCapture(e.pointerId); drag = { x: e.clientX, f: state.f, g: filmFrame(e), moved: false }; });
    filmEl.addEventListener("pointermove", (e) => {
      if (drag && e.buttons & 1) {
        const d = Math.round((drag.x - e.clientX) / STRIDE);
        if (d) drag.moved = true;
        if (drag.moved) go(clamp(drag.f + d, 0, T.tape.length));
        hideTip();
      } else {
        const g = filmFrame(e);
        if (g >= 0 && g <= T.tape.length) showTip(frameText(g), e); else hideTip();
      }
    });
    filmEl.addEventListener("pointerup", () => { if (drag && !drag.moved) go(clamp(drag.g, 0, T.tape.length)); drag = null; });
    filmEl.addEventListener("pointerleave", hideTip);

    $("ring").addEventListener("pointermove", (e) => {
      if (!T.lens) return;
      const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left - ringGeo.cx, y = e.clientY - r.top - ringGeo.cy;
      const rad = Math.hypot(x, y);
      if (rad < ringGeo.rin || rad > ringGeo.rout + 12) { hideTip(); return; }
      const turn = ((Math.atan2(y, x) + Math.PI / 2) / (2 * Math.PI) + 1) % 1, label = Math.floor(turn * 200);
      const j = clamp(Math.floor((rad - ringGeo.rin) / ringGeo.band), 0, 4);
      const wd = ringWords(T.tape.seek(state.f)).words.find((q) => q.label === label), c = wd ? T.lens.counters(wd.v) : null;
      showTip(`ID ${label * 5 + j} · word ${label}, slot ${j}\n` + (c ? `count ${c[j]}` : wd ? "this word is being unpacked" : "the ring holds no word with this label at this frame"), e);
    });
    $("ring").addEventListener("pointerleave", hideTip);

    $("transport").addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b) ACTIONS[b.dataset.act](); });
    $("speeds").addEventListener("click", (e) => { const b = e.target.closest("[data-speed]"); if (b) setSpeed(+b.dataset.speed); });
    $("units").addEventListener("click", (e) => { const b = e.target.closest("[data-unit]"); if (b) setUnit(b.dataset.unit); });
    $("cassettes").addEventListener("click", (e) => { const b = e.target.closest("[data-tape]"); if (b && b.dataset.tape !== state.tape) setTape(b.dataset.tape); });
    $("ann").addEventListener("click", (e) => {
      const b = e.target.closest("[data-phase]");
      if (b && T.lens) go(T.tape.marks.phase[+b.dataset.phase]);
    });
    $("listing").addEventListener("click", (e) => {
      const el = e.target.closest(".cmd[data-op]");
      if (!el) return;
      const op = +el.dataset.op, tape = T.tape, n = tape.length;
      for (let k = 1; k <= n; k++) {
        const g = ((state.f + k - 1) % n) + 1;
        if (tape.op[g] === op && !(tape.flag[g] & 1)) { go(g); return; }
      }
      showTip("This command never runs on this tape.", e);
      setTimeout(hideTip, 1600);
    });

    window.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      const act = { " ": state.dir ? "pause" : "play", k: "pause", K: "pause", j: "rev", J: "rev", l: "play", L: "play",
        ",": "op-back", ".": "op-fwd", ArrowLeft: "unit-back", ArrowRight: "unit-fwd", Home: "start", End: "end" }[k];
      if (act) {
        // Space would also click a focused button when the key comes up; the deck owns Space.
        if (k === " " && document.activeElement && document.activeElement.tagName === "BUTTON") document.activeElement.blur();
        ACTIONS[act](); e.preventDefault(); return;
      }
      if (k === "-" || k === "_") faster(-1);
      else if (k === "=" || k === "+") faster(1);
      else if (k >= "1" && k <= "5") setUnit(UNITS[+k - 1][0]);
      else if (k === "t" || k === "T") setTape(state.tape === "part1" ? "part2" : "part1");
      else if (k === "m" || k === "M") { state.reduced = !state.reduced; document.body.classList.toggle("reduced", state.reduced); }
    });

    let resizeTimer = 0;
    new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 60); }).observe($("bay"));
  }

  // ---- start ---------------------------------------------------------------------------------

  buildStatic();
  const f0 = readHash();
  load(state.tape);
  state.pos = state.f = clamp(f0, 0, T.tape.length);
  setSpeed(state.speed); setUnit(state.unit);
  document.body.classList.toggle("reduced", state.reduced);
  wire();
  render();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { Object.values(loaded).forEach((t) => { t.strip = null; }); render(); });
  // For the browser console: StonesConsole.tape.seek(f) is the machine at frame f.
  window.StonesConsole = { state, go, get tape() { return T.tape; }, get lens() { return T.lens; } };
})();
