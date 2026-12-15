// The Stones console: every panel around a tape (tape.js) of a Day 4 run.
// render() redraws every panel from the machine at the current frame.
(function () {
  "use strict";
  const S = window.Stones;
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => n.toLocaleString("en-US");
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;
  const css = getComputedStyle(document.documentElement);
  const token = (name) => css.getPropertyValue(name).trim();

  const STONE = ["", "--red", "--orange", "--yellow", "--green", "--blue", "--purple"].map((v) => v && token(v));
  const ROSE = token("--rose"), CYAN = token("--cyan"), INK = token("--ink"), FAINT = token("--faint"), DIM = token("--dim");
  const MONO = '"Share Tech Mono", ui-monospace, Menlo, monospace', UI = '"Chakra Petch", system-ui, sans-serif';
  const LETTER = ["", "R", "O", "Y", "G", "B", "P"];
  const DOMAIN = ["", "constants", "comparisons and arrays", "arithmetic", "stack moves", "input and output", "loops and branches"];
  const SYM = S.DAY4_SYMBOLS, COLOR_NAME = S.DAY4_COLOR_NAMES;
  const SPEEDS = [2, 20, 200, 2000, 20000];
  const SPEED_LABEL = ["2", "20", "200", "2k", "20k"];
  const STRIDE = 9;             // lower strip: pixels per frame
  const WORK_ROWS = 12;         // stack panel: row slots for the values above the setup leftovers
  const CHART_H = 360;          // height of the barcode
  const LIST_ROWS = 8;          // barcode list: rows in view
  const WIDTH_ROWS = 6;         // widths tried: rows in view

  const INPUTS = Object.fromEntries(S.DATA.inputs.map((i) => [i.id, i]));
  const VIEWS = ["problem", "example", "larger"];   // one per tab; the last two play a tape on that input
  const SECTIONS = ["setup", "table", "copy", "pad", "scan", "print"];
  const SECTION_NAME = { setup: "Setup", table: "Table", copy: "Copy", pad: "Pad", scan: "Scan", print: "Print" };
  const sectionOf = (kind) => (kind === "pass" ? "scan" : kind);
  const glyph = (c) => `<b class="c${c}">${SYM[c]}</b>`;

  const state = { view: "example", tape: "part1", f: 0, pos: 0, dir: 0, speed: 2000 };
  const loaded = {};
  let T = null;                 // the loaded tape and what was built for it
  const memoFrame = {};         // per input and tape: the frame last shown
  const memoTape = {};          // per input: the tape last shown
  let raf = 0, lastTick = 0, hashTimer = 0, viewTicket = 0;

  function hex(c) { return [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); }
  function mix(a, b, t) {
    const A = hex(a), B = hex(b);
    return "rgb(" + A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(",") + ")";
  }
  function rgba(c, alpha) { return `rgba(${hex(c).join(",")},${alpha})`; }

  // ---- loading a tape ----------------------------------------------------------------------

  // The tape of program id (part1, part2) on the file the input inputId (example, larger) gives it.
  function load(inputId, id) {
    const key = inputId + ":" + id;
    if (!loaded[key]) {
      const meta = S.DATA.tapes.find((t) => t.id === id), file = INPUTS[inputId].files[id];
      const program = S.compile(meta.lines.join("\n"));
      let lens = null;
      try { lens = S.day4Lens(program); } catch (e) { console.warn(e.message); }
      const bars = S.day4Parse(S.DATA.files[file]), input = S.day4Shape(bars);
      const tape = new S.Tape(program, input, lens);
      const lineStart = new Uint8Array(tape.length + 2);   // 1 where the command that makes frame g starts a source line
      tape.marks.line.forEach((f) => { if (f < tape.length) lineStart[f + 1] = 1; });
      const t = { key, inputId, id, meta, file, program, lens, bars, input, tape, lineStart, strip: null };
      t.plain = S.day4Plain(bars, meta.part);
      t.part = meta.part;
      t.segs = lens ? lens.segments(tape) : [{ f: 0, kind: "setup", i: -1, b: -1 }];
      t.sums = [0];
      t.plain.runs.forEach((r) => t.sums.push(t.sums[t.sums.length - 1] + r.n));
      t.passSeg = [];
      t.lineSeg = [];
      t.segs.forEach((s) => {
        if (s.kind === "pass") t.passSeg[s.i] = s;
        if ((t.part === 1 && s.kind === "table") || (t.part === 2 && s.kind === "copy")) t.lineSeg[s.b] = s;
      });
      // Bands of the upper strip: setup, then one band per barcode (part 1) or per section and per n tried (part 2), print.
      t.bands = [];
      const firsts = new Set(t.part === 2 && t.plain.runs[0] ? t.plain.runs[0].widths.map((w) => w.first) : []);
      t.segs.forEach((s) => {
        let label = null;
        if (s.kind === "setup" || s.kind === "print") label = [s.kind.toUpperCase()];
        else if (t.part === 1 && s.kind === "table") label = [`BARCODE ${s.b + 1}`, String(s.b + 1)];
        else if (t.part === 2 && (s.kind === "table" || s.kind === "pad" || (s.kind === "copy" && s.i === 0))) label = [s.kind.toUpperCase()];
        else if (t.part === 2 && s.kind === "pass" && firsts.has(s.i)) { const n = t.plain.passes[s.i].n; label = [`N = ${n}`, String(n)]; }
        if (label) t.bands.push({ f: s.f, label });
      });
      loaded[key] = t;
    }
    T = loaded[key];
    state.tape = id;
    memoTape[inputId] = id;
    buildListing();
    buildTable();
    $("lines").innerHTML = T.plain.lines.map((l) =>
      `<div class="lv" data-i="${l.b}"><span class="no">${l.b + 1}</span><span class="t">${[...l.cells].map(glyph).join("")}</span><span class="res"></span></div>`).join("");
    $("lines").style.height = Math.min(T.plain.lines.length, LIST_ROWS) * 21 - 2 + "px";
    $("lines").scrollTop = 0;
    $("lines-key").textContent = T.part === 1 ? "right column: fewest instructions" : "right column: cells copied into A";
    T.rowEls = [...$("lines").children];
    T.rowState = [];
    T.rowShown = -1;
    if (!T.lens) $("code-note").textContent = "This program lacks the comments the barcode panel reads.";
    $("jumps").innerHTML = T.lens ? SECTIONS.map((kind, k) => `<button data-section="${k}"><kbd>${k + 1}</kbd>${SECTION_NAME[kind]}</button>`).join("") : "";
    const what = T.part === 1 ? plural(T.bars.length, "barcode") : `${plural(T.bars.length, "line")} joined into one barcode`;
    $("bay-sub").textContent = `${INPUTS[inputId].title} (Day-04/${T.file}), ${what}, ${plural(T.plain.cells, "cell")} · ${T.meta.title}: ${T.meta.sub}`;
    $("deck-sub").textContent = `${fmt(T.tape.length)} frames, one per command`;
    $("list-sub").textContent = `${T.meta.file} · ${fmt(T.program.ops.length)} commands`;
    $("vfd-total").textContent = "/ " + fmt(T.tape.length);
    $("vfd-frame").style.width = fmt(T.tape.length).length + "ch";   // room for the largest frame number
    $("tape").setAttribute("aria-valuemax", T.tape.length);
    document.querySelectorAll(".cass").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tape === id)));
  }

  // ---- segments: setup, table, copy, pad, one segment per pass of the scan, print ------------------

  function segAt(f) {
    const s = T.segs;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid].f <= f) lo = mid; else hi = mid - 1; }
    return s[lo];
  }
  function segName(seg) {
    const N = T.bars.length, one = T.part === 1 ? `Barcode ${seg.b + 1} of ${N}, ` : "";
    if (seg.kind === "table") return one + "table";
    if (seg.kind === "copy") return T.part === 1 ? one + "copy" : `Copy line ${seg.i + 1} of ${N}`;
    if (seg.kind === "pad") return one + "padding";
    if (seg.kind === "pass") {
      const p = T.plain.passes[seg.i];
      return (T.part === 1 ? `Barcode ${p.r + 1}, ` : "") + `n = ${p.n}, class ${p.start}, cell ${p.i}`;
    }
    return SECTION_NAME[seg.kind];
  }

  // ---- static parts: lamps, controls, listing, the color table, the problem sheet ------------------

  // A barcode as a strip of cells, wrapped at w cells per row, with the instructions on a top row.
  function cellsHtml(cells, w, head) {
    const top = head ? head.map((c) => `<i class="hd c${c}">${SYM[c]}</i>`).join("") : "";
    return `<div class="cells" style="--w:${w}">${top}${cells.map((c) => `<i class="c${c}">${SYM[c]}</i>`).join("")}</div>`;
  }

  function buildStatic() {
    $("lamps").innerHTML = [1, 2, 3, 4, 5, 6].map((c) =>
      `<div class="lamp s${c}" data-stone="${c}" title="${DOMAIN[c]}"><i></i>${S.COLORS[c]}</div>`).join("");
    $("speeds").innerHTML = SPEEDS.map((s, k) => `<button role="radio" data-speed="${s}">${SPEED_LABEL[k]}</button>`).join("");
    $("cassettes").innerHTML = S.DATA.tapes.map((t) =>
      `<button class="cass" role="radio" data-tape="${t.id}"><b>${t.title}</b>${t.sub}<i>${t.file}</i></button>`).join("");
    const ex = S.day4Plain(S.day4Parse(S.DATA.files.example), 1);
    $("example-codes").innerHTML = ex.runs.map((r) => {
      const seq = r.widths[r.widths.length - 1].seens.map((c) => SYM[c]).join("");
      return `<figure>${cellsHtml(r.cells, r.cells.length)}<figcaption>${plural(r.n, "instruction")}: ${seq}</figcaption></figure>`;
    }).join("");
    const ex2 = S.day4Plain(S.day4Parse(S.DATA.files.example2), 2), run = ex2.runs[0], w = run.widths[run.widths.length - 1];
    $("example2-code").innerHTML = `<figure>${cellsHtml(run.cells, run.n, w.seens)}<figcaption>${plural(run.cells.length, "cell")}, ${plural(run.n, "instruction")}; a ? on the top row is a class with no known color</figcaption></figure>`;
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
    T.srcEls = [...$("listing").children];
    T.opEls = new Array(p.ops.length);
    $("listing").querySelectorAll(".cmd[data-op]").forEach((el) => { T.opEls[+el.dataset.op] = el; });
    T.nowEl = T.nextEl = T.curLine = null;
  }

  // The color table: a header row of cell colors, then one row per seen color.
  function buildTable() {
    const tab = S.day4Table(), out = ['<span></span>'];
    for (let c = 0; c < 7; c++) out.push(`<span class="h c${c}" title="cell c = ${c}, ${COLOR_NAME[c]}">${SYM[c]}</span>`);
    for (let s = 0; s < 7; s++) {
      out.push(`<span class="h c${s}" title="seen = ${s}, S = ${7 * s + 1}">${SYM[s]}</span>`);
      for (let c = 0; c < 7; c++) {
        const v = tab[7 * s + c], next = v ? (v - 1) / 7 : -1, idx = 7 * s + 1 + c;
        const title = `A[${idx}] = A[S + c] with S = ${7 * s + 1}, c = ${c}: ${v ? `${v}, seen becomes ${COLOR_NAME[next]}` : "0, a clash"}`;
        out.push(`<span class="e ${v ? "c" + next : "x"}" data-e="${7 * s + c}" title="${title}">${v ? SYM[next] : "x"}</span>`);
      }
    }
    $("ctable").innerHTML = out.join("");
    T.tableEls = [...$("ctable").querySelectorAll(".e")];
    T.tableShown = "";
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

  // Upper strip, the whole tape: bands, stone mix, stack depth, input ticks. Drawn once per width.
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
      T.bands.forEach((band, k) => {
        const x0 = (Math.max(0, band.f - 1) / n) * w, x1 = ((k + 1 < T.bands.length ? T.bands[k + 1].f - 1 : n) / n) * w;
        ctx.fillStyle = rgba(CYAN, k % 2 ? 0.2 : 0.11);
        ctx.fillRect(x0, BAND.section[0], Math.max(1, x1 - x0 - 1), BAND.section[1]);
        const label = band.label.find((s) => x1 - x0 > ctx.measureText(s).width + 12);
        if (label) { ctx.fillStyle = CYAN; ctx.fillText(label, x0 + 6, BAND.section[0] + 8); }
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

  // ---- the barcode: the cells in A, the width n, the class and cell under test ----------------------

  // What the frame shows of the barcode: its cells, how many are in A, the latest cell copied, and
  // during the scan the run, its width record and the scan values the lens reads.
  function view(vm, st) {
    const pl = T.plain;
    const sec = vm.frame > 0 && T.lens ? SECTIONS[T.lens.phaseOfOp[T.tape.op[vm.frame]]] : "setup";
    if (st && (st.phase === 2 || (st.phase === 3 && st.run >= 0))) {
      const run = pl.runs[st.run], w = run.widths.find((x) => x.n === st.n) || run.widths[run.widths.length - 1];
      const line = T.part === 1 ? pl.lines[st.run] : null;
      return { sec, cells: run.cells, copied: run.cells.length, latest: -1, run, w, line, scan: true };
    }
    const b = st ? clamp(st.b, 0, pl.lines.length - 1) : 0;
    const cells = T.part === 1 ? pl.lines[b].cells : pl.runs[0].cells;
    const inA = st && st.phase === 1 ? clamp((vm.aipLen || 0) - T.lens.CELL0, 0, cells.length) : 0;
    const copied = sec === "pad" || (st && st.phase === 3) ? cells.length : inA;
    return { sec, cells, copied, latest: sec === "copy" && copied > 0 ? copied - 1 : -1, run: null, w: null, line: T.part === 1 ? pl.lines[b] : null, scan: false };
  }

  // Cells per row: a whole number of classes when the width n allows, so each class is a column.
  function layout(L, n, w, h) {
    const balanced = Math.max(1, Math.round(Math.sqrt((L * w) / h)));
    let W = balanced;
    if (n) {
      W = n <= balanced ? n * Math.max(1, Math.round(balanced / n)) : n;
      if (w / W < 9) W = balanced;
    }
    W = Math.min(W, Math.max(1, L));
    const head = !!n && W % n === 0, rows = Math.ceil(L / W) + (head ? 1 : 0);
    const cs = Math.max(4, Math.min(48, Math.floor(w / W), Math.floor(h / (rows + (head ? 0.35 : 0)))));
    return { W, rows, head, cs };
  }
  const codeGeo = { x0: 0, y0: 0, cs: 1, W: 1, L: 0, top: 0 };

  function drawCode(vm, st) {
    const { ctx, w, h } = fit($("code"), CHART_H);
    ctx.clearRect(0, 0, w, h);
    const v = view(vm, st), L = v.cells.length, n = v.scan ? st.n : 0, padL = 30, padT = 6;
    const G = layout(L, n, w - padL - 8, h - padT - 6), cs = G.cs, W = G.W;
    const gridW = cs * W, x0 = padL + Math.floor((w - padL - 8 - gridW) / 2);
    const top = padT + (G.head ? Math.round(cs * 1.35) : 0), y0 = top;
    Object.assign(codeGeo, { x0, y0, cs, W, L, top: padT, head: G.head, n });
    const px = (k) => x0 + (k % W) * cs, py = (k) => y0 + Math.floor(k / W) * cs;
    const inClass = (k) => v.scan && st.start < n && k % n === st.start;
    // The class under test: a band behind its cells and its instruction.
    if (v.scan && st.start < n) {
      ctx.fillStyle = rgba(CYAN, 0.13);
      for (let k = st.start; k < L; k += n) ctx.fillRect(px(k), py(k), cs, cs);
      if (G.head) for (let col = st.start; col < W; col += n) ctx.fillRect(x0 + col * cs, padT, cs, top - padT);
    }
    // Row labels: the cell index at the start of each row.
    ctx.font = `10px ${MONO}`; ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillStyle = FAINT;
    const every = cs < 12 ? Math.ceil(12 / cs) : 1;
    for (let r = 0; r * W < L; r += every) ctx.fillText(String(r * W), x0 - 6, y0 + r * cs + cs / 2 + 0.5);
    // Cells: a known color fills its square; a ? cell is a dark square; cells not in A yet are dim.
    const inset = cs >= 10 ? 1.5 : 0.5, rr = Math.min(3, cs / 5);
    ctx.textAlign = "center"; ctx.font = `${Math.max(8, Math.round(cs * 0.5))}px ${MONO}`;
    for (let k = 0; k < L; k++) {
      const c = v.cells[k], x = px(k), y = py(k), here = k < v.copied;
      ctx.globalAlpha = here ? 1 : 0.16;
      ctx.beginPath(); ctx.roundRect(x + inset, y + inset, cs - 2 * inset, cs - 2 * inset, rr);
      if (c) { ctx.fillStyle = mix(STONE[c], "#0b100e", 0.12); ctx.fill(); }
      else { ctx.fillStyle = "#0c1210"; ctx.fill(); ctx.strokeStyle = rgba(INK, 0.14); ctx.lineWidth = 1; ctx.stroke(); }
      if (cs >= 15) { ctx.fillStyle = c ? "#07090a" : FAINT; ctx.fillText(SYM[c], x + cs / 2, y + cs / 2 + 1); }
    }
    ctx.globalAlpha = 1;
    if (v.latest >= 0) {
      ctx.strokeStyle = STONE[5]; ctx.lineWidth = 2;
      ctx.strokeRect(px(v.latest) + 1, py(v.latest) + 1, cs - 2, cs - 2);
    }
    if (!v.scan) return;
    // Top row: the instruction of each class, the class's one known color.
    if (G.head) {
      const sz = Math.max(4, Math.round(cs * 0.22)), done = st.start >= n;
      for (let col = 0; col < W; col++) {
        const j = col % n, x = x0 + col * cs;
        const c = done || j < st.start ? v.w.seens[j] : j === st.start ? st.seen : -1;
        if (c < 0) { ctx.fillStyle = rgba(INK, 0.1); ctx.fillRect(x + inset, top - sz - 3, cs - 2 * inset, 1); continue; }
        ctx.fillStyle = c ? STONE[c] : rgba(INK, 0.22);
        ctx.fillRect(x + inset, top - sz - 3, cs - 2 * inset, sz);
        if (cs >= 13) { ctx.fillStyle = c ? INK : FAINT; ctx.fillText(SYM[c], x + cs / 2, top - sz - 3 - cs * 0.4); }
      }
    }
    // Cells of this class the scan has read, then the cell under test and a clash.
    const dot = Math.max(1.5, cs * 0.11);
    ctx.fillStyle = CYAN;
    for (let k = st.start; k < Math.min(st.i, L) && inClass(k); k += n) {
      ctx.beginPath(); ctx.arc(px(k) + cs - dot - 2, py(k) + cs - dot - 2, dot, 0, 7); ctx.fill();
    }
    if (st.ci >= 0) {
      const k = st.ci;
      ctx.strokeStyle = CYAN; ctx.lineWidth = 2.25; ctx.shadowColor = CYAN; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(px(k) + cs / 2, py(k) + cs / 2, cs * 0.62, 0, 7); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (st.i < L && st.start < n) {
      ctx.strokeStyle = CYAN; ctx.lineWidth = 2; ctx.shadowColor = CYAN; ctx.shadowBlur = 9;
      ctx.strokeRect(px(st.i) + 1, py(st.i) + 1, cs - 2, cs - 2);
      ctx.shadowBlur = 0;
    }
  }

  // The scan values on the stack against the loop of solution_bare.py at this point.
  function verdict(vm, st) {
    if (!st || st.phase !== 2) return null;
    const h = st.have, run = T.plain.runs[st.run];
    const want = st.pre ? { n: 1, start: 0, i: 0, seen: 0, c: run.cells[0] } : S.day4Expected(st.up, st.res, T.plain.passes[st.pass], run.cells);
    const got = { n: h.n, start: h.start, i: h.I === null ? null : h.I - T.lens.CELL0, seen: h.S === null ? null : (h.S - 1) / 7, c: h.c };
    const label = { n: "n", start: "start", i: "I", seen: "S", c: "c" };
    const shown = (k, x) => (k === "i" ? x + T.lens.CELL0 : k === "seen" ? 7 * x + 1 : x);
    const off = ["n", "start", "i", "seen"].filter((k) => got[k] === null);
    for (const k in got) if (got[k] !== null && got[k] !== want[k]) return { bad: true, text: `${label[k]} = ${shown(k, got[k])}, but solution_bare.py has ${shown(k, want[k])} at this point.` };
    if (off.length) return { off: true, text: `${off.map((k) => label[k]).join(" and ")} ${off.length === 1 ? "is" : "are"} off the stack for a moment.` };
    return { text: `n = ${got.n}, start = ${got.start}, I = ${got.i + T.lens.CELL0}, S = ${7 * got.seen + 1}, as in solution_bare.py.` };
  }

  function drawCodePanels(vm, st) {
    const led = $("code-led"), note = $("code-note"), pl = T.plain, v = view(vm, st), L = v.cells.length;
    const where = T.part === 1 ? `barcode ${(v.line ? v.line.b : 0) + 1} of ${pl.lines.length}` : `${plural(pl.lines.length, "line")} joined`;
    $("code-sub").textContent = `${where} · ${plural(L, "cell")}` + (v.scan ? ` · ${st.n} per class` : "");
    const say = (cls, text) => { led.className = "led " + cls; note.textContent = text; };
    if (!st || st.phase === 0) say("dark", "No barcode yet: the setup moves the stones to their columns.");
    else if (st.phase === 1) {
      const which = T.part === 1 ? `barcode ${st.b + 1}` : "the document";
      if (v.sec === "table") say("dark", `Starting A for ${which}: A[0] and the color table, ${clamp((vm.aipLen || 0) - 1, 0, 49)} of 49 entries.`);
      else if (v.sec === "copy") say("dark", `Copying ${T.part === 1 ? which : `line ${st.b + 1}`} into A: ${v.copied} of ${plural(L, "cell")} in A.`);
      else say("dark", `Padding A with ${plural(L, "cell")} of 8 past the last cell.`);
    } else if (st.phase === 3) {
      const good = vm.out.replace(/\n$/, "") === String(pl.total), who = T.part === 1 ? "solution_bare.py" : "solution2_bare.py";
      say(vm.out && !good ? "bad" : "lens", vm.out ? (good ? `The program printed ${pl.total}, as ${who} gives.` : `The program printed ${vm.out.trim()}; ${who} gives ${pl.total}.`) : `${T.part === 1 ? "T" : "n"} comes up to print.`);
    } else {
      const ver = verdict(vm, st), tNow = st.have.T;
      if (ver.bad) say("bad", ver.text);
      else if (T.part === 1 && tNow !== null && tNow !== T.sums[st.done]) say("bad", `T = ${tNow}, but the first ${plural(st.done, "barcode")} sum to ${T.sums[st.done]}.`);
      else if (ver.off && T.part === 1 && tNow !== null && st.have.n === null) say("lens", `T = ${tNow}, the sum solution_bare.py gives for ${st.done === 1 ? "the first barcode" : `the first ${st.done} barcodes`}.`);
      else say(ver.off ? "dark" : "lens", ver.text);
    }

    // The pass in progress.
    const scan = v.scan, live = scan && st.start < st.n, read = scan && !st.pre && st.v >= 0;
    $("now-sub").textContent = scan ? (st.pre ? "before the first pass" : `pass ${fmt(st.pass - v.run.first + 1)} of ${fmt(v.run.passes.length)}`) : "";
    const res = { fit: "fits", end: "class ends", clash: "clash" }[st && st.res] || (read ? `A[${7 * st.rs + 1} + ${st.rc}]` : "");
    const cells = [
      ["n", scan ? st.n : "·", scan ? (st.start >= st.n ? "fewest" : "tried") : "", false],
      ["start", scan ? st.start : "·", live ? `${st.n - st.start} left` : scan ? "all passed" : "", false],
      ["cell i", live && st.i < L ? `${st.i} ${glyph(v.cells[st.i])}` : "·", live && st.i < L ? `I = ${st.i + T.lens.CELL0}` : "", live],
      ["seen", live ? glyph(st.seen) : "·", live ? `S = ${7 * st.seen + 1}` : "", false],
      ["v", read ? st.v : "·", res, read],
    ];
    $("now").innerHTML = cells.map(([k, val, e, aim]) =>
      `<div class="${aim ? "aim" : ""}"><div class="k">${k}</div><div class="v">${typeof val === "string" && val.includes("<b") ? val : esc(val)}</div><div class="e" title="${esc(e)}">${esc(e) || "&nbsp;"}</div></div>`).join("");

    // The widths tried on this barcode, the latest at the bottom.
    const rows = [];
    let count = 0;
    if (scan) {
      const ws = v.run.widths.filter((x) => x.n <= st.n);
      count = ws.length;
      for (const x of ws.slice(-WIDTH_ROWS)) {
        const cur = x.n === st.n, cl = x.clash;
        let text, passes = "";
        if (cur && st.start < st.n) { text = `class ${st.start} of ${st.n}, so far`; }
        else if (cur && !x.clash) { text = "every class fits: " + x.seens.map(glyph).join(""); passes = plural(x.passes, "pass"); }
        else { text = `cell ${cl.i} is ${glyph(cl.c)}, class ${cl.start} saw ${glyph(cl.seen)}`; passes = plural(x.passes, "pass"); }
        if (cur && st.ci >= 0) text = `cell ${st.ci} is ${glyph(st.cc)}, class ${x.clash ? x.clash.start : st.start} saw ${glyph(st.cseen)}`;
        rows.push(`<span class="n${cur ? " cur" : ""}">n = ${x.n}</span><span class="${cur ? "cur" : ""}">${text}</span><span class="p">${passes}</span>`);
      }
    } else rows.push(`<span class="n">·</span><span>the scan starts after the padding</span><span></span>`);
    $("widths").innerHTML = rows.join("");
    $("widths-sub").textContent = scan ? `${plural(count, "width")}${count > WIDTH_ROWS ? `, the last ${WIDTH_ROWS} shown` : ""}` : "";
  }

  // The color table: entries already in A, and the entry this pass read.
  function drawTable(vm, st) {
    const v = view(vm, st), building = st && st.phase === 1 && v.sec === "table";
    const have = !st || st.phase === 0 ? 0 : building ? clamp((vm.aipLen || 0) - 1, 0, 49) : 49;
    const aim = st && st.phase === 2 && !st.pre && st.rs >= 0 ? 7 * st.rs + st.rc : -1;
    const key = have + ":" + aim;
    if (T.tableShown !== key) {
      T.tableEls.forEach((el, k) => { el.classList.toggle("off", k >= have); el.classList.toggle("aim", k === aim); });
      T.tableShown = key;
    }
    $("table-sub").textContent = aim >= 0 ? `read A[${aim + 1}] = ${st.v}` : building ? `${have} of 49 entries in A` : "A[1] to A[49]";
  }

  // ---- panels: each keeps one height from frame to frame -----------------------------------------

  const NAME = /^(junk|exit|T|B|L|m|k|more|A|n|start|I|Inew|S|S1|c|v|fits|end)$/;
  const showValue = (v) => (!Array.isArray(v) || v.length <= 4 ? S.show(v) : `[${v.slice(0, 2).map(S.show).join(", ")}, ... ${fmt(v.length)} values]`);

  function drawStack(vm) {
    const n = vm.stack.length, base = T.lens ? T.lens.BASE : 0;
    const floor = Math.min(n, base), work = n - floor, rows = [], blank = '<div class="row"></div>';
    const row = (k) => {
      const s = vm.sym[k], isName = !!s && NAME.test(s);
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
        const asked = p.notes[blk.line - 1] && p.notes[blk.line - 1].includes("?") ? p.notes[blk.line - 1] : p.notes[blk.line] || "line " + (blk.line + 1);
        const side = blk.elseOp >= 0 && vm.last.op >= blk.elseOp ? "else" : "then";
        rows.push(`<div class="blk"><i class="chip s6"></i><span class="kind">If</span><span class="what">${esc(asked)}</span><span class="cnt">${side}</span></div>`);
      }
    }
    $("blocks").innerHTML = rows.join("") || '<div class="blk none">top level</div>';
  }

  function drawIO(vm, st) {
    const pl = T.plain, v = T.lens ? view(vm, st) : null;
    let cur = -1;
    T.rowEls.forEach((el, k) => {
      const line = pl.lines[k];
      let cls = "lv", res = "";
      if (st && st.phase >= 1) {
        if (T.part === 1) {
          const done = k < st.done, here = !done && k === st.b && st.phase < 3;
          if (done) { cls += " done"; res = `n = ${pl.runs[k].n}`; }
          else if (here) { cls += " cur"; res = st.phase === 2 ? `trying n = ${st.n}` : v.sec === "table" ? "table" : v.sec === "copy" ? `copying ${v.copied}` : "padding"; }
          if (here) cur = k;
        } else {
          const copying = st.phase === 1 && v.sec === "copy" && k === st.b;
          const inA = clamp((vm.aipLen || 0) - T.lens.CELL0 - line.off, 0, line.L);
          if (st.phase >= 2 || v.sec === "pad" || (st.phase === 1 && k < st.b)) { cls += " done"; res = `${line.L} of ${line.L}`; }
          else if (copying) { cls += " cur"; res = `${inA} of ${line.L}`; cur = k; }
        }
      }
      if (T.rowState[k] !== cls + res) { el.className = cls; el.lastChild.textContent = res; T.rowState[k] = cls + res; }
    });
    if (cur >= 0 && cur !== T.rowShown) {
      const box = $("lines"), el = T.rowEls[cur];
      if (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop - box.clientHeight / 2;
      T.rowShown = cur;
    }
    $("io-sub").textContent = `${fmt(vm.inPos)} of ${fmt(T.input.length)} numbers read`;

    const out = vm.out.replace(/\n$/, ""), finished = vm.out.endsWith("\n"), want = pl.total;
    const good = finished && out === String(want), who = T.part === 1 ? "solution_bare.py" : "solution2_bare.py";
    $("sheet").innerHTML = '<div class="hd">Output</div>' +
      (vm.out ? `<div class="out">${esc(out)}${good ? '<span class="rstamp">Checked</span>' : ""}</div>` : '<div class="blank">nothing printed yet</div>') +
      (finished ? `<div class="blank">${good ? `same answer as ${who}` : `${who} gives ${want}`}</div>` : "");
  }

  function drawListing(vm) {
    const p = T.program, tape = T.tape, f = vm.frame;
    const now = f > 0 ? T.opEls[tape.op[f]] : null, next = f < tape.length ? T.opEls[tape.op[f + 1]] : null;
    if (T.nowEl !== now) { if (T.nowEl) T.nowEl.classList.remove("now"); if (now) now.classList.add("now"); T.nowEl = now; }
    if (T.nextEl !== next) { if (T.nextEl) T.nextEl.classList.remove("nxt"); if (next) next.classList.add("nxt"); T.nextEl = next; }
    const line = T.srcEls[f > 0 ? p.ops[tape.op[f]].line : p.ops[0].line];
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
    for (const b of $("jumps").children) b.setAttribute("aria-current", String(SECTIONS[+b.dataset.section] === sectionOf(seg.kind)));
  }

  function render() {
    if (!T || state.view === "problem") return;
    const vm = T.tape.seek(state.f), seg = segAt(state.f);
    const st = T.lens ? T.lens.state(vm) : null;
    drawDeck(vm, seg); drawTape(); drawFilm();
    drawCommand(vm, seg); drawField(vm); drawIO(vm, st);
    if (T.lens) { drawCode(vm, st); drawCodePanels(vm, st); drawTable(vm, st); }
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
  // Lands on the frame made by the section's first command, in the barcode the playhead is on when
  // that barcode has the section, so the panels already show that section.
  function jumpTo(section) {
    const want = SECTIONS[section], b = segAt(state.f).b;
    const all = T.segs.filter((s) => sectionOf(s.kind) === want);
    const seg = (T.part === 1 && all.find((s) => s.b === b)) || all[0];
    if (seg) go(seg.f);
  }
  // The start of the segment before or after the playhead: setup, table, copy, pad, a pass of the scan, print.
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
  // The cell of the barcode under the pointer, or -1.
  function cellAt(e) {
    const G = codeGeo, r = e.currentTarget.getBoundingClientRect();
    const col = Math.floor((e.clientX - r.left - G.x0) / G.cs), row = Math.floor((e.clientY - r.top - G.y0) / G.cs), k = row * G.W + col;
    return col < 0 || col >= G.W || row < 0 || k >= G.L ? -1 : k;
  }
  // The pass that reads cell k of the barcode on screen: at the width on screen if one does, else the first.
  function passFor(k) {
    const st = T.lens.state(T.tape.seek(state.f));
    if (st.phase !== 2) return null;
    const run = T.plain.runs[st.run], ps = run.passes.filter((p) => p.i === k);
    const p = ps.find((x) => x.n === st.n) || ps[0];
    return p ? T.passSeg[run.first + p.k] : null;
  }
  function codeTip(e) {
    const k = cellAt(e);
    if (k < 0) { hideTip(); return; }
    const st = T.lens.state(T.tape.seek(state.f)), v = view(T.tape.vm, st), c = v.cells[k];
    let text = `cell ${k}: ${c ? COLOR_NAME[c] : "?, any color"}\nA[${k + T.lens.CELL0}] = ${c}`;
    if (v.scan) text += `\nclass ${k % st.n} at n = ${st.n}`;
    if (passFor(k)) text += "\nclick to jump to the pass that reads this cell";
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

    $("code").addEventListener("pointermove", (e) => { if (T.lens) codeTip(e); });
    $("code").addEventListener("pointerleave", hideTip);
    $("code").addEventListener("click", (e) => {
      const k = T.lens ? cellAt(e) : -1, seg = k >= 0 && passFor(k);
      if (seg) go(seg.f);
    });

    $("transport").addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b) ACTIONS[b.dataset.act](); });
    $("speeds").addEventListener("click", (e) => { const b = e.target.closest("[data-speed]"); if (b) setSpeed(+b.dataset.speed); });
    $("jumps").addEventListener("click", (e) => { const b = e.target.closest("[data-section]"); if (b) jumpTo(+b.dataset.section); });
    $("lines").addEventListener("click", (e) => {
      const el = e.target.closest("[data-i]"), seg = el && T.lineSeg[+el.dataset.i];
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
