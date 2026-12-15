// The Stones console: every panel around a tape (tape.js) of a Day 2 run.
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
  const WAYPOINT = STONE.slice(1);   // waypoint color c (r o y g b v) is drawn in the color of stone c + 1
  const ROSE = token("--rose"), CYAN = token("--cyan"), INK = token("--ink"), DIM = token("--dim"), FAINT = token("--faint");
  const MONO = '"Share Tech Mono", ui-monospace, Menlo, monospace', UI = '"Chakra Petch", system-ui, sans-serif';
  const LETTER = ["", "R", "O", "Y", "G", "B", "P"];
  const DOMAIN = ["", "constants", "comparisons and arrays", "arithmetic", "stack moves", "input and output", "loops and branches"];
  const LETTERS = S.DAY2_LETTERS, COLOR_NAMES = S.DAY2_COLOR_NAMES;
  const SPEEDS = [2, 20, 200, 2000, 20000];
  const SPEED_LABEL = ["2", "20", "200", "2k", "20k"];
  const STRIDE = 9;             // lower strip: pixels per frame
  const WORK_ROWS = 5;          // stack panel: row slots for the values above the setup leftovers
  const CHART_H = 330;          // height of the waypoint chart
  const ROW_H = 25;             // waypoint chart: pixels per row of six waypoints
  const TRAIL = 10;             // waypoint chart: hops the robot's line traces

  const INPUTS = { example: { title: "Example", file: "Day-02/example" }, larger: { title: "Larger input", file: "Day-02/larger-input" } };
  const VIEWS = ["problem", "example", "larger"];   // one per tab; the last two play a tape on that input
  const SECTIONS = ["setup", "pass", "print"];      // segment kinds, in tape order
  // The waypoint chart's key, by part: swatch class and text.
  const WAY_KEY = {
    1: [["wp", "waypoint p: row p / 6, column p mod 6, in its color"],
      ["dot", "robot, at waypoint p; the line traces its last 10 hops"],
      ["colsw", "column of the color c that the stack holds"],
      ["xsq", "x = p + 6 - c, a waypoint in the row of the next stop"],
      ["dia", "new p = c + 6 * (x / 6), the next waypoint of color c"]],
    2: [["path", "the rearranged program of the n colors counted so far: red first, then violet, blue, green, yellow and orange; waypoint w is in row w / 6, column w mod 6"],
      ["dot", "robot at the end of the rearranged program, waypoint 6 * n - 6 + k"],
      ["colsw", "column of the color c that the stack holds"],
      ["xsq", "head of column k, the lowest color above 0 so far"],
      ["dia", "new end, 6 * n + new k, once the pass counts c"]],
  };

  const state = { view: "example", tape: "part1", f: 0, pos: 0, dir: 0, speed: 200 };
  const loaded = {};
  let T = null;                 // the loaded tape and what was built for it
  const memoFrame = {};         // per input and tape: the frame last shown
  const memoTape = {};          // per input: the tape last shown
  let raf = 0, lastTick = 0, hashTimer = 0, viewTicket = 0, hopsShown = "";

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
      try { lens = S.day2Lens(program); } catch (e) { console.warn(e.message); }
      const colors = S.day2Parse(S.DATA.inputs[inputId]), input = S.day2Shape(colors);
      const tape = new S.Tape(program, input, lens);
      const lineStart = new Uint8Array(tape.length + 2);   // 1 where the command that makes frame g starts a source line
      tape.marks.line.forEach((f) => { if (f < tape.length) lineStart[f + 1] = 1; });
      const t = { key, inputId, id, part: meta.part, meta, program, lens, colors, input, tape, lineStart, strip: null };
      t.segs = lens ? lens.segments(tape) : [{ f: 0, kind: "setup", i: -1 }];
      t.plain = meta.part === 1 ? S.day2Plain(colors) : S.day2Plain2(colors);
      t.hops = t.plain.ps.slice(1).map((p, k) => p - t.plain.ps[k]);
      const path = meta.part === 1 ? t.plain.ps : S.day2Path2(colors);
      t.maxHop = Math.max(1, ...[1, 2, 3, 4, 5, 6].map((n) => path.slice(1).filter((p, k) => p - path[k] === n).length));
      loaded[key] = t;
    }
    T = loaded[key];
    state.tape = id;
    memoTape[inputId] = id;
    const N = T.colors.length;
    buildListing();
    $("letters").innerHTML = T.colors.map((c, k) =>
      `<span class="lt w${c}" data-i="${k}" title="color ${k + 1}: ${COLOR_NAMES[c]}"><b>${LETTERS[c]}</b><i></i></span>`).join("") +
      `<span class="lt end" data-i="${N}" title="the end marker"><b>-1</b><i></i></span>`;
    $("letters").scrollTop = 0;
    T.cellEls = [...$("letters").children];
    T.cellState = [];
    if (!T.lens) $("way-note").textContent = "This program lacks the comments the chart reads.";
    $("jumps").innerHTML = T.lens ? SECTIONS.map((kind, k) => `<button data-section="${k}"><kbd>${k + 1}</kbd>${sectionName(kind)}</button>`).join("") : "";
    $("hops").style.minHeight = 6 * 21 - 4 + "px";
    $("way-key").innerHTML = WAY_KEY[T.part].map(([sw, text]) => `<li><i class="sw ${sw}"></i>${esc(text)}</li>`).join("");
    $("name-key").textContent = T.part === 1 ? "p" : "n";
    $("expr-key").textContent = T.part === 1 ? "row * 6" : "c > k";
    $("step-key").textContent = T.part === 1 ? "under a letter: steps that color took" : "under a letter: steps that color adds to the distance";
    $("bay-sub").textContent = `${INPUTS[inputId].title}, ${plural(N, "color")} · ${T.meta.title}: ${T.meta.sub}`;
    $("deck-sub").textContent = `${fmt(T.tape.length)} frames, one per command`;
    $("list-sub").textContent = `${T.meta.file} · ${fmt(T.program.ops.length)} commands`;
    $("vfd-total").textContent = "/ " + fmt(T.tape.length);
    $("vfd-frame").style.width = fmt(T.tape.length).length + "ch";   // room for the largest frame number
    $("tape").setAttribute("aria-valuemax", T.tape.length);
    document.querySelectorAll(".cass").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tape === id)));
    hopsShown = "";
  }

  // ---- segments: setup, one pass per color, print ----------------------------------------------

  function segAt(f) {
    const s = T.segs;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid].f <= f) lo = mid; else hi = mid - 1; }
    return s[lo];
  }
  const sectionName = (kind) => (kind === "setup" ? "Setup" : kind === "pass" ? "Colors" : "Print");
  const segName = (seg) => (seg.kind === "pass" ? `Color ${seg.i + 1} of ${T.colors.length}, ${LETTERS[T.colors[seg.i]]}` : sectionName(seg.kind));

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
        const pass = seg.kind === "pass", name = pass ? LETTERS[T.colors[seg.i]] : sectionName(seg.kind).toUpperCase();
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

  // ---- the waypoint chart: six waypoints to a row --------------------------------------------

  // What the pass in progress knows: the color, and in part 1 x, x / 6 and the new p once the stack
  // has them, in part 2 the new k and the new end once the pass settles k.
  function passInfo(vm, st, seg) {
    const i = seg.kind === "pass" ? seg.i : -1;
    if (i < 0) return { i };
    const c = T.colors[i], before = T.plain.ps[i], next = T.plain.ps[i + 1], over = st.done > i;
    if (T.part === 2) {
      const hasK = over || st.kd === 1;
      return { i, c, before, over, next, k: T.plain.ks[i], newK: T.plain.ks[i + 1], hasK };
    }
    const x = before + 6 - c, row = Math.floor(x / 6), hasX = over || st.x >= 0, hasRow = over || st.row >= 0;
    return { i, c, before, over, x, row, next, hasX, hasRow };
  }
  const wayGeo = { padL: 36, padT: 24, cw: 1, top: 0, rows: 0, rowH: ROW_H };

  function drawWay(vm, st, seg) {
    const { ctx, w, h } = fit($("way"), CHART_H);
    ctx.clearRect(0, 0, w, h);
    const G = wayGeo, padR = 6, cw = G.cw = (w - G.padL - padR) / 6, rows = G.rows = Math.floor((h - G.padT - 4) / ROW_H);
    G.rowH = ROW_H;
    const ps = T.plain.ps, done = st.done, here = ps[done], pi = passInfo(vm, st, seg);
    const focus = Math.max(Math.floor(here / 6), pi.i >= 0 && pi.hasX ? pi.row : 0);
    const top = G.top = Math.max(0, focus - rows + 3);
    const X = (wp) => G.padL + ((wp % 6) + 0.5) * cw - cw * 0.14, Y = (wp) => G.padT + (Math.floor(wp / 6) - top + 0.5) * ROW_H;
    const cIdx = st.cIdx, cNow = cIdx >= 0 ? Number(vm.stack[cIdx]) : -1;
    const r = clamp(Math.min(cw, ROW_H) * 0.27, 4, 7.5);

    // The column of the color on the stack, and the row of x.
    if (cNow >= 0) {
      ctx.fillStyle = rgba(CYAN, 0.08); ctx.fillRect(G.padL + cNow * cw + 1, 2, cw - 2, h - 4);
      ctx.strokeStyle = rgba(CYAN, 0.5); ctx.lineWidth = 1; ctx.strokeRect(G.padL + cNow * cw + 1.5, 2.5, cw - 3, h - 5);
    }
    if (pi.i >= 0 && pi.hasX && !pi.over) {
      const y = G.padT + (pi.row - top) * ROW_H;
      ctx.fillStyle = rgba(CYAN, 0.1); ctx.fillRect(G.padL - 32, y + 1, w - G.padL + 30 - padR, ROW_H - 2);
    }
    // Column heads: the six colors.
    ctx.font = `14px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let k = 0; k < 6; k++) { ctx.fillStyle = WAYPOINT[k]; ctx.fillText(LETTERS[k], G.padL + (k + 0.5) * cw, 12); }
    ctx.fillStyle = rgba(INK, 0.12); ctx.fillRect(G.padL, G.padT - 2, 6 * cw, 1);

    // Stops so far, from the lens's record of p after each color.
    const stops = new Set();
    let first = done;
    while (first > 0 && Math.floor(ps[first - 1] / 6) >= top - 1) first--;
    for (let k = first; k <= done; k++) stops.add(ps[k]);
    // One hop from waypoint a to waypoint b: an arc over the row when b is in the same row, and a
    // bow to the left of the waypoints when b is in the same column, so the circles don't hide it.
    const hop = (a, b) => {
      const xa = X(a), ya = Y(a), xb = X(b), yb = Y(b);
      ctx.beginPath(); ctx.moveTo(xa, ya);
      if (ya === yb) ctx.quadraticCurveTo((xa + xb) / 2, ya - ROW_H * 0.9, xb, yb);
      else if (xa === xb) ctx.quadraticCurveTo(xa - cw * 0.5, (ya + yb) / 2, xb, yb);
      else ctx.lineTo(xb, yb);
      ctx.stroke();
    };
    // Row heads: the first waypoint of each row.
    ctx.font = `10px ${MONO}`; ctx.textAlign = "right"; ctx.fillStyle = FAINT;
    for (let row = top; row < top + rows; row++) ctx.fillText(String(6 * row), G.padL - 8, G.padT + (row - top + 0.5) * ROW_H + 0.5);
    // The robot's last hops, under the waypoints.
    ctx.save();
    ctx.beginPath(); ctx.rect(G.padL - 4, G.padT - 1, w - G.padL, h - G.padT); ctx.clip();
    for (let k = Math.max(1, first, done - TRAIL + 1); k <= done; k++) {
      const last = k === done;
      ctx.strokeStyle = last ? INK : rgba(INK, 0.12 + 0.45 * (1 - (done - k) / TRAIL)); ctx.lineWidth = last ? 1.75 : 1.1;
      hop(ps[k - 1], ps[k]);
    }
    // Waypoints in view.
    ctx.lineJoin = "round";
    for (let row = top; row < top + rows; row++) {
      const y = G.padT + (row - top + 0.5) * ROW_H;
      ctx.textAlign = "left";
      for (let k = 0; k < 6; k++) {
        const wp = 6 * row + k, x = X(wp), stop = stops.has(wp);
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
        ctx.fillStyle = "#040605"; ctx.fill();
        ctx.fillStyle = rgba(WAYPOINT[k], stop ? 0.55 : 0.13); ctx.fill();
        ctx.strokeStyle = rgba(WAYPOINT[k], stop ? 0.95 : 0.5); ctx.lineWidth = 1; ctx.stroke();
        ctx.font = `${stop ? 11 : 10}px ${MONO}`;
        ctx.strokeStyle = "#040605"; ctx.lineWidth = 3; ctx.strokeText(String(wp), x + r + 4, y + 0.5);
        ctx.fillStyle = stop ? INK : rgba(FAINT, 0.8); ctx.fillText(String(wp), x + r + 4, y + 0.5);
      }
    }
    // x, then the next waypoint of color c, while the pass builds the new p.
    if (pi.i >= 0 && !pi.over) {
      if (pi.hasX) {
        const x = X(pi.x), y = Y(pi.x), s = r + 3;
        ctx.strokeStyle = CYAN; ctx.lineWidth = 1.25; ctx.strokeRect(x - s, y - s, 2 * s, 2 * s);
      }
      if (pi.hasRow) {
        const tx = X(pi.next), ty = Y(pi.next), d = r + 4;
        ctx.strokeStyle = CYAN; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
        hop(here, pi.next); ctx.setLineDash([]);
        ctx.lineWidth = 1.5; ctx.shadowColor = CYAN; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.moveTo(tx, ty - d); ctx.lineTo(tx + d, ty); ctx.lineTo(tx, ty + d); ctx.lineTo(tx - d, ty); ctx.closePath(); ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }
    // The robot.
    const rx = X(here), ry = Y(here);
    ctx.beginPath(); ctx.arc(rx, ry, r * 0.62, 0, 7);
    ctx.fillStyle = INK; ctx.shadowColor = INK; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = "#040605"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }

  // Part 2: the rearranged program of the colors counted so far, as one line with each hop in the
  // color it lands on. The rows stretch or shrink so every row the run reaches fills the chart.
  function drawWay2(vm, st, seg) {
    const { ctx, w, h } = fit($("way"), CHART_H);
    ctx.clearRect(0, 0, w, h);
    const G = wayGeo, padR = 6, cw = G.cw = (w - G.padL - padR) / 6, room = h - G.padT - 4;
    const rows = G.rows = Math.floor(T.plain.distance / 6) + 1, rowH = G.rowH = room / rows;
    G.top = 0;
    const X = (wp) => G.padL + ((wp % 6) + 0.5) * cw, Y = (wp) => G.padT + (Math.floor(wp / 6) + 0.5) * rowH;
    const path = S.day2Path2(T.colors.slice(0, st.done)), here = path[path.length - 1], pi = passInfo(vm, st, seg);
    const cNow = st.cIdx >= 0 ? Number(vm.stack[st.cIdx]) : -1, kNow = st.kIdx >= 0 ? Number(vm.stack[st.kIdx]) : -1;

    // The column of the color on the stack.
    if (cNow >= 0) {
      ctx.fillStyle = rgba(CYAN, 0.08); ctx.fillRect(G.padL + cNow * cw + 1, 2, cw - 2, h - 4);
      ctx.strokeStyle = rgba(CYAN, 0.5); ctx.lineWidth = 1; ctx.strokeRect(G.padL + cNow * cw + 1.5, 2.5, cw - 3, h - 5);
    }
    // Column heads, and a box around the head of column k.
    ctx.font = `14px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let k = 0; k < 6; k++) { ctx.fillStyle = WAYPOINT[k]; ctx.fillText(LETTERS[k], X(k), 12); }
    if (kNow > 0 && kNow < 6) { ctx.strokeStyle = CYAN; ctx.lineWidth = 1.25; ctx.strokeRect(X(kNow) - 9, 3.5, 18, 17); }
    ctx.fillStyle = rgba(INK, 0.12); ctx.fillRect(G.padL, G.padT - 2, 6 * cw, 1);
    // Row heads and row lines: every row, or every 2, 5, 10, 20 or 50 rows, at least 24 pixels apart.
    const every = [1, 2, 5, 10, 20, 50, 100].find((m) => m * rowH >= 24) || 200;
    ctx.font = `10px ${MONO}`; ctx.textAlign = "right";
    for (let row = 0; row < rows; row += every) {
      const y = G.padT + (row + 0.5) * rowH;
      ctx.fillStyle = FAINT; ctx.fillText(String(6 * row), G.padL - 8, y + 0.5);
      ctx.fillStyle = rgba(INK, 0.1); ctx.fillRect(G.padL, y, 6 * cw, 1);
    }
    // A faint guide down each column, then the program.
    for (let k = 0; k < 6; k++) { ctx.fillStyle = rgba(WAYPOINT[k], 0.16); ctx.fillRect(X(k) - 0.5, G.padT, 1, rows * rowH); }
    ctx.save();
    ctx.beginPath(); ctx.rect(G.padL - 4, G.padT - 1, w - G.padL, h - G.padT); ctx.clip();
    ctx.lineJoin = ctx.lineCap = "round"; ctx.lineWidth = 2.5;
    for (let k = 1; k < path.length; k++) {
      ctx.strokeStyle = WAYPOINT[path[k] % 6];
      ctx.beginPath(); ctx.moveTo(X(path[k - 1]), Y(path[k - 1])); ctx.lineTo(X(path[k]), Y(path[k])); ctx.stroke();
    }
    // The new end, once the pass settles k.
    if (pi.i >= 0 && !pi.over && pi.hasK) {
      const tx = X(pi.next), ty = Y(pi.next), d = 6;
      ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5; ctx.shadowColor = CYAN; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(tx, ty - d); ctx.lineTo(tx + d, ty); ctx.lineTo(tx, ty + d); ctx.lineTo(tx - d, ty); ctx.closePath(); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    // The robot, at the end of the program.
    ctx.beginPath(); ctx.arc(X(here), Y(here), 4, 0, 7);
    ctx.fillStyle = INK; ctx.shadowColor = INK; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = "#040605"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }

  function drawWayPanels(vm, st, seg) {
    if (T.part === 2) { drawWayPanels2(vm, st, seg); return; }
    const led = $("way-led"), note = $("way-note"), N = T.colors.length, ps = T.plain.ps;
    const p = st.pIdx >= 0 ? Number(vm.stack[st.pIdx]) : null;
    if (p === null) {
      led.className = "led dark";
      note.textContent = st.fin ? "The program has printed p." : st.done || st.x >= 0 ? "The new p is being built from c and x." : "No p on the stack yet.";
    } else if (p === ps[st.done]) {
      led.className = "led lens";
      note.textContent = st.done ? `p matches solution_stones.py after ${st.done} of ${plural(N, "color")}.` : "p is 0, the first red waypoint.";
    } else {
      led.className = "led bad";
      note.textContent = `p differs from solution_stones.py after ${plural(st.done, "color")}.`;
    }
    $("way-sub").textContent = `robot at waypoint ${ps[st.done]} · rows ${wayGeo.top} to ${wayGeo.top + wayGeo.rows - 1}`;

    const pi = passInfo(vm, st, seg), q = pi.i >= 0;
    $("now-sub").textContent = q ? `color ${pi.i + 1} of ${N}` : "";
    const cells = [
      ["p", p === null ? "·" : p, q ? (pi.over ? "after" : "before") : ""],
      ["c", q ? pi.c : "·", q ? `${LETTERS[pi.c]}, ${COLOR_NAMES[pi.c]}` : ""],
      ["x", q && pi.hasX ? pi.x : "·", q && pi.hasX ? "p + 6 - c" : ""],
      ["x / 6", q && pi.hasRow ? pi.row : "·", q && pi.hasRow ? "row" : ""],
      ["new p", q && pi.hasRow ? pi.next : "·", q && pi.hasRow ? `+${pi.next - pi.before} steps` : ""],
    ];
    drawNow(cells, q && !pi.over, 2);
    drawHops(st.done);
  }

  // Part 2: n and k on the stack against the rule in solution_bare.py; the new k and the new end.
  function drawWayPanels2(vm, st, seg) {
    const led = $("way-led"), note = $("way-note"), N = T.colors.length, ps = T.plain.ps;
    const n = st.nIdx >= 0 ? Number(vm.stack[st.nIdx]) : null, k = st.kIdx >= 0 ? Number(vm.stack[st.kIdx]) : null;
    if (n === null || k === null) {
      led.className = "led dark";
      note.textContent = st.fin ? (vm.out ? "The program has printed 6 * n - 6 + k." : "The program is turning n and k into 6 * n - 6 + k.")
        : seg.kind === "setup" && n === null && k === null ? "No n and k on the stack yet." : "The pass is updating n or k.";
    } else if (n === st.done && k === T.plain.ks[st.kd ? st.done + 1 : st.done]) {
      led.className = "led lens";
      note.textContent = st.done ? `n and k match solution_bare.py after ${st.done} of ${plural(N, "color")}.` : "n is 0 and k is 6: no colors counted yet.";
    } else {
      led.className = "led bad";
      note.textContent = `n and k differ from solution_bare.py after ${plural(st.done, "color")}.`;
    }
    $("way-sub").textContent = `robot at waypoint ${ps[st.done]} · rows 0 to ${wayGeo.rows - 1}`;

    const pi = passInfo(vm, st, seg), q = pi.i >= 0;
    $("now-sub").textContent = q ? `color ${pi.i + 1} of ${N}` : "";
    const kText = (v) => (v === 6 ? "every color red" : `${LETTERS[v]}, ${COLOR_NAMES[v]}`);
    const settled = q && pi.c === 0 ? "c is red: k stays" : q && pi.newK < pi.k ? "c is lower: k = c" : "k stays";
    const cells = [
      ["n", n === null ? "·" : n, q ? (pi.over ? "after" : "before") : ""],
      ["k", k === null ? "·" : k, k === null ? "" : kText(k)],
      ["c", q ? pi.c : "·", q ? `${LETTERS[pi.c]}, ${COLOR_NAMES[pi.c]}` : ""],
      ["new k", q && pi.hasK ? pi.newK : "·", q && pi.hasK ? settled : ""],
      ["new end", q && pi.hasK ? pi.next : "·", q && pi.hasK ? `+${pi.next - pi.before} steps` : ""],
    ];
    drawNow(cells, q && !pi.over, 3);
    drawHops(st.done);
  }

  // The color in progress: cells from index aimFrom on are lit once known, while the pass works.
  function drawNow(cells, working, aimFrom) {
    $("now").innerHTML = cells.map(([k, v, e], n) =>
      `<div class="${working && n >= aimFrom && v !== "·" ? "aim" : ""}"><div class="k">${k}</div><div class="v">${esc(v)}</div><div class="e" title="${esc(e)}">${esc(e) || "&nbsp;"}</div></div>`).join("");
  }

  // counts[n]: the robot's hops of n steps on the chart after the first done colors. Part 2 counts the
  // hops of the rearranged program.
  function hopCounts(done) {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    if (T.part === 1) for (let k = 0; k < done; k++) counts[T.hops[k]]++;
    else { const ps = S.day2Path2(T.colors.slice(0, done)); for (let k = 1; k < ps.length; k++) counts[ps[k] - ps[k - 1]]++; }
    return counts;
  }

  // Hops by length: the robot's hops on the chart after the first done colors.
  function drawHops(done) {
    const N = T.colors.length;
    $("hops-sub").textContent = `after ${done} of ${plural(N, "color")}: ${plural(T.plain.ps[done], "step")}`;
    if (hopsShown === T.key + done) return;
    const counts = hopCounts(done);
    $("hops").innerHTML = [1, 2, 3, 4, 5, 6].map((n) =>
      `<span>${plural(n, "step")}</span><span class="w">${n === 6 ? "same color" : ""}</span>` +
      `<div class="bar"><i style="width:${(100 * counts[n] / T.maxHop).toFixed(1)}%"></i></div><span>${counts[n]} x ${n} = ${counts[n] * n}</span>`).join("");
    hopsShown = T.key + done;
  }

  // ---- panels: each keeps one height from frame to frame -----------------------------------------

  const NAMES = new Set(["p", "c", "more", "x", "row", "n", "k", "dist", "junk"]);
  const showValue = (v) => (typeof v === "bigint" || typeof v === "boolean" ? String(v) : S.show(v));

  function drawStack(vm) {
    const n = vm.stack.length, base = T.lens ? T.lens.BASE : 0;
    const floor = Math.min(n, base), work = n - floor, rows = [], blank = '<div class="row"></div>';
    const row = (k) => {
      const s = vm.sym[k], isName = NAMES.has(s);
      return `<div class="row"><span class="i">${k}</span><i class="chip s${vm.maker[k]}" title="computed by the ${S.COLORS[vm.maker[k]]} stone"></i>` +
        `<span class="v">${esc(showValue(vm.stack[k]))}</span>` +
        `<span class="n${isName ? " nm" : ""}"${isName && T.lens ? ` title="${esc(T.lens.explain(s, vm.stack[k]))}"` : ""}>${esc(s || "")}</span></div>`;
    };
    rows.push(`<div class="zone">Working values<span>${work > WORK_ROWS ? `top ${WORK_ROWS} of ${work}` : work}</span></div>`);
    for (let slot = 0; slot < WORK_ROWS; slot++) rows.push(n - 1 - slot >= floor ? row(n - 1 - slot) : blank);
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

  function drawIO(vm, seg, st) {
    const N = T.colors.length, done = T.lens ? st.done : 0, cur = seg.kind === "pass" ? seg.i : -1;
    T.cellEls.forEach((el, k) => {
      const cls = "lt " + (k < N ? "w" + T.colors[k] : "end") + (vm.inPos > k ? " rd" : "") + (k === cur ? " cur" : "");
      const hop = k < done ? String(T.hops[k]) : "";
      if (T.cellState[k] !== cls + hop) { el.className = cls; el.lastChild.textContent = hop; T.cellState[k] = cls + hop; }
    });
    const box = $("letters"), at = cur >= 0 ? cur : Math.min(vm.inPos, N);
    if (box.scrollHeight > box.clientHeight) {   // keep the color in progress in view, one row below the top
      const el = T.cellEls[at];
      if (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop - el.offsetHeight - 4;
    }
    $("io-sub").textContent = `${vm.inPos} of ${T.input.length} numbers read`;

    const out = vm.out.replace(/\n$/, ""), finished = vm.out.endsWith("\n"), want = T.plain.distance;
    const good = finished && out === String(want);
    $("sheet").innerHTML = '<div class="hd">Output</div>' +
      (vm.out ? `<div class="out">${esc(out)}${good ? '<span class="rstamp">Checked</span>' : ""}</div>` : '<div class="blank">nothing printed yet</div>') +
      (finished ? `<div class="blank">${good ? `same distance as ${T.part === 1 ? "solution.py" : "solution2.py"}` : `${T.part === 1 ? "solution.py" : "solution2.py"} gives ${want}`}</div>` : "");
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
    const vm = T.tape.seek(state.f), seg = segAt(state.f);
    const st = T.lens ? T.lens.state(vm) : { done: 0, fin: 0, x: -1, row: -1, kd: 0, pIdx: -1, cIdx: -1, xIdx: -1, nIdx: -1, kIdx: -1 };
    drawDeck(vm, seg); drawTape(); drawFilm();
    drawCommand(vm, seg); drawField(vm); drawIO(vm, seg, st);
    if (T.lens) { (T.part === 1 ? drawWay : drawWay2)(vm, st, seg); drawWayPanels(vm, st, seg); }
    drawStack(vm); drawBlocks(vm); drawListing(vm);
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
  // The start of the segment before or after the playhead: setup, each color's pass, print.
  function segStep(dir) {
    const s = T.segs;
    if (dir > 0) { const nx = s.find((g) => g.f > state.f); go(nx ? nx.f : T.tape.length); return; }
    let k = s.length - 1;
    while (k > 0 && s[k].f >= state.f) k--;
    go(s[k].f);
  }

  function setTape(id) {
    if (!T || id === T.id) return;
    state.dir = 0; cancelAnimationFrame(raf);
    memoFrame[T.key] = state.f;
    load(T.inputId, id);
    state.pos = state.f = clamp(memoFrame[T.key] || 0, 0, T.tape.length);
    show(state.f);
  }

  // A tab: the problem sheet, or the console on one input at the part and frame that tab last showed.
  function setView(v) {
    if (!VIEWS.includes(v)) v = "example";
    state.dir = 0; cancelAnimationFrame(raf);
    if (T && state.view !== "problem") memoFrame[T.key] = state.f;
    state.view = v;
    const ticket = ++viewTicket;
    VIEWS.forEach((k) => {
      const tab = $("tab-" + k);
      tab.setAttribute("aria-selected", String(k === v));
      tab.tabIndex = k === v ? 0 : -1;
    });
    $("bay-problem").hidden = v !== "problem";
    $("bay").hidden = v === "problem";
    hideTip();
    if (v === "problem") { writeHash(); return; }
    const id = memoTape[v] || state.tape, key = v + ":" + id;
    const enter = () => {
      if (ticket !== viewTicket) return;
      if (!T || T.key !== key) load(v, id);
      state.pos = state.f = clamp(memoFrame[key] || 0, 0, T.tape.length);
      show(state.f);
    };
    if (loaded[key] || !T) { enter(); return; }
    $("vfd-mode").textContent = "LOADING";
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
  // The waypoint under the pointer, and the colors that stopped the robot there.
  function wayTip(e) {
    const G = wayGeo, r = e.currentTarget.getBoundingClientRect();
    const col = Math.floor((e.clientX - r.left - G.padL) / G.cw), row = Math.floor((e.clientY - r.top - G.padT) / G.rowH);
    if (col < 0 || col > 5 || row < 0 || row >= G.rows) { hideTip(); return; }
    const wp = 6 * (G.top + row) + col, done = T.lens.state(T.tape.seek(state.f)).done;
    let text = `waypoint ${wp}: ${COLOR_NAMES[col]}, row ${G.top + row}`;
    if (T.part === 1) {
      const k = T.plain.ps.indexOf(wp);
      if (k === 0) text += "\nthe robot starts here";
      else if (k > 0) text += k <= done ? `\nstop after color ${k}, ${LETTERS[T.colors[k - 1]]}: +${T.hops[k - 1]} steps` : `\ncolor ${k} stops here later`;
    } else {
      const ps = S.day2Path2(T.colors.slice(0, done)), k = ps.indexOf(wp);
      if (k === 0) text += "\nthe robot starts here";
      else if (k > 0) text += `\nhop ${k} of ${ps.length - 1} in the rearranged program: +${ps[k] - ps[k - 1]} steps`;
    }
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

    $("way").addEventListener("pointermove", (e) => { if (T.lens) wayTip(e); });
    $("way").addEventListener("pointerleave", hideTip);

    $("transport").addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b) ACTIONS[b.dataset.act](); });
    $("speeds").addEventListener("click", (e) => { const b = e.target.closest("[data-speed]"); if (b) setSpeed(+b.dataset.speed); });
    $("jumps").addEventListener("click", (e) => { const b = e.target.closest("[data-section]"); if (b) jumpTo(+b.dataset.section); });
    $("letters").addEventListener("click", (e) => {
      const el = e.target.closest("[data-i]");
      if (!el) return;
      const i = +el.dataset.i, seg = T.segs.find((s) => s.kind === "pass" && s.i === i) || (i === T.colors.length && T.segs.find((s) => s.kind === "print"));
      if (seg) go(seg.f);
    });
    document.querySelector(".tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b && b.dataset.view !== state.view) setView(b.dataset.view); });
    $("cassettes").addEventListener("click", (e) => { const b = e.target.closest("[data-tape]"); if (b) setTape(b.dataset.tape); });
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
      else if (k === "t" || k === "T") setTape(state.tape === "part1" ? "part2" : "part1");
      else if (k >= "1" && k <= String(SECTIONS.length)) jumpTo(+k - 1);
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
    memoFrame[T.key] = state.f;
  }
  wire();
  setView(state.view);
  setSpeed(state.speed);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { Object.values(loaded).forEach((t) => { t.strip = null; }); render(); });
  // For the browser console: StonesConsole.tape.seek(f) is the machine at frame f.
  window.StonesConsole = { state, go, get tape() { return T.tape; }, get lens() { return T.lens; } };
})();
