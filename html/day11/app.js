// The Stones console: every panel around a tape (tape.js) of a Day 11 run.
// render() redraws every panel from the machine at the current frame.
(function () {
  "use strict";
  const S = window.Stones;
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => n.toLocaleString("en-US");
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;
  const css = getComputedStyle(document.documentElement);
  const token = (name) => css.getPropertyValue(name).trim();

  const STONE = ["", "--red", "--orange", "--yellow", "--green", "--blue", "--purple"].map((v) => v && token(v));
  const ROSE = token("--rose"), CYAN = token("--cyan"), INK = token("--ink"), DIM = token("--dim"), FAINT = token("--faint");
  const MONO = '"Share Tech Mono", ui-monospace, Menlo, monospace', UI = '"Chakra Petch", system-ui, sans-serif';
  const LETTER = ["", "R", "O", "Y", "G", "B", "P"];
  const DOMAIN = ["", "constants", "comparisons and arrays", "arithmetic", "stack moves", "input and output", "loops and branches"];
  const SPEEDS = [2, 20, 200, 2000, 20000, 200000];
  const SPEED_LABEL = ["2", "20", "200", "2k", "20k", "200k"];
  const STRIDE = 9;             // lower strip: pixels per frame
  const WORK_ROWS = [0, 6, 12]; // stack panel, by part: row slots for the values above the ring
  const CHART_H = 372;          // height of the accumulator chart and of the count chart
  const COUNT_ROWS = 6;         // count list: the item number, then the tallest stretches

  const INPUTS = { example: { title: "Example", file: "Day-11/example" }, larger: { title: "Larger input", file: "Day-11/larger-input" } };
  const VIEWS = ["problem", "example", "larger"];   // one per tab; the last two play a tape on that input
  const SECTIONS = ["setup", "pass", "end", "print"];   // segment kinds, in tape order

  const state = { view: "example", tape: "part1", f: 0, pos: 0, dir: 0, speed: 200 };
  const loaded = {};
  let T = null;                 // the loaded tape and what was built for it
  const memo = {};              // per input: the part and frame its tab last showed
  let raf = 0, lastTick = 0, hashTimer = 0, viewTicket = 0, countsShown = "";

  function hex(c) { return [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); }
  function mix(a, b, t) {
    const A = hex(a), B = hex(b);
    return "rgb(" + A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(",") + ")";
  }
  function rgba(c, alpha) { return `rgba(${hex(c).join(",")},${alpha})`; }
  const big = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  // ---- loading a tape ----------------------------------------------------------------------

  // The tape of program id (part1, part2) on input inputId (example, larger), run once and kept.
  function load(inputId, id) {
    const key = inputId + ":" + id;
    if (!loaded[key]) {
      const meta = S.DATA.tapes.find((t) => t.id === id);
      const program = S.compile(meta.lines.join("\n"));
      let lens = null;
      try { lens = S.day11Lens(program); } catch (e) { console.warn(e.message); }
      const instrs = S.day11Parse(S.DATA.inputs[inputId]), input = S.day11Shape(instrs);
      const tape = new S.Tape(program, input, lens);
      const lineStart = new Uint8Array(tape.length + 2);   // 1 where the command that makes frame g starts a source line
      tape.marks.line.forEach((f) => { if (f < tape.length) lineStart[f + 1] = 1; });
      const t = { key, inputId, id, meta, program, lens, instrs, input, tape, lineStart, strip: null, axes: [], counts: [] };
      t.segs = lens ? lens.segments(tape) : [{ f: 0, kind: "setup", i: -1 }];
      if (lens) {
        t.plain = S.day11Plain(instrs, lens.item, lens.zeros);
        t.want = meta.part === 1 ? t.plain.accs[instrs.length] : t.plain.count;
        if (meta.part === 1) {
          // Chart range: every acc the run reaches and every number a condition tests.
          const xs = lens.rec.accs.map(Number).concat(instrs.filter((q) => q.side !== 0n).map((q) => Number(q.side * q.limit)));
          const lo = Math.min(...xs), hi = Math.max(...xs), pad = Math.max(1, (hi - lo) * 0.05);
          t.x0 = lo - pad; t.x1 = hi + pad;
        } else {
          t.profs = lens.rec.raw.map(S.day11Profile);
          t.runs = t.profs.map(S.day11Runs);
          t.maxCount = Math.max(1, ...t.runs.flat().map((r) => Number(r.count)));
          t.maxPairs = Math.max(1, ...lens.rec.raw.map((r) => r.length));
        }
      }
      loaded[key] = t;
    }
    T = loaded[key];
    state.tape = id;
    const part = T.meta.part, N = T.instrs.length;
    buildListing();
    $("instrs").innerHTML = T.instrs.map((q, k) =>
      `<div class="in" data-i="${k}"><span class="no">${k + 1}</span><span class="t">${esc(q.text)}</span><span class="res"></span></div>`).join("") +
      `<div class="in" data-i="${N}"><span class="no">end</span><span class="t">0, the end marker</span><span class="res"></span></div>`;
    $("instrs").scrollTop = 0;
    T.rowEls = [...$("instrs").children];
    T.rowState = [];
    $("mod-acc").hidden = part !== 1;
    $("mod-ring").hidden = part !== 2;
    if (!T.lens) $("acc-note").textContent = $("ring-note").textContent = "This program lacks the comments the chart reads.";
    $("jumps").innerHTML = T.lens ? SECTIONS.map((kind, k) => `<button data-section="${k}"><kbd>${k + 1}</kbd>${sectionName(kind)}</button>`).join("") : "";
    $("nz").style.minHeight = COUNT_ROWS * 21 - 4 + "px";
    $("bay-sub").textContent = `${INPUTS[inputId].title}, ${fmt(N)} instructions · ${T.meta.title}: ${T.meta.sub}`;
    $("deck-sub").textContent = `${fmt(T.tape.length)} frames, one per command`;
    $("list-sub").textContent = `${T.meta.file} · ${fmt(T.program.ops.length)} commands`;
    $("vfd-total").textContent = "/ " + fmt(T.tape.length);
    $("vfd-frame").style.width = fmt(T.tape.length).length + "ch";   // room for the largest frame number
    $("tape").setAttribute("aria-valuemax", T.tape.length);
    document.querySelectorAll(".cass").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tape === id)));
  }

  // ---- segments: setup, one pass per instruction, the end marker's pass, print ------------------

  function segAt(f) {
    const s = T.segs;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid].f <= f) lo = mid; else hi = mid - 1; }
    return s[lo];
  }
  function sectionName(kind) {
    return kind === "setup" ? "Setup" : kind === "pass" ? "Instructions" : kind === "print" ? "Print" : T.meta.part === 1 ? "End marker" : "Count";
  }
  const segName = (seg) => (seg.kind === "pass" ? `Instruction ${seg.i + 1} of ${T.instrs.length}` : sectionName(seg.kind));

  // ---- static parts: lamps, controls, listing --------------------------------------------------

  function buildStatic() {
    $("lamps").innerHTML = [1, 2, 3, 4, 5, 6].map((c) =>
      `<div class="lamp s${c}" data-stone="${c}" title="${DOMAIN[c]}"><i></i>${S.COLORS[c]}</div>`).join("");
    $("speeds").innerHTML = SPEEDS.map((s, k) => `<button role="radio" data-speed="${s}">${SPEED_LABEL[k]}</button>`).join("");
    $("cassettes").innerHTML = S.DATA.tapes.map((t) =>
      `<button class="cass" role="radio" data-tape="${t.id}"><b>${t.title}</b>${t.sub}<i>${t.file}</i></button>`).join("");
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

  // ---- canvases ------------------------------------------------------------------------------

  function fit(canvas, h) {
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; canvas.style.height = h + "px"; }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h, dpr };
  }
  // Round axis values from lo to hi, about n of them.
  function ticks(lo, hi, n) {
    const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / mag;
    const step = Math.max(1, (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * mag), out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
    return out;
  }

  // Upper strip, the whole tape: segments, stone mix, stack depth, input ticks. Drawn once per width.
  const BAND = { section: [0, 15], mix: [19, 40], depth: [63, 22], ticks: [88, 8] };
  function stripImage(w, dpr) {
    if (T.strip && T.strip.w === w && T.strip.dpr === dpr) return T.strip.canvas;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(96 * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const tape = T.tape, n = tape.length;
    if (T.lens) {
      ctx.font = `600 9px ${UI}`; ctx.textBaseline = "middle";
      T.segs.forEach((seg, k) => {
        const x0 = (Math.max(0, seg.f - 1) / n) * w, x1 = ((k + 1 < T.segs.length ? T.segs[k + 1].f - 1 : n) / n) * w;
        ctx.fillStyle = rgba(CYAN, k % 2 ? 0.2 : 0.11);
        ctx.fillRect(x0, BAND.section[0], Math.max(1, x1 - x0 - 1), BAND.section[1]);
        const pass = seg.kind === "pass", name = pass ? String(seg.i + 1) : sectionName(seg.kind).toUpperCase();
        if (x1 - x0 > ctx.measureText(name).width + (pass ? 7 : 12)) { ctx.fillStyle = CYAN; ctx.fillText(name, x0 + (pass ? 3 : 6), BAND.section[0] + 8); }
      });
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

  // Lower strip: frame g fills one cell, and the playhead sits after frame f.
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
      const cmd = tape.cmd[g], color = STONE[cmd >> 4], dir = (cmd >> 2) & 3, past = g <= state.f;
      ctx.fillStyle = rgba(color, past ? 0.42 : 0.2);
      ctx.fillRect(x, 8, STRIDE - 1, 26);
      ctx.fillStyle = rgba(color, past ? 1 : 0.55);
      if (dir === 0) ctx.fillRect(x, 8, STRIDE - 1, 6);
      else if (dir === 1) ctx.fillRect(x, 28, STRIDE - 1, 6);
      else if (dir === 2) ctx.fillRect(x, 8, 3, 26);
      else ctx.fillRect(x + STRIDE - 4, 8, 3, 26);
      if (T.lineStart[g]) { ctx.fillStyle = rgba(INK, 0.8); ctx.fillRect(x - 1, 36, 1, 7); }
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
    ctx.font = `10px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = FAINT;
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

  // ---- part 1: acc after each instruction ------------------------------------------------------

  // An instruction's numbers are on the stack once all four are read.
  const numbersRead = (vm, i) => vm.inPos >= (i < T.instrs.length ? 4 * i + 4 : 4 * i + 1);
  const testText = (q) => (q.side === 0n ? "no condition" : `acc ${q.side === 1n ? "<" : ">"} ${q.side * q.limit}`);
  const accGeo = { padL: 26, padT: 6, rowH: 1 };

  function drawAcc(vm, st, seg) {
    const { ctx, w, h } = fit($("acc"), CHART_H);
    ctx.clearRect(0, 0, w, h);
    const N = T.instrs.length, G = accGeo, padR = 10, padB = 22, pw = w - G.padL - padR;
    const rowH = G.rowH = (h - G.padT - padB) / (N + 1), y1 = h - padB;
    const X = (v) => G.padL + ((Number(v) - T.x0) / (T.x1 - T.x0)) * pw, Y = (r) => G.padT + (r + 0.5) * rowH;
    const accs = T.lens.rec.accs, ran = T.lens.rec.ran, cur = seg.kind === "pass" ? seg.i : -1, gap = rowH > 8 ? 1 : 0.5;

    ctx.font = `10px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const v of ticks(T.x0, T.x1, w < 380 ? 4 : 6)) {
      ctx.fillStyle = rgba(INK, 0.06); ctx.fillRect(Math.round(X(v)), G.padT, 1, y1 - G.padT);
      ctx.fillStyle = FAINT; ctx.fillText(String(v), X(v), h - 10);
    }
    if (cur >= 0) { ctx.fillStyle = rgba(ROSE, 0.1); ctx.fillRect(0, G.padT + (cur + 1) * rowH, w, rowH); }
    // One band per instruction: the acc values for which it runs.
    T.instrs.forEach((q, i) => {
      const y = G.padT + (i + 1) * rowH + gap, bh = rowH - 2 * gap, lit = i < st.done || i === cur;
      ctx.fillStyle = rgba(CYAN, (q.side === 0n ? 0.07 : 0.16) * (lit ? 1 : 0.55));
      if (q.side === 0n) { ctx.fillRect(G.padL, y, pw, bh); return; }
      const edge = clamp(X(Number(q.side * q.limit) - Number(q.side) * 0.5), G.padL, G.padL + pw);
      if (q.side === 1n) ctx.fillRect(G.padL, y, edge - G.padL, bh); else ctx.fillRect(edge, y, G.padL + pw - edge, bh);
      ctx.fillStyle = rgba(CYAN, lit ? 0.9 : 0.45); ctx.fillRect(edge - 0.75, y, 1.5, bh);
    });
    ctx.textAlign = "right"; ctx.fillStyle = FAINT;
    const every = rowH >= 12 ? 1 : rowH >= 7 ? 5 : 10;
    for (let r = 1; r <= N; r++) if (r % every === 0) ctx.fillText(String(r), G.padL - 6, Y(r) + 0.5);
    // The path of acc down the rows.
    const rad = clamp(rowH * 0.32, 1.6, 4);
    for (let k = 1; k <= st.done; k++) {
      ctx.strokeStyle = ran[k - 1] ? INK : rgba(INK, 0.4); ctx.lineWidth = ran[k - 1] ? 1.5 : 1;
      ctx.beginPath(); ctx.moveTo(X(accs[k - 1]), Y(k - 1)); ctx.lineTo(X(accs[k]), Y(k)); ctx.stroke();
    }
    if (accs.length) for (let k = 0; k <= st.done; k++) {
      const x = X(accs[k]), y = Y(k), solid = k === 0 || ran[k - 1];
      ctx.beginPath(); ctx.arc(x, y, rad, 0, 7);
      if (solid) { ctx.fillStyle = INK; ctx.fill(); } else { ctx.fillStyle = "#040605"; ctx.fill(); ctx.strokeStyle = DIM; ctx.lineWidth = 1; ctx.stroke(); }
    }
    // The value on the stack named new: where acc goes if the instruction runs.
    if (cur >= 0 && st.newIdx >= 0 && st.done === cur) {
      const x = X(vm.stack[st.newIdx]), y = Y(cur + 1), d = Math.max(3.5, rad + 1.5);
      ctx.strokeStyle = CYAN; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(X(accs[cur]), Y(cur)); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
      ctx.lineWidth = 1.5; ctx.shadowColor = CYAN; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(x, y - d); ctx.lineTo(x + d, y); ctx.lineTo(x, y + d); ctx.lineTo(x - d, y); ctx.closePath(); ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  function drawAccPanels(vm, st, seg) {
    const led = $("acc-led"), note = $("acc-note"), N = T.instrs.length, accs = T.lens.rec.accs, ran = T.lens.rec.ran;
    const acc = st.accIdx >= 0 ? vm.stack[st.accIdx] : null;
    if (acc === null) {
      led.className = "led dark";
      note.textContent = st.fin ? "The program has printed acc." : vm.inPos ? "A new value is replacing acc." : "No acc on the stack yet.";
    } else if (acc === T.plain.accs[st.done]) {
      led.className = "led lens";
      note.textContent = st.done ? `acc matches solution.py after ${st.done} of ${plural(N, "instruction")}.` : "acc is the item number; no instruction has run yet.";
    } else {
      led.className = "led bad";
      note.textContent = `acc differs from solution.py after ${plural(st.done, "instruction")}.`;
    }
    $("acc-sub").textContent = `${st.done} of ${plural(N, "instruction")} done`;

    const i = seg.kind === "pass" ? seg.i : -1, q = i >= 0 ? T.instrs[i] : null, read = q && numbersRead(vm, i), over = q && st.done > i;
    $("now-sub").textContent = q ? `instruction ${i + 1} of ${N}` : "";
    const before = q ? accs[i] : null, holds = q && q.side * before < q.limit;
    const cells = [
      ["acc", acc === null ? "·" : acc, q ? (over ? "after" : "before") : ""],
      ["condition", !read ? "·" : q.side === 0n ? "none" : holds, read ? (q.side === 0n ? "always runs" : `${before} ${q.side === 1n ? "<" : ">"} ${q.side * q.limit}`) : ""],
      ["new", st.newIdx >= 0 && !over ? vm.stack[st.newIdx] : "·", read ? (q.sign === 1n ? `acc + ${q.add}` : `${q.add} - acc`) : ""],
      ["result", over ? (ran[i] ? "ran" : "skipped") : "·", over ? (ran[i] ? `acc = ${accs[i + 1]}` : "acc stays") : ""],
    ];
    $("now").innerHTML = cells.map(([k, v, e]) =>
      `<div><div class="k">${k}</div><div class="v">${esc(v)}</div><div class="e" title="${esc(e)}">${esc(e) || "&nbsp;"}</div></div>`).join("");
  }

  // ---- part 2: starting values per acc -----------------------------------------------------------

  // The axes for the pass after `done` instructions. Across: one stretch between each two
  // neighboring steps of the counts before and after that instruction; a stretch's width grows
  // with the log of its length, so a long stretch with no step takes little room. Up: the
  // tallest count before or after that instruction.
  function axisFor(done) {
    if (T.axes[done]) return T.axes[done];
    const N = T.instrs.length, item = T.lens.item, set = new Set([item, item + 1n]), END = 2.5;
    const both = done < N ? [done, done + 1] : [done];
    both.forEach((k) => T.profs[k].steps.forEach((s) => set.add(s.p)));
    if (done < N && T.instrs[done].side !== 0n) set.add(S.day11CutOf(T.instrs[done]));
    const top = Math.max(4, ...both.flatMap((k) => T.runs[k].map((r) => Number(r.count))));
    const b = [...set].sort(big), xs = new Float64Array(b.length);
    xs[0] = END;
    for (let i = 1; i < b.length; i++) xs[i] = xs[i - 1] + 1 + Math.log2(Number(b[i] - b[i - 1]));
    const total = xs[b.length - 1] + END;
    for (let i = 0; i < b.length; i++) xs[i] /= total;
    return (T.axes[done] = { b, xs, end: END / total, top });
  }
  // Where the low edge of acc sits on the axis, from 0 to 1.
  function axisX(ax, acc) {
    const { b, xs, end } = ax, m = b.length;
    if (acc <= b[0]) return xs[0] - end * (1 - 1 / (1 + Number(b[0] - acc) / 40));
    if (acc >= b[m - 1]) return xs[m - 1] + end * (1 - 1 / (1 + Number(acc - b[m - 1]) / 40));
    let lo = 0, hi = m - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (b[mid] <= acc) lo = mid; else hi = mid; }
    return xs[lo] + ((xs[lo + 1] - xs[lo]) * Number(acc - b[lo])) / Number(b[lo + 1] - b[lo]);
  }
  function countColor(c) { return mix("#0F4F4B", "#B8FFFA", Math.log2(1 + Number(c)) / Math.log2(1 + T.maxCount)); }
  // The instruction a pass works on, and whether its numbers are in and its new pairs still to come.
  function passOf(vm, ring, seg) {
    const N = T.instrs.length, done = ring.done;
    const q = done < N ? T.instrs[done] : S.day11CountTurn(T.lens.item);
    const live = (seg.kind === "pass" || seg.kind === "end") && seg.i === done && numbersRead(vm, done);
    return { q, live, done, N };
  }
  const ringGeo = { padL: 30, pw: 1, ax: null, done: 0, live: false };

  function drawRing(vm, ring, seg) {
    const { ctx, w, h } = fit($("ring"), CHART_H);
    ctx.clearRect(0, 0, w, h);
    const G = ringGeo, padR = 8, padT = 20, padB = 42, pw = G.pw = w - G.padL - padR, y0 = h - padB, ph = y0 - padT;
    const { q, live, done, N } = passOf(vm, ring, seg), ax = G.ax = axisFor(done), item = T.lens.item;
    G.done = done; G.live = live;
    const X = (acc) => G.padL + axisX(ax, acc) * pw, Y = (c) => y0 - (Number(c) / ax.top) * ph;
    const x0 = G.padL, x1 = G.padL + pw;

    ctx.font = `10px ${MONO}`; ctx.textBaseline = "middle"; ctx.textAlign = "right";
    for (const c of ticks(0, ax.top, 4)) {
      ctx.fillStyle = rgba(INK, 0.07); ctx.fillRect(x0, Math.round(Y(c)), pw, 1);
      ctx.fillStyle = FAINT; ctx.fillText(String(c), x0 - 6, Y(c) + 0.5);
    }
    // The acc values the instruction moves, and the cut at their edge.
    if (live) {
      const cut = q.side === 0n ? null : X(S.day11CutOf(q)), a = q.side === 1n ? x0 : q.side === 0n ? x0 : cut, b = q.side === 1n ? cut : x1;
      ctx.fillStyle = rgba(INK, 0.09); ctx.fillRect(a, padT - 14, b - a, y0 - padT + 14);
      ctx.fillStyle = DIM; ctx.font = `600 9px ${UI}`; ctx.textAlign = q.side === 1n ? "right" : "left";
      const label = done >= N ? "COUNTED" : q.sign === 1n ? `MOVES BY ${q.add}` : `MIRRORS TO ${q.add} - ACC`;
      if (b - a > ctx.measureText(label).width + 10) ctx.fillText(label, q.side === 1n ? b - 5 : a + 5, padT - 7);
      if (cut !== null) {
        ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(cut, padT - 14); ctx.lineTo(cut, y0 + 14); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // Counts after the instructions done so far: one bar per stretch.
    for (const run of T.runs[done]) {
      if (run.count <= 0n) continue;
      const a = run.from === null ? x0 : X(run.from), b = run.to === null ? x1 : X(run.to + 1n), y = Y(run.count);
      ctx.fillStyle = countColor(run.count); ctx.fillRect(a, y, Math.max(0.75, b - a - 0.5), y0 - y);
    }
    const outline = (runs) => {
      ctx.beginPath();
      runs.forEach((run, k) => {
        const a = run.from === null ? x0 : X(run.from), b = run.to === null ? x1 : X(run.to + 1n), y = Y(run.count);
        if (k === 0) ctx.moveTo(a, y); else ctx.lineTo(a, y);
        ctx.lineTo(b, y);
      });
      ctx.stroke();
    };
    if (live && done < N) { ctx.strokeStyle = INK; ctx.lineWidth = 1.25; ctx.setLineDash([3, 3]); outline(T.runs[done + 1]); ctx.setLineDash([]); }
    ctx.fillStyle = rgba(INK, 0.35); ctx.fillRect(x0, y0, pw, 1);
    // The item number: the last turn counts the starting values that reach it.
    const xi = (X(item) + X(item + 1n)) / 2;
    ctx.strokeStyle = rgba(INK, 0.55); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(xi, padT - 2); ctx.lineTo(xi, y0); ctx.stroke();
    ctx.fillStyle = INK; ctx.font = `10px ${MONO}`; ctx.textAlign = xi > x1 - 60 ? "right" : xi < x0 + 60 ? "left" : "center";
    ctx.fillText(`acc ${item}`, xi, 7);

    // Ring pairs as they sit on the stack: a step up or down at p.
    const my = y0 + 9;
    const mark = (pr) => {
      if (pr.p === null || pr.d === null) return;
      const x = X(pr.p), hand = pr.state === "hand", s = hand ? 5.5 : 4, up = pr.d > 0n;
      if (pr.d === 0n) { ctx.fillStyle = rgba(CYAN, 0.45); ctx.fillRect(x - 1, my - 1, 2, 2); return; }
      ctx.beginPath();
      ctx.moveTo(x, up ? my - s : my + s); ctx.lineTo(x + s, up ? my + s : my - s); ctx.lineTo(x - s, up ? my + s : my - s); ctx.closePath();
      if (pr.state === "wait") { ctx.fillStyle = "#040605"; ctx.fill(); ctx.strokeStyle = rgba(CYAN, 0.75); ctx.lineWidth = 1; ctx.stroke(); return; }
      if (hand) {
        ctx.save(); ctx.shadowColor = CYAN; ctx.shadowBlur = 9; ctx.fillStyle = CYAN; ctx.fill(); ctx.restore();
        ctx.fillStyle = rgba(CYAN, 0.6); ctx.fillRect(x - 0.5, padT, 1, y0 - padT);
        return;
      }
      ctx.fillStyle = rgba(CYAN, pr.state === "rest" ? 0.6 : 0.95); ctx.fill();
    };
    ring.pairs.forEach((pr) => { if (pr && pr.state !== "hand") mark(pr); });
    if (ring.hand >= 0 && ring.pairs[ring.hand]) mark(ring.pairs[ring.hand]);

    // Step positions under the axis, as many as fit.
    ctx.font = `10px ${MONO}`; ctx.textAlign = "center"; ctx.fillStyle = FAINT;
    let right = x0 - 4;
    ax.b.forEach((p, k) => {
      const x = G.padL + ax.xs[k] * pw, half = ctx.measureText(String(p)).width / 2;
      ctx.fillRect(Math.round(x), y0 + 1, 1, 3);
      if (x - half < right + 6 || x + half > w - 1) return;
      ctx.fillText(String(p), x, h - 11);
      right = x + half;
    });
  }

  function runLabel(run) {
    if (run.from === null) return run.to === null ? "every acc" : `acc below ${run.to + 1n}`;
    if (run.to === null) return `acc ${run.from} and up`;
    return run.from === run.to ? `acc ${run.from}` : `acc ${run.from} to ${run.to}`;
  }
  function countRows(done) {
    if (T.counts[done]) return T.counts[done];
    const item = T.lens.item, rows = [[`acc ${item}`, "the item number", S.day11CountAt(T.profs[done], item)]];
    T.runs[done].filter((r) => r.count > 0n).sort((a, b) => big(b.count, a.count)).slice(0, COUNT_ROWS - 1)
      .forEach((r) => rows.push([runLabel(r), r.from === null || r.to === null ? "no end" : `${r.to - r.from + 1n} wide`, r.count]));
    return (T.counts[done] = rows.map(([name, wide, c]) =>
      `<span>${name}</span><span class="w">${wide}</span><div class="bar"><i style="width:${(100 * Number(c) / T.maxCount).toFixed(1)}%;background:${countColor(c)}"></i></div><span>${c}</span>`).join(""));
  }

  function drawRingPanels(vm, ring, seg) {
    const led = $("ring-led"), note = $("ring-note"), { q, live, done, N } = passOf(vm, ring, seg), want = T.plain.rings[done];
    if (!ring.n) {
      led.className = "led dark"; note.textContent = "No ring on the stack yet.";
    } else if (ring.fin) {
      const at = vm.sym.lastIndexOf("c"), good = at < 0 || vm.stack[at] === T.plain.count;
      led.className = at < 0 ? "led dark" : good ? "led lens" : "led bad";
      note.textContent = at < 0 ? "The program has printed c." : good ? `c matches solution.py: ${T.plain.count} starting values end at ${T.lens.item}.` : "c differs from solution.py.";
    } else if (ring.stage === 0) {
      const good = ring.n === want.length && ring.pairs.every((pr, k) => pr.d === want[k][0] && pr.p === want[k][1]);
      led.className = good ? "led lens" : "led bad";
      note.textContent = good ? `Ring matches solution.py after ${done} of ${plural(N, "instruction")}.` : `Ring differs from solution.py after ${plural(done, "instruction")}.`;
    } else {
      led.className = "led dark";
      note.textContent = ring.stage === 1 ? `${Math.min(ring.j, ring.n)} of ${plural(ring.n, "pair")} turned.`
        : done < N ? "Every pair turned; the cut's two new pairs come next." : "Every pair counted.";
    }
    $("ring-sub").textContent = `${plural(ring.n, "pair")} · ${done} of ${N} done`;

    const hp = ring.stage === 1 && ring.j < ring.n ? ring.pairs[ring.hand] : null, was = hp ? T.lens.rec.raw[done][ring.hand] : null;
    const moves = was && live ? q.side * was[1] < q.limit : null;
    const show = (v) => (v === null || v === undefined ? "·" : String(v));
    const cells = [
      ["pair", hp ? `${ring.j + 1} of ${ring.n}` : "·", hp ? "from the top" : ""],
      ["d", show(hp && hp.d), hp ? "step height" : ""],
      ["p", show(hp && hp.p), hp ? "acc of step" : ""],
      ["test", moves === null ? "·" : moves ? "moves" : "stays", moves === null ? "" : `${q.side * was[1]} < ${q.limit}`],
    ];
    $("hand-sub").textContent = hp ? (done < N ? `turn for instruction ${done + 1}` : "last turn, for the count") : "";
    $("hand").innerHTML = cells.map(([k, v, e]) =>
      `<div><div class="k">${k}</div><div class="v">${esc(v)}</div><div class="e" title="${esc(e)}">${esc(e) || "&nbsp;"}</div></div>`).join("");
    $("nz-sub").textContent = `after ${done} of ${plural(N, "instruction")}`;
    if (countsShown !== T.key + done) { $("nz").innerHTML = countRows(done); countsShown = T.key + done; }
  }

  // ---- panels: each keeps one height from frame to frame -----------------------------------------

  const NAMES = new Set(["acc", "new", "sign", "add", "side", "limit", "flag", "k", "D", "bal", "h", "u", "t", "q", "d", "p", "c",
    "dA", "cut", "dB", "pB", "junk"]);
  const showValue = (v) => (typeof v === "bigint" || typeof v === "boolean" ? String(v) : S.show(v));

  function drawStack(vm, ring) {
    const n = vm.stack.length, base = T.lens ? T.lens.BASE : 0, slots = WORK_ROWS[T.meta.part];
    const floor = Math.min(n, ring ? ring.floor : base), work = n - floor, rows = [], blank = '<div class="row"></div>';
    const row = (k) => {
      const s = vm.sym[k], isName = NAMES.has(s);
      return `<div class="row"><span class="i">${k}</span><i class="chip s${vm.maker[k]}" title="computed by the ${S.COLORS[vm.maker[k]]} stone"></i>` +
        `<span class="v">${esc(showValue(vm.stack[k]))}</span>` +
        `<span class="n${isName ? " nm" : ""}"${isName && T.lens ? ` title="${esc(T.lens.explain(s, vm.stack[k]))}"` : ""}>${esc(s || "")}</span></div>`;
    };
    rows.push(`<div class="zone">Working values<span>${work > slots ? `top ${slots} of ${work}` : work}</span></div>`);
    for (let slot = 0; slot < slots; slot++) rows.push(n - 1 - slot >= floor ? row(n - 1 - slot) : blank);
    if (ring) {
      const under = floor - base, text = !ring.n ? "not on the stack" : ring.stage === 1
        ? `${ring.n} pairs, ${Math.min(ring.j, ring.n)} turned` : plural(ring.n, "pair");
      rows.push(`<div class="zone">Ring of pairs<span>${text}</span></div>`);
      rows.push(`<div class="row ringrow"><span class="i">${under || ""}</span><div class="ringbar" style="width:${(100 * under / (2 * T.maxPairs)).toFixed(1)}%"></div></div>`);
    }
    if (T.lens) {
      rows.push(`<div class="zone">Setup leftovers<span>stack index 0 to ${base - 1}</span></div>`);
      for (let k = base - 1; k >= 0; k--) rows.push(k < n ? row(k) : blank);
    }
    $("stack").innerHTML = rows.join("");
    $("stack-sub").textContent = plural(n, "value");
  }

  function drawCommand(vm, seg) {
    const p = T.program, tape = T.tape, last = vm.frame > 0 ? vm.last : null;
    for (const lamp of $("lamps").children) lamp.classList.toggle("on", !!last && +lamp.dataset.stone === last.color);
    $("cmd-text").textContent = last ? S.commandText(last) : "start";
    $("cmd-text").className = "cmd-name" + (last ? " s" + last.color : "");
    $("cmd-kind").textContent = last ? DOMAIN[last.color] : "";
    $("cmd-kind").className = "cmd-kind" + (last ? " s" + last.color : "");
    $("cmd-section").textContent = T.lens ? segName(seg).toLowerCase() : "";
    $("cmd-effect").textContent = !last ? "no command has run yet"
      : (last.side ? "pushed by a heavier stone: " : last.partial ? "stopped short by a heavier stone: " : "") + last.text;
    $("cmd-effect").title = $("cmd-effect").textContent;
    const line = last ? p.ops[last.op].line : -1;
    $("cmd-note").textContent = line < 0 ? "" : `line ${line + 1}` + (p.notes[line] ? `: ${p.notes[line]}` : "");
    $("cmd-sub").textContent = last ? `command ${fmt(last.op + 1)} of ${fmt(p.ops.length)}` : `${fmt(p.ops.length)} commands`;
    if (vm.frame < tape.length) {
      const nx = tape.command(vm.frame + 1);
      $("cmd-next").textContent = `next: ${S.commandText(nx)} (${p.ops[nx.op].label})`;
    } else {
      $("cmd-next").textContent = `end of tape, exit code ${tape.halt ? tape.halt.code : 0}`;
    }
  }

  function drawBlocks(vm) {
    const p = T.program, rows = [], chain = [];
    for (let b = vm.frame > 0 && vm.last ? p.opBlock[vm.last.op] : -1; b >= 0; b = p.blocks[b].parent) chain.unshift(b);
    for (const k of chain) {
      const blk = p.blocks[k];
      if (blk.kind === "loop") {
        const pass = vm.entry[k] === vm.pass[k] ? `pass ${fmt(vm.pass[k])} of ${fmt(T.tape.passTotal[k])}` : `pass ${fmt(vm.entry[k])}`;
        rows.push(`<div class="blk"><i class="chip s6"></i><span class="kind">Loop</span><span class="what">${esc(p.notes[blk.line] || "line " + (blk.line + 1))}</span><span class="cnt">${pass}</span></div>`);
      } else {
        const asked = p.notes[blk.line - 1] && p.notes[blk.line - 1].endsWith("?") ? p.notes[blk.line - 1] : p.notes[blk.line] || "line " + (blk.line + 1);
        const side = blk.elseOp >= 0 && vm.last.op >= blk.elseOp ? "else" : "then";
        rows.push(`<div class="blk"><i class="chip s6"></i><span class="kind">If</span><span class="what">${esc(asked)}</span><span class="cnt">${side}</span></div>`);
      }
    }
    $("blocks").innerHTML = rows.join("") || '<div class="blk none">top level</div>';
  }

  const NUMBER_NAMES = ["sign", "add", "side", "limit"];
  function numberMeaning(i, k) {
    const q = T.instrs[i];
    if (!q) return "end marker";
    if (k === 0) return q.sign === 1n ? "acc + X" : "X - acc";
    if (k === 1) return "X";
    if (k === 2) return q.side === 0n ? "no condition" : q.side === 1n ? "if acc < Y" : "if acc > Y";
    return q.side === 0n ? "0 < 1 holds" : q.side === 1n ? "Y" : "-Y";
  }

  function drawIO(vm, seg) {
    const N = T.instrs.length, part = T.meta.part, rec = T.lens ? T.lens.rec : null, done = T.lens ? vm.aux.done : 0;
    const cur = seg.kind === "pass" ? seg.i : seg.kind === "setup" ? -1 : N;
    T.rowEls.forEach((el, k) => {
      let cls = "in" + (vm.inPos > 4 * k ? " read" : "") + (k === cur && seg.kind !== "print" ? " cur" : ""), res = "";
      if (rec && k < done && k < N) {
        if (part === 1) { res = rec.ran[k] ? "ran" : "skipped"; if (rec.ran[k]) cls += " ran"; }
        else { const grew = rec.raw[k + 1].length - rec.raw[k].length; res = grew ? `+${grew} pairs` : ""; }
      }
      if (T.rowState[k] !== cls + res) { el.className = cls; el.lastChild.textContent = res; T.rowState[k] = cls + res; }
    });
    const box = $("instrs");
    if (cur >= 0 && box.scrollHeight > box.clientHeight) {   // keep the instruction in progress in view, two rows below the top
      const el = T.rowEls[cur];
      if (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop - 2 * (el.offsetHeight + 2);
    }
    $("io-sub").textContent = `${vm.inPos} of ${T.input.length} numbers read`;
    $("nums-sub").textContent = cur < 0 ? "" : cur < N ? `instruction ${cur + 1} of ${N}` : "end marker";
    $("nums").innerHTML = NUMBER_NAMES.map((name, k) => {
      const at = 4 * cur + k, read = cur >= 0 && at < T.input.length && vm.inPos > at;
      return `<div class="${read && vm.inPos - 1 === at ? "new" : ""}"><div class="k">${name}</div><div class="v">${read ? esc(T.input[at]) : "·"}</div>` +
        `<div class="e">${read ? numberMeaning(cur, k) : "&nbsp;"}</div></div>`;
    }).join("");

    const out = vm.out.replace(/\n$/, ""), finished = vm.out.endsWith("\n"), want = T.want;
    const good = finished && want !== undefined && out === String(want);
    $("sheet").innerHTML = '<div class="hd">Output</div>' +
      (vm.out ? `<div class="out">${esc(out)}${good ? '<span class="rstamp">Checked</span>' : ""}</div>` : '<div class="blank">nothing printed yet</div>') +
      (finished && want !== undefined ? `<div class="blank">${good ? `same ${part === 1 ? "location" : "count"} as solution.py` : `solution.py gives ${want}`}</div>` : "");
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
      const box = $("listing");
      if (line.offsetTop < box.scrollTop + 30 || line.offsetTop + line.offsetHeight > box.scrollTop + box.clientHeight - 60) {
        box.scrollTop = line.offsetTop - box.clientHeight * 0.38;
      }
    }
  }

  function drawDeck(vm, seg) {
    const tape = T.tape, f = vm.frame, p = T.program;
    $("vfd-frame").textContent = fmt(f);
    $("vfd-mode").textContent = state.dir > 0 ? "PLAY" : state.dir < 0 ? "REVERSE" : f === 0 ? "START" : f === tape.length ? "END" : "PAUSE";
    const line = f > 0 ? p.ops[tape.op[f]].line : -1;
    $("vfd-where").textContent = (T.lens ? segName(seg) + " · " : "") +
      (line < 0 ? "before the first command" : `line ${line + 1}${p.notes[line] ? ": " + p.notes[line] : ""}`);
    $("k-play").classList.toggle("on", state.dir > 0);
    $("k-rev").classList.toggle("on", state.dir < 0);
    $("k-pause").classList.toggle("on", state.dir === 0);
    $("deck-led").className = $("masterLed").className = "led " + (state.dir ? "run" : "idle");
    for (const b of $("jumps").children) b.setAttribute("aria-current", String(SECTIONS[+b.dataset.section] === seg.kind));
  }

  function render() {
    if (!T || state.view === "problem") return;
    const vm = T.tape.seek(state.f), seg = segAt(state.f), part = T.meta.part;
    const ring = T.lens && part === 2 ? T.lens.ring(vm) : null;
    drawDeck(vm, seg); drawTape(); drawFilm();
    drawCommand(vm, seg); drawField(vm); drawIO(vm, seg);
    if (T.lens && part === 1) { const st = T.lens.state(vm); drawAcc(vm, st, seg); drawAccPanels(vm, st, seg); }
    if (ring) { drawRing(vm, ring, seg); drawRingPanels(vm, ring, seg); }
    drawStack(vm, ring); drawBlocks(vm); drawListing(vm);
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
  function faster(by) { setSpeed(SPEEDS[clamp(SPEEDS.indexOf(state.speed) + by, 0, SPEEDS.length - 1)]); }
  // Lands on the frame made by the section's first command, so the panels already show that section.
  function jumpTo(section) {
    const seg = T.segs.find((s) => s.kind === SECTIONS[section]);
    if (seg) go(seg.f);
  }
  // The start of the segment before or after the playhead: setup, each instruction's pass, the end marker's pass, print.
  function segStep(dir) {
    const s = T.segs;
    if (dir > 0) { const nx = s.find((g) => g.f > state.f); go(nx ? nx.f : T.tape.length); return; }
    let k = s.length - 1;
    while (k > 0 && s[k].f >= state.f) k--;
    go(s[k].f);
  }
  function setTape(id) {
    state.dir = 0; cancelAnimationFrame(raf);
    const part = T ? state.f / T.tape.length : 0;
    load(T.inputId, id);
    state.pos = state.f = Math.round(part * T.tape.length);
    show(state.f);
  }

  // A tab: the problem sheet, or the console on one input at the part and frame that tab last showed.
  function setView(v) {
    if (!VIEWS.includes(v)) v = "example";
    state.dir = 0; cancelAnimationFrame(raf);
    if (T && state.view !== "problem") memo[T.inputId] = { tape: T.id, f: state.f };
    state.view = v;
    const ticket = ++viewTicket;
    VIEWS.forEach((k, i) => {
      const tab = $("tab-" + k);
      tab.setAttribute("aria-selected", String(k === v));
      tab.tabIndex = k === v ? 0 : -1;
      if (k === v) $("sheetNo").textContent = String(i + 1).padStart(2, "0");
    });
    $("bay-problem").hidden = v !== "problem";
    $("bay").hidden = v === "problem";
    hideTip();
    if (v === "problem") { writeHash(); return; }
    const m = memo[v] || { tape: state.tape, f: 0 };
    const enter = () => {
      if (ticket !== viewTicket) return;
      if (!T || T.key !== v + ":" + m.tape) load(v, m.tape);
      state.pos = state.f = clamp(m.f, 0, T.tape.length);
      show(state.f);
    };
    if (loaded[v + ":" + m.tape] || !T) { enter(); return; }
    // A first run of a long tape takes a moment; let the deck say so before it starts.
    $("vfd-mode").textContent = "LOADING";
    $("bay-sub").textContent = `${INPUTS[v].title}, ${fmt(S.DATA.inputs[v].length)} instructions · running ${S.DATA.tapes.find((t) => t.id === m.tape).title}`;
    requestAnimationFrame(() => setTimeout(enter, 0));
  }

  const ACTIONS = {
    start: () => go(0),
    end: () => go(T.tape.length),
    "seg-back": () => segStep(-1),
    "seg-fwd": () => segStep(1),
    "line-back": () => go(T.tape.jump("line", state.f, -1)),
    "line-fwd": () => go(T.tape.jump("line", state.f, 1)),
    "op-back": () => go(state.f - 1),
    "op-fwd": () => go(state.f + 1),
    rev: () => (state.dir < 0 ? faster(1) : setDir(-1)),
    play: () => (state.dir > 0 ? faster(1) : setDir(1)),
    pause: () => setDir(0),
  };

  function writeHash() {
    const h = state.view === "problem" ? "#view=problem" : `#view=${state.view}&tape=${state.tape}&f=${state.f}&speed=${state.speed}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (VIEWS.includes(q.get("view"))) state.view = q.get("view");
    if (S.DATA.tapes.some((t) => t.id === q.get("tape"))) state.tape = q.get("tape");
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
    const c = tape.command(g), line = p.ops[c.op].line;
    return `frame ${fmt(g)}${T.lens ? " · " + segName(segAt(g)) : ""}\n${S.commandText(c)} (${p.ops[c.op].label})\nline ${line + 1}${p.notes[line] ? ": " + p.notes[line] : ""}`;
  }
  // The row of the accumulator chart under the pointer.
  function accTip(e) {
    const r = e.currentTarget.getBoundingClientRect(), row = Math.floor((e.clientY - r.top - accGeo.padT) / accGeo.rowH);
    const N = T.instrs.length, rec = T.lens.rec, done = T.tape.seek(state.f).aux.done;
    if (row < 0 || row > N) { hideTip(); return; }
    if (row === 0) { showTip(`start: acc = ${T.lens.item}, the item number`, e); return; }
    const q = T.instrs[row - 1], head = `instruction ${row}: ${q.text}\n`;
    if (done < row) showTip(head + "not reached yet", e);
    else showTip(head + (rec.ran[row - 1] ? `ran: acc ${rec.accs[row - 1]} -> ${rec.accs[row]}` : `${testText(q)} is false: acc stays ${rec.accs[row]}`), e);
  }
  // The stretch of the count chart under the pointer.
  function ringTip(e) {
    const G = ringGeo, ax = G.ax;
    if (!ax) return;
    const r = e.currentTarget.getBoundingClientRect(), u = (e.clientX - r.left - G.padL) / G.pw;
    if (u < 0 || u > 1) { hideTip(); return; }
    let k = -1;
    while (k + 1 < ax.b.length && ax.xs[k + 1] <= u) k++;
    const from = k < 0 ? null : ax.b[k], to = k + 1 < ax.b.length ? ax.b[k + 1] - 1n : null, at = from === null ? to : from;
    const n = (c) => `${c} starting ${c === 1n ? "value" : "values"}`;
    let text = `${runLabel({ from, to })}\nnow: ${n(S.day11CountAt(T.profs[G.done], at))}`;
    if (G.live && G.done < T.instrs.length) text += `\nafter instruction ${G.done + 1}: ${n(S.day11CountAt(T.profs[G.done + 1], at))}`;
    showTip(text, e);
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

    $("acc").addEventListener("pointermove", (e) => { if (T.lens) accTip(e); });
    $("acc").addEventListener("pointerleave", hideTip);
    $("ring").addEventListener("pointermove", (e) => { if (T.lens) ringTip(e); });
    $("ring").addEventListener("pointerleave", hideTip);

    $("transport").addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b) ACTIONS[b.dataset.act](); });
    $("speeds").addEventListener("click", (e) => { const b = e.target.closest("[data-speed]"); if (b) setSpeed(+b.dataset.speed); });
    $("jumps").addEventListener("click", (e) => { const b = e.target.closest("[data-section]"); if (b) jumpTo(+b.dataset.section); });
    $("instrs").addEventListener("click", (e) => {
      const el = e.target.closest("[data-i]"), seg = el && T.segs.find((s) => (s.kind === "pass" || s.kind === "end") && s.i === +el.dataset.i);
      if (seg) go(seg.f);
    });
    document.querySelector(".tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b && b.dataset.view !== state.view) setView(b.dataset.view); });
    $("cassettes").addEventListener("click", (e) => { const b = e.target.closest("[data-tape]"); if (b && b.dataset.tape !== state.tape) setTape(b.dataset.tape); });
    $("listing").addEventListener("click", (e) => {
      const el = e.target.closest(".cmd[data-op]");
      if (!el) return;
      const op = +el.dataset.op, tape = T.tape, n = tape.length;
      for (let k = 1; k <= n; k++) {
        const g = ((state.f + k - 1) % n) + 1;
        if (tape.op[g] === op && !(tape.flag[g] & 1)) { go(g); return; }
      }
      showTip("never runs on this tape", e);
      setTimeout(hideTip, 1600);
    });

    window.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || state.view === "problem" || !T) return;
      const k = e.key;
      const act = { " ": state.dir ? "pause" : "play", k: "pause", K: "pause", j: "rev", J: "rev", l: "play", L: "play",
        ",": "op-back", ".": "op-fwd", ArrowLeft: "line-back", ArrowRight: "line-fwd", "[": "seg-back", "]": "seg-fwd", Home: "start", End: "end" }[k];
      if (act) {
        // Space would also click a focused button when the key comes up; the deck owns Space.
        if (k === " " && document.activeElement && document.activeElement.tagName === "BUTTON") document.activeElement.blur();
        ACTIONS[act](); e.preventDefault(); return;
      }
      if (k === "-" || k === "_") faster(-1);
      else if (k === "=" || k === "+") faster(1);
      else if (k >= "1" && k <= String(SECTIONS.length)) jumpTo(+k - 1);
      else if (k === "t" || k === "T") setTape(state.tape === "part1" ? "part2" : "part1");
    });

    let resizeTimer = 0;
    new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 60); }).observe($("bay"));
  }

  // ---- start ---------------------------------------------------------------------------------

  buildStatic();
  const f0 = readHash();
  if (state.view !== "problem") {
    load(state.view, state.tape);
    state.pos = state.f = clamp(f0, 0, T.tape.length);
  }
  wire();
  setView(state.view);
  setSpeed(state.speed);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { Object.values(loaded).forEach((t) => { t.strip = null; }); render(); });
  // For the browser console: StonesConsole.tape.seek(f) is the machine at frame f.
  window.StonesConsole = { state, go, get tape() { return T.tape; }, get lens() { return T.lens; } };
})();
