// The Stones console: every panel around a tape (tape.js) of a Day 1 run.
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
  const WORK_ROWS = 10;         // stack panel: row slots for the values above the ring

  const INPUTS = { example: { title: "Example", file: "Day-01/example" }, larger: { title: "Larger input", file: "Day-01/larger-input" } };
  const VIEWS = ["problem", "example", "larger"];   // one per tab; the last two play a tape on that input
  const MANY = 48;              // input panel: with more lines than this, the cells scroll

  const state = { view: "example", tape: "part1", f: 0, pos: 0, dir: 0, speed: 200 };
  const loaded = {};
  let T = null;                 // the loaded tape and what was built for it
  const memo = {};              // per input: the part and frame its tab last showed
  let raf = 0, lastTick = 0, hashTimer = 0, viewTicket = 0;

  function hex(c) { return [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); }
  function mix(a, b, t) {
    const A = hex(a), B = hex(b);
    return "rgb(" + A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(",") + ")";
  }
  function rgba(c, alpha) { return `rgba(${hex(c).join(",")},${alpha})`; }

  // ---- loading a tape ----------------------------------------------------------------------

  // The tape of program id (part1, part2) on input inputId (example, larger), run once and kept.
  function load(inputId, id) {
    const key = inputId + ":" + id;
    if (!loaded[key]) {
      const meta = S.DATA.tapes.find((t) => t.id === id);
      const program = S.compile(meta.lines.join("\n"));
      let lens = null;
      try { lens = S.day01Lens(program); } catch (e) { console.warn(e.message); }
      const lines = S.DATA.inputs[inputId].length, input = S.DATA.inputs[inputId].concat(["-1"]);
      const tape = new S.Tape(program, input, lens);
      const lineStart = new Uint8Array(tape.length + 2);   // 1 where the command that makes frame g starts a source line
      tape.marks.line.forEach((f) => { if (f < tape.length) lineStart[f + 1] = 1; });
      const final = S.day01Tally(input, input.length);
      loaded[key] = { key, inputId, id, meta, program, lens, input, lines, tape, lineStart, want: S.day01Expected(input, meta.part),
        maxCount: Math.max(1, ...final), ids: final.reduce((n, c) => n + (c ? 1 : 0), 0), strip: null };
    }
    T = loaded[key];
    state.tape = id;
    buildListing();
    $("incells").innerHTML = T.input.map((line) => `<span>${esc(line)}</span>`).join("");
    $("incells").classList.toggle("many", T.input.length > MANY);
    $("incells").scrollTop = 0;
    $("jumps").innerHTML = T.lens ? T.lens.phases.map((name, k) => `<button data-phase="${k}"><kbd>${k + 1}</kbd>${name}</button>`).join("") : "";
    $("nz").style.minHeight = clamp(T.ids, 1, 12) * 21 - 4 + "px";
    $("bay-sub").textContent = `${INPUTS[inputId].title}, ${fmt(T.lines)} lines · ${T.meta.title}: ${T.meta.sub}`;
    $("deck-sub").textContent = `${fmt(T.tape.length)} frames, one per command`;
    $("list-sub").textContent = `${T.meta.file} · ${fmt(T.program.ops.length)} commands`;
    $("vfd-total").textContent = "/ " + fmt(T.tape.length);
    $("vfd-frame").style.width = fmt(T.tape.length).length + "ch";   // room for the largest frame number
    $("tape").setAttribute("aria-valuemax", T.tape.length);
    document.querySelectorAll(".cass").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tape === id)));
  }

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

  // Section of the command that made frame f, or -1 without a reading of the program.
  function sectionAt(f) {
    if (!T.lens) return -1;
    return f === 0 ? 0 : T.lens.phaseOfOp[T.tape.op[f]];
  }

  // Upper strip, the whole tape: sections, stone mix, stack depth, input ticks. Drawn once per width.
  const BAND = { section: [0, 15], mix: [19, 40], depth: [63, 22], ticks: [88, 8] };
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
        const x0 = (m[k] / n) * w, x1 = (m[k + 1] / n) * w, sec = sectionAt(Math.min(n, m[k] + 1));
        ctx.fillStyle = rgba(CYAN, sec % 2 ? 0.2 : 0.11);
        ctx.fillRect(x0, BAND.section[0], Math.max(1, x1 - x0 - 1), BAND.section[1]);
        const name = T.lens.phases[sec].toUpperCase();
        if (x1 - x0 > ctx.measureText(name).width + 12) { ctx.fillStyle = CYAN; ctx.fillText(name, x0 + 6, BAND.section[0] + 8); }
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

    ctx.font = `10px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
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
    ctx.fillStyle = DIM; ctx.font = `600 10px ${UI}`;
    ctx.fillText(has ? "HEAD WORD" : "NO RING", G.cx, G.cy - 30);
    if (has) {
      ctx.fillStyle = INK; ctx.font = `36px ${MONO}`; ctx.fillText(String(r.head), G.cx, G.cy);
      ctx.fillStyle = DIM; ctx.font = `12.5px ${MONO}`; ctx.fillText(`IDs ${r.head * 5} to ${r.head * 5 + 4}`, G.cx, G.cy + 27);
    }
  }

  // ---- panels: each keeps one height from frame to frame -----------------------------------------

  const NAMES = new Set(["k", "p", "x", "w", "t", "j", "pow", "id", "rest", "c", "y", "A", "B", "C", "product", "word", "junk"]);
  const showValue = (v) => (typeof v === "bigint" || typeof v === "boolean" ? String(v) : S.show(v));

  function drawStack(vm, ring) {
    const n = vm.stack.length, base = T.lens ? T.lens.BASE : 0, ringN = ring ? ring.r.n : 0;
    const floor = Math.min(n, base + ringN), work = n - floor, rows = [], blank = '<div class="row"></div>';
    const row = (k) => {
      const s = vm.sym[k], isName = NAMES.has(s);
      return `<div class="row"><span class="i">${k}</span><i class="chip s${vm.maker[k]}" title="computed by the ${S.COLORS[vm.maker[k]]} stone"></i>` +
        `<span class="v">${esc(showValue(vm.stack[k]))}</span>` +
        `<span class="n${isName ? " nm" : ""}"${isName && T.lens ? ` title="${esc(T.lens.explain(s, vm.stack[k]))}"` : ""}>${esc(s || "")}</span></div>`;
    };
    rows.push(`<div class="zone">Working values<span>${work > WORK_ROWS ? `top ${WORK_ROWS} of ${work}` : work}</span></div>`);
    for (let slot = 0; slot < WORK_ROWS; slot++) rows.push(n - 1 - slot >= floor ? row(n - 1 - slot) : blank);
    if (T.lens) {
      rows.push(`<div class="zone">Counter ring<span>${ringN ? `${ringN} words, word ${ring.r.top} on top` : "not on the stack"}</span></div>`);
      rows.push(`<div class="row ringrow"><span class="i">${ringN || ""}</span><div class="ringbar" style="width:${(ringN / 2).toFixed(1)}%"></div></div>`);
      rows.push(`<div class="zone">Setup leftovers<span>stack index 0 to ${base - 1}</span></div>`);
      for (let k = base - 1; k >= 0; k--) rows.push(k < n ? row(k) : blank);
    }
    $("stack").innerHTML = rows.join("");
    $("stack-sub").textContent = plural(n, "value");
  }

  function drawRingPanels(vm, ring) {
    const led = $("check-led"), note = $("check-note");
    if (!ring) {
      led.className = "led dark"; note.textContent = "This program lacks the comments the ring view reads.";
      $("ring-sub").textContent = $("head-sub").textContent = $("nz-sub").textContent = "";
      $("headword").innerHTML = $("nz").innerHTML = "";
      return;
    }
    const lens = T.lens, { r, words } = ring, has = r.n > 0 || r.out;
    const rc = lens.recount(vm), read = Math.min(vm.inPos, T.lines);
    if (!rc.words) {
      led.className = "led dark";
      note.textContent = vm.inPos ? "The ring is unpacked." : "No ring on the stack yet.";
    } else if (rc.state === "lock") {
      led.className = "led lens";
      note.textContent = read ? `Counters match a recount of the ${plural(read, "input line")} read.` : "Every counter is 0; no input read yet.";
    } else if (rc.state === "hand") {
      led.className = "led dark";
      note.textContent = `Line ${vm.inPos} is read and not yet counted.`;
    } else {
      led.className = "led bad";
      note.textContent = "Counters differ from a recount of the input lines read.";
    }
    $("ring-sub").textContent = `${r.n + (r.out && r.out !== 3 ? 1 : 0)} of 200 words on the stack`;
    $("head-sub").textContent = has ? `word ${r.head}, IDs ${r.head * 5} to ${r.head * 5 + 4}` : "";

    const head = words.find((wd) => wd.label === r.head), c = head ? lens.counters(head.v) : null;
    const xi = named(vm, "x", r.base + r.n), idi = named(vm, "id", r.base + r.n);
    let aim = -1;
    if (xi >= 0 && typeof vm.stack[xi] === "bigint" && vm.stack[xi] >= 0n && vm.stack[xi] / 5n === BigInt(r.head)) aim = Number(vm.stack[xi] % 5n);
    else if (r.out === 3 && idi >= 0 && vm.stack[idi] / 5n === BigInt(r.head)) aim = Number(vm.stack[idi] % 5n);
    $("headword").innerHTML = [0, 1, 2, 3, 4].map((j) =>
      `<div class="${j === aim ? "aim" : ""}"><div class="k">ID ${has ? r.head * 5 + j : "·"}</div><div class="v">${c ? c[j] : "·"}</div><div class="e">slot ${j}</div></div>`).join("");

    const nz = [];
    for (const wd of words) {
      const cs = lens.counters(wd.v);
      if (cs) cs.forEach((cnt, j) => { if (cnt) nz.push([wd.label * 5 + j, wd.label, j, cnt]); });
    }
    nz.sort((a, b) => a[0] - b[0]);
    $("nz-sub").textContent = nz.length ? plural(nz.length, "ID") : "";
    $("nz").innerHTML = nz.length ? nz.slice(0, 12).map(([id, wl, j, cnt]) =>
      `<span>ID ${id}</span><span class="w">word ${wl}, slot ${j}</span><div class="bar"><i style="width:${(100 * cnt / T.maxCount).toFixed(1)}%;background:${countColor(cnt)}"></i></div><span>${cnt}</span>`).join("")
      : `<span class="none">${has ? "all counters on the ring are 0" : "no ring on the stack"}</span>`;
  }

  function drawCommand(vm) {
    const p = T.program, tape = T.tape, last = vm.frame > 0 ? vm.last : null, sec = sectionAt(vm.frame);
    for (const lamp of $("lamps").children) lamp.classList.toggle("on", !!last && +lamp.dataset.stone === last.color);
    $("cmd-text").textContent = last ? S.commandText(last) : "start";
    $("cmd-text").className = "cmd-name" + (last ? " s" + last.color : "");
    $("cmd-kind").textContent = last ? DOMAIN[last.color] : "";
    $("cmd-kind").className = "cmd-kind" + (last ? " s" + last.color : "");
    $("cmd-section").textContent = sec >= 0 ? T.lens.phases[sec].toLowerCase() : "";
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

  function drawIO(vm) {
    const box = $("incells"), cells = box.children;
    for (let k = 0; k < cells.length; k++) cells[k].className = k < vm.inPos ? (k === vm.inPos - 1 ? "read newest" : "read") : "";
    if (cells.length > MANY) {     // keep the newest line read in view, one whole row below the top
      const el = cells[Math.max(0, vm.inPos - 1)];
      if (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop - el.offsetHeight - 7;
    }
    $("io-sub").textContent = `${vm.inPos} of ${T.input.length} lines read`;
    const out = vm.out.replace(/\n$/, ""), done = vm.out.endsWith("\n"), want = T.want;
    const good = done && want && out === String(want.product);
    $("sheet").innerHTML = '<div class="hd">Output</div>' +
      (vm.out ? `<div class="out">${esc(out)}${good ? '<span class="rstamp">Checked</span>' : ""}</div>` : '<div class="blank">nothing printed yet</div>') +
      (done && want ? `<div class="blank">${good ? `${want.ids.join(" x ")}, same as solution.py` : `solution.py gives ${want.product}`}</div>` : "");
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

  function drawDeck(vm) {
    const tape = T.tape, f = vm.frame, p = T.program, sec = sectionAt(f);
    $("vfd-frame").textContent = fmt(f);
    $("vfd-mode").textContent = state.dir > 0 ? "PLAY" : state.dir < 0 ? "REVERSE" : f === 0 ? "START" : f === tape.length ? "END" : "PAUSE";
    const line = f > 0 ? p.ops[tape.op[f]].line : -1;
    $("vfd-where").textContent = (sec >= 0 ? T.lens.phases[sec] + " · " : "") +
      (line < 0 ? "before the first command" : `line ${line + 1}${p.notes[line] ? ": " + p.notes[line] : ""}`);
    $("k-play").classList.toggle("on", state.dir > 0);
    $("k-rev").classList.toggle("on", state.dir < 0);
    $("k-pause").classList.toggle("on", state.dir === 0);
    $("deck-led").className = $("masterLed").className = "led " + (state.dir ? "run" : "idle");
    for (const b of $("jumps").children) b.setAttribute("aria-current", String(+b.dataset.phase === sec));
  }

  function render() {
    if (!T || state.view === "problem") return;
    const vm = T.tape.seek(state.f), ring = T.lens ? ringWords(vm) : null;
    drawDeck(vm); drawTape(); drawFilm();
    drawCommand(vm); drawField(vm); drawIO(vm);
    if (ring) drawRing(vm, ring);
    drawRingPanels(vm, ring);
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
  function jumpTo(section) { if (T.lens && section < T.lens.phases.length) go(section ? T.tape.marks.phase[section] + 1 : 0); }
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
    $("bay-sub").textContent = `${INPUTS[v].title}, ${fmt(S.DATA.inputs[v].length)} lines · running ${S.DATA.tapes.find((t) => t.id === m.tape).title}`;
    requestAnimationFrame(() => setTimeout(enter, 0));
  }

  const ACTIONS = {
    start: () => go(0),
    end: () => go(T.tape.length),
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
    const c = tape.command(g), line = p.ops[c.op].line, sec = sectionAt(g);
    return `frame ${fmt(g)}${sec >= 0 ? " · " + T.lens.phases[sec] : ""}\n${S.commandText(c)} (${p.ops[c.op].label})\nline ${line + 1}${p.notes[line] ? ": " + p.notes[line] : ""}`;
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
      showTip(`ID ${label * 5 + j} · word ${label}, slot ${j}\n` + (c ? `count ${c[j]}` : wd ? "word being unpacked" : "no word with this label on the stack"), e);
    });
    $("ring").addEventListener("pointerleave", hideTip);

    $("transport").addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b) ACTIONS[b.dataset.act](); });
    $("speeds").addEventListener("click", (e) => { const b = e.target.closest("[data-speed]"); if (b) setSpeed(+b.dataset.speed); });
    $("jumps").addEventListener("click", (e) => { const b = e.target.closest("[data-phase]"); if (b) jumpTo(+b.dataset.phase); });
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
        ",": "op-back", ".": "op-fwd", ArrowLeft: "line-back", ArrowRight: "line-fwd", Home: "start", End: "end" }[k];
      if (act) {
        // Space would also click a focused button when the key comes up; the deck owns Space.
        if (k === " " && document.activeElement && document.activeElement.tagName === "BUTTON") document.activeElement.blur();
        ACTIONS[act](); e.preventDefault(); return;
      }
      if (k === "-" || k === "_") faster(-1);
      else if (k === "=" || k === "+") faster(1);
      else if (k >= "1" && k <= "5") jumpTo(+k - 1);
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
