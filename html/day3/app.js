// The Stones console: every panel around a tape (tape.js) of a Day 3 run.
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
  const ROSE = token("--rose"), CYAN = token("--cyan"), INK = token("--ink"), FAINT = token("--faint");
  const MONO = '"Share Tech Mono", ui-monospace, Menlo, monospace', UI = '"Chakra Petch", system-ui, sans-serif';
  const LETTER = ["", "R", "O", "Y", "G", "B", "P"];
  const DOMAIN = ["", "constants", "comparisons and arrays", "arithmetic", "stack moves", "input and output", "loops and branches"];
  const SPEEDS = [2, 20, 200, 2000, 20000];
  const SPEED_LABEL = ["2", "20", "200", "2k", "20k"];
  const STRIDE = 9;             // lower strip: pixels per frame
  const WORK_ROWS = 16;         // stack panel: row slots for the values above the setup leftovers
  const CHART_H = 330;          // height of the map
  const CHART_H2 = 480;         // height of the map in part 2, which adds G's ground rows above the map
  const CORNERS = ["TL", "TR", "BL", "BR"];

  const INPUTS = Object.fromEntries(S.DATA.inputs.map((i) => [i.id, i]));
  const VIEWS = ["problem", "example", "larger"];   // one per tab; the last two play a tape on that input
  const SECTIONS = { 1: ["setup", "copy", "count", "print"], 2: ["setup", "build", "walk", "print"] };
  const SECTION_NAME = { setup: "Setup", copy: "Copy", count: "Count", build: "Build G", walk: "Walk", print: "Print" };
  const sectionOf = (kind) => (kind === "map" || kind === "cell" ? "count" : kind === "tree" ? "walk" : kind);
  // The map's key, by part: swatch classes and text.
  const MAP_KEY = {
    1: [["tree", "tree"], ["ground", "ground"], ["box lens", "cell a, top-left corner"], ["dashed lens", "square under test"],
      ["dot lens", "corner read: a tree"], ["ring lens", "corner read: ground"], ["outline", "square counted"], ["box s5", "latest cell copied into A"]],
    2: [["tree", "tree"], ["ground", "ground"], ["above", "G's ground above the map"], ["box s5", "latest cell appended to G"],
      ["box lens", "tree P, the last corner"], ["win", "window of tree P"], ["rowsw", "row the walk is on"],
      ["xsq", "tree Q, west of P"], ["dashed lens", "square under test"], ["dot lens", "corner read: a tree"],
      ["ring lens", "corner read: ground"], ["outline tilt", "square counted"]],
  };

  const state = { view: "example", tape: "part1", f: 0, pos: 0, dir: 0, speed: 2000 };
  const loaded = {};
  let T = null;                 // the loaded tape and what was built for it
  const memoFrame = {};         // per input and tape: the frame last shown
  const memoTape = {};          // per input: the tape last shown
  let raf = 0, lastTick = 0, hashTimer = 0, viewTicket = 0, sidesShown = "";

  function hex(c) { return [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); }
  function mix(a, b, t) {
    const A = hex(a), B = hex(b);
    return "rgb(" + A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(",") + ")";
  }
  function rgba(c, alpha) { return `rgba(${hex(c).join(",")},${alpha})`; }

  // ---- loading a tape ----------------------------------------------------------------------

  // The tape of program id (part1, part2) on the file the input inputId (example, larger) gives it,
  // run once and kept.
  function load(inputId, id) {
    const key = inputId + ":" + id;
    if (!loaded[key]) {
      const meta = S.DATA.tapes.find((t) => t.id === id), file = INPUTS[inputId].files[id];
      const program = S.compile(meta.lines.join("\n"));
      let lens = null;
      try { lens = S.day3Lens(program); } catch (e) { console.warn(e.message); }
      const maps = S.day3Parse(S.DATA.files[file]), input = S.day3Shape(maps);
      const tape = new S.Tape(program, input, lens);
      const lineStart = new Uint8Array(tape.length + 2);   // 1 where the command that makes frame g starts a source line
      tape.marks.line.forEach((f) => { if (f < tape.length) lineStart[f + 1] = 1; });
      const t = { key, inputId, id, part: meta.part, file, meta, program, lens, maps, input, tape, lineStart, strip: null };
      t.segs = lens ? lens.segments(tape) : [{ f: 0, kind: "setup", i: -1 }];
      if (t.part === 2) load2(t); else load1(t);
      loaded[key] = t;
    }
    T = loaded[key];
    state.tape = id;
    memoTape[inputId] = id;
    const part = T.part, unit = part === 1 ? "cell" : "tree";
    buildListing();
    $("maps").innerHTML = T.plain.maps.map((m) =>
      `<div class="lv" data-i="${m.mi}"><span class="no">${m.mi + 1}</span><span class="t">${m.h} x ${m.w}, ${plural(m.trees, "tree")}</span><span class="res"></span></div>`).join("");
    T.mapEls = [...$("maps").children];
    T.mapState = [];
    $("map-note").textContent = T.lens ? "" : "This program lacks the comments the map reads.";
    $("jumps").innerHTML = T.lens ? SECTIONS[part].map((kind, k) => `<button data-section="${k}"><kbd>${k + 1}</kbd>${SECTION_NAME[kind]}</button>`).join("") : "";
    $("map-key").innerHTML = MAP_KEY[part].map(([sw, text]) => `<li><i class="sw ${sw}"></i>${esc(text)}</li>`).join("");
    $("sides-lab").textContent = part === 1 ? "Squares by side" : "Squares by box";
    $("sides-key").hidden = part === 1;
    $("sides").style.minHeight = T.maxRows * 21 - 4 + "px";
    $("name-key").textContent = part === 1 ? "d" : "cs";
    $("expr-key").textContent = part === 1 ? "a + d" : "fQ + B";
    $("strip-key").textContent = part === 1 ? "setup, the copy into A, one band per map, print" : "setup, then G and the walk of each map, print";
    $("io-click").textContent = part === 1 ? "click a map to jump to its count" : "click a map to jump to its walk";
    document.querySelector('[data-act="seg-back"]').title = `Back one ${unit}`;
    document.querySelector('[data-act="seg-fwd"]').title = `Forward one ${unit}`;
    $("bay-sub").textContent = `${INPUTS[inputId].title} (Day-03/${T.file}), ${plural(T.maps.length, "map")}, ${plural(T.plain.cells, "cell")} · ${T.meta.title}: ${T.meta.sub}`;
    $("deck-sub").textContent = `${fmt(T.tape.length)} frames, one per command`;
    $("list-sub").textContent = `${T.meta.file} · ${fmt(T.program.ops.length)} commands`;
    $("vfd-total").textContent = "/ " + fmt(T.tape.length);
    $("vfd-frame").style.width = fmt(T.tape.length).length + "ch";   // room for the largest frame number
    $("tape").setAttribute("aria-valuemax", T.tape.length);
    document.querySelectorAll(".cass").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tape === id)));
    sidesShown = "";
  }

  // Part 1: the squares by side, cell i of the count over every map, and the bands of the upper strip.
  function load1(t) {
    t.plain = S.day3Plain(t.maps);
    // Cell i of the count, over every map: its map, row, column and index in A.
    t.cells = [];
    t.plain.maps.forEach((m) => { for (let k = 0; k < m.h * m.w; k++) t.cells.push({ mi: m.mi, r: Math.floor(k / m.w), c: k % m.w, a: m.base + k }); });
    t.cellSeg = new Map();
    t.mapSeg = [];
    t.segs.forEach((s) => { if (s.kind === "cell") t.cellSeg.set(t.cells[s.i].a, s); if (s.kind === "map") t.mapSeg[s.i] = s; });
    // Bands of the upper strip: setup, the copy, one band per map, print.
    t.bands = [];
    t.segs.forEach((s) => {
      const label = s.kind === "map" ? `MAP ${s.i + 1}` : s.kind === "cell" ? null : s.kind === "copy" ? (s.i ? null : "COPY") : SECTION_NAME[s.kind].toUpperCase();
      if (label) t.bands.push({ f: s.f, label });
    });
    t.bySide = (count) => {
      const n = new Array(t.plain.maxSide + 1).fill(0);
      for (let k = 0; k < count; k++) n[t.plain.squares[k].d]++;
      return n;
    };
    t.maxBySide = Math.max(1, ...t.bySide(t.plain.total));
    t.maxRows = t.plain.maxSide;
  }

  // Part 2: tree i of the walk over every map, the squares by box, and the bands of the upper strip.
  function load2(t) {
    t.plain = S.day3Plain2(t.maps);
    t.treeSeg = new Map();   // "map:slot" of tree P -> the segment of its walk
    t.mapSeg = [];
    t.bands = [];
    t.segs.forEach((s) => {
      if (s.kind === "tree") { const tr = t.plain.trees[s.i]; t.treeSeg.set(tr.mi + ":" + tr.slot, s); }
      if (s.kind === "walk") t.mapSeg[s.i] = s;
      const label = s.kind === "build" ? `MAP ${s.i + 1}` : s.kind === "walk" ? `WALK ${s.i + 1}` : s.kind === "tree" ? null : SECTION_NAME[s.kind].toUpperCase();
      if (label) t.bands.push({ f: s.f, label });
    });
    // Squares counted among the first count, by box: aligned[s] grid-aligned, tilted[s] at a tilt.
    t.byBox = (count) => {
      const aligned = new Array(t.plain.maxBox + 1).fill(0), tilted = aligned.slice();
      for (let k = 0; k < count; k++) { const q = t.plain.squares[k]; (q.aligned ? aligned : tilted)[q.box]++; }
      return { aligned, tilted };
    };
    const all = t.byBox(t.plain.total);
    t.maxByBox = Math.max(1, ...all.aligned.map((a, k) => a + all.tilted[k]));
    t.maxRows = t.plain.maxBox;
  }

  // ---- segments: setup, a copy per map, a count per map with a segment per cell, print ------

  function segAt(f) {
    const s = T.segs;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid].f <= f) lo = mid; else hi = mid - 1; }
    return s[lo];
  }
  function segName(seg) {
    const N = T.maps.length;
    if (seg.kind === "copy") return `Copy map ${seg.i + 1} of ${N}`;
    if (seg.kind === "map") return `Map ${seg.i + 1} of ${N}`;
    if (seg.kind === "cell") { const c = T.cells[seg.i]; return `Map ${c.mi + 1}, cell (${c.r}, ${c.c})`; }
    if (seg.kind === "build") return `Map ${seg.i + 1} of ${N}, build G`;
    if (seg.kind === "walk") return `Map ${seg.i + 1} of ${N}, walk`;
    if (seg.kind === "tree") { const t = T.plain.trees[seg.i]; return `Map ${t.mi + 1}, tree P (${t.r}, ${t.c})`; }
    return SECTION_NAME[seg.kind];
  }

  // ---- static parts: lamps, controls, listing, the example maps --------------------------------

  function buildStatic() {
    $("lamps").innerHTML = [1, 2, 3, 4, 5, 6].map((c) =>
      `<div class="lamp s${c}" data-stone="${c}" title="${DOMAIN[c]}"><i></i>${S.COLORS[c]}</div>`).join("");
    $("speeds").innerHTML = SPEEDS.map((s, k) => `<button role="radio" data-speed="${s}">${SPEED_LABEL[k]}</button>`).join("");
    $("cassettes").innerHTML = S.DATA.tapes.map((t) =>
      `<button class="cass" role="radio" data-tape="${t.id}"><b>${t.title}</b>${t.sub}<i>${t.file}</i></button>`).join("");
    const grids = (rows, pl) => rows.map((r, k) =>
      `<figure><pre>${r.join("\n")}</pre><figcaption>${plural(pl.maps[k].squares, "square")}</figcaption></figure>`).join("");
    const maps = S.day3Parse(S.DATA.files.example), maps2 = S.day3Parse(S.DATA.files.example2);
    $("example-grids").innerHTML = grids(maps, S.day3Plain(maps));
    $("example2-grids").innerHTML = grids(maps2, S.day3Plain2(maps2));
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
        if (x1 - x0 > ctx.measureText(band.label).width + 12) { ctx.fillStyle = CYAN; ctx.fillText(band.label, x0 + 6, BAND.section[0] + 8); }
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

  // ---- the map: the grid in progress, the square under test, the squares counted --------------

  // What the frame shows of the maps: the map, the cells copied into A so far, the cell and the side
  // under test, and how many squares of the whole input the program has counted.
  function view(vm, st) {
    const pl = T.plain, N = pl.maps.length;
    if (!st || st.phase === 0) return { m: pl.maps[0], copied: 0, latest: -1, k: -1, d: 0, counted: 0 };
    if (st.phase === 1) {
      const m = pl.maps[clamp(st.cm, 0, N - 1)], copied = clamp((vm.aipLen || 0) - m.base, 0, m.h * m.w);
      return { m, copied, latest: copied - 1, k: -1, d: 0, counted: 0 };
    }
    if (st.phase === 3 || st.mi < 0) {
      const m = pl.maps[st.mi < 0 ? 0 : N - 1];
      return { m, copied: m.h * m.w, latest: -1, k: -1, d: 0, counted: st.mi < 0 ? 0 : pl.total };
    }
    const m = pl.maps[st.mi], k = st.cell - m.base;
    const counted = S.day3Before(pl, st.cell, st.d) + st.sq;
    return { m, copied: m.h * m.w, latest: -1, k: k >= 0 && k < m.h * m.w ? k : -1, d: st.d, counted };
  }
  const mapGeo = { x0: 0, y0: 0, cs: 1, m: null, up: 0 };

  function drawMap(vm, st) {
    const { ctx, w, h } = fit($("map"), CHART_H);
    ctx.clearRect(0, 0, w, h);
    const v = view(vm, st), m = v.m, padL = 24, padT = 20;
    const cs = Math.max(6, Math.min(60, Math.floor((w - padL - 8) / m.w), Math.floor((h - padT - 8) / m.h)));
    const x0 = padL + Math.floor((w - padL - 8 - cs * m.w) / 2), y0 = padT;
    Object.assign(mapGeo, { x0, y0, cs, m });
    const cx = (c) => x0 + (c + 0.5) * cs, cy = (r) => y0 + (r + 0.5) * cs;
    ctx.font = `10px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = FAINT;
    const every = cs < 14 ? 2 : 1;
    for (let c = 0; c < m.w; c += every) ctx.fillText(String(c), cx(c), 10);
    ctx.textAlign = "right";
    for (let r = 0; r < m.h; r += every) ctx.fillText(String(r), x0 - 6, cy(r) + 0.5);
    // Cells: a tree is a disc, ground a dot; cells not copied into A yet are dim.
    const rad = Math.max(2, cs * 0.26);
    for (let k = 0; k < m.h * m.w; k++) {
      const r = Math.floor(k / m.w), c = k % m.w, x = x0 + c * cs, y = y0 + r * cs, here = k < v.copied;
      ctx.fillStyle = here ? "#0c1210" : "#080b0a"; ctx.fillRect(x + 1, y + 1, cs - 1, cs - 1);
      ctx.beginPath();
      if (m.g[k]) { ctx.arc(cx(c), cy(r), rad, 0, 7); ctx.fillStyle = rgba(INK, here ? 0.75 : 0.16); }
      else { ctx.arc(cx(c), cy(r), 1.4, 0, 7); ctx.fillStyle = rgba(FAINT, here ? 0.9 : 0.3); }
      ctx.fill();
    }
    if (v.latest >= 0) {
      ctx.strokeStyle = STONE[5]; ctx.lineWidth = 1.5;
      ctx.strokeRect(x0 + (v.latest % m.w) * cs + 1.5, y0 + Math.floor(v.latest / m.w) * cs + 1.5, cs - 2, cs - 2);
    }
    // The squares counted so far in this map; the latest one is bright.
    const sq = T.plain.squares, last = v.counted - 1;
    ctx.lineJoin = "round";
    for (let i = m.first; i < v.counted && i < sq.length && sq[i].mi === m.mi; i++) {
      const s = sq[i];
      ctx.strokeStyle = rgba(INK, i === last ? 0.95 : 0.32); ctx.lineWidth = i === last ? 2 : 1.25;
      ctx.strokeRect(cx(s.c), cy(s.r), s.d * cs, s.d * cs);
    }
    if (v.k < 0) return;
    // Cell a, then the square of side d under test and the corners read so far.
    const r = Math.floor(v.k / m.w), c = v.k % m.w;
    ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5;
    ctx.shadowColor = CYAN; ctx.shadowBlur = 8;
    ctx.strokeRect(x0 + c * cs + 1.5, y0 + r * cs + 1.5, cs - 2, cs - 2);
    ctx.shadowBlur = 0;
    if (!v.d) return;
    const d = v.d;
    ctx.setLineDash([4, 3]); ctx.lineWidth = 1.25;
    ctx.strokeRect(cx(c), cy(r), d * cs, d * cs);
    ctx.setLineDash([]);
    const vals = [st.tl, st.tr, st.bl, st.br], at = [[r, c], [r, c + d], [r + d, c], [r + d, c + d]];
    const cr = Math.max(3, cs * 0.34);
    vals.forEach((val, j) => {
      if (val < 0) return;
      ctx.beginPath(); ctx.arc(cx(at[j][1]), cy(at[j][0]), cr, 0, 7);
      if (val === 1) { ctx.fillStyle = CYAN; ctx.shadowColor = CYAN; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0; }
      else { ctx.fillStyle = "#040605"; ctx.fill(); ctx.strokeStyle = CYAN; ctx.lineWidth = 1.75; ctx.stroke(); }
    });
  }

  function drawMapPanels(vm, st) {
    const led = $("map-led"), note = $("map-note"), pl = T.plain, N = pl.maps.length, v = view(vm, st), m = v.m;
    const tNow = st && st.tIdx >= 0 ? Number(vm.stack[st.tIdx]) : null;
    if (!st || st.phase === 0) { led.className = "led dark"; note.textContent = "No map yet: the setup moves the stones to their columns."; }
    else if (st.phase === 1) { led.className = "led dark"; note.textContent = `Copying map ${m.mi + 1} into A: ${v.copied} of ${plural(m.h * m.w, "cell")}.`; }
    else if (st.phase === 3) {
      const good = vm.out.replace(/\n$/, "") === String(pl.total);
      led.className = vm.out && !good ? "led bad" : "led lens";
      note.textContent = vm.out ? (good ? `The program printed ${pl.total}, as solution_bare.py counts.` : `The program printed ${vm.out.trim()}; solution_bare.py counts ${pl.total}.`) : "T comes up to print.";
    } else if (tNow === null) { led.className = "led dark"; note.textContent = "T is off the stack for a moment."; }
    else if (tNow === v.counted) { led.className = "led lens"; note.textContent = `T = ${tNow}, the count solution_bare.py gives at this point.`; }
    else { led.className = "led bad"; note.textContent = `T = ${tNow}, but solution_bare.py gives ${v.counted} at this point.`; }
    $("map-sub").textContent = `map ${m.mi + 1} of ${N} · ${m.h} x ${m.w} · ${plural(m.trees, "tree")}`;

    // The square in progress.
    const inCell = st && st.phase === 2 && v.k >= 0, inPass = inCell && v.d > 0;
    const r = inCell ? Math.floor(v.k / m.w) : 0, c = inCell ? v.k % m.w : 0;
    $("now-sub").textContent = inCell ? `map ${m.mi + 1}, ${plural(st.top, "side")} fit` : "";
    const corners = inPass ? [st.tl, st.tr, st.bl, st.br].map((x) => (x < 0 ? "·" : x)).join(" ") : "·";
    const cells = [
      ["cell a", inCell ? `(${r}, ${c})` : "·", inCell ? `A[${st.cell}]` : "", false],
      ["side d", inPass ? v.d : "·", inPass ? `${v.d} of ${st.top}` : inCell && !st.top ? "none fit" : "", inPass],
      ["corners", corners, inPass ? CORNERS.join(" ") : "", inPass],
      ["Q", inPass && st.q >= 0 ? st.q : "·", inPass && st.q >= 0 ? (st.q === 1 ? "four trees" : "ground") : "", inPass && st.q >= 0],
      ["T", tNow === null ? "·" : tNow, tNow === null ? "" : "so far", false],
    ];
    $("now").innerHTML = cells.map(([k, val, e, aim]) =>
      `<div class="${aim ? "aim" : ""}"><div class="k">${k}</div><div class="v">${esc(val)}</div><div class="e" title="${esc(e)}">${esc(e) || "&nbsp;"}</div></div>`).join("");

    // Squares counted so far, by side.
    $("sides-sub").textContent = `${plural(v.counted, "square")} of ${fmt(pl.total)} counted`;
    if (sidesShown !== T.key + v.counted) {
      const by = T.bySide(v.counted), rows = [];
      for (let d = 1; d <= pl.maxSide; d++) {
        rows.push(`<span>side ${d}</span><span class="w"></span><div class="bar"><i style="width:${(100 * by[d] / T.maxBySide).toFixed(1)}%"></i></div><span>${by[d]}</span>`);
      }
      $("sides").innerHTML = rows.join("");
      sidesShown = T.key + v.counted;
    }
  }

  // ---- part 2: G in progress, the walk from tree P, the squares counted at any rotation ----------

  // What the frame shows in part 2: the map, the ground cells and the map cells appended to G so far,
  // tree P, the row the walk is on, the pass in progress, and how many squares the program has counted.
  function view2(vm, st) {
    const pl = T.plain, N = pl.maps.length;
    const base = { ground: 0, cells: 0, latest: -1, tree: null, row: 0, pass: null, counted: 0 };
    if (!st || st.phase === 0) return Object.assign(base, { m: pl.maps[0] });
    const counted = st.pass < 0 ? 0 : pl.cum[st.pass] + st.sq;
    if (st.phase === 1) {
      const m = pl.maps[clamp(st.mi, 0, N - 1)];
      return Object.assign(base, { m, ground: st.ground, cells: st.cell + 1, latest: st.cell, counted });
    }
    if (st.phase === 3) { const m = pl.maps[N - 1]; return Object.assign(base, { m, ground: m.ww, cells: m.h * m.w, counted: pl.total }); }
    const m = pl.maps[st.mi], tree = st.tmi === st.mi && st.tree >= 0 ? pl.trees[st.tree] : null;
    return Object.assign(base, { m, ground: m.ww, cells: m.h * m.w, tree, counted,
      row: tree ? m.rowcol(st.cs).r : 0, pass: tree && st.qt === 1 ? pl.passes[st.pass] : null });
  }

  // The map with the rows of G's ground above it that the walk reads, the window of tree P, the pair
  // P, Q under test, and the squares counted so far.
  function drawMap2(vm, st) {
    const { ctx, w, h } = fit($("map"), CHART_H2);
    ctx.clearRect(0, 0, w, h);
    const v = view2(vm, st), m = v.m, up = m.up, padL = 28, padT = 20;
    const cs = Math.max(5, Math.min(60, Math.floor((w - padL - 8) / m.w), Math.floor((h - padT - 8) / (m.h + up))));
    const x0 = padL + Math.floor((w - padL - 8 - cs * m.w) / 2), y0 = padT + up * cs;   // y0: the top of map row 0
    Object.assign(mapGeo, { x0, y0, cs, m, up });
    const cx = (c) => x0 + (c + 0.5) * cs, cy = (r) => y0 + (r + 0.5) * cs;
    const every = cs < 14 ? 2 : 1;
    ctx.font = `10px ${MONO}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = FAINT;
    for (let c = 0; c < m.w; c += every) ctx.fillText(String(c), cx(c), 10);
    ctx.textAlign = "right";
    for (let r = -up; r < m.h; r++) if (r % every === 0) ctx.fillText(String(r), x0 - 6, cy(r) + 0.5);
    // G's ground rows above the map: row -j fills once the build has appended it.
    for (let r = -up; r < 0; r++) for (let c = 0; c < m.w; c++) {
      const x = x0 + c * cs, y = y0 + r * cs, here = v.ground >= (r + m.w + 1) * m.w;
      ctx.fillStyle = here ? "#0a0e0c" : "#070908"; ctx.fillRect(x + 1, y + 1, cs - 1, cs - 1);
      ctx.beginPath(); ctx.arc(cx(c), cy(r), 1.1, 0, 7); ctx.fillStyle = rgba(FAINT, here ? 0.5 : 0.18); ctx.fill();
    }
    if (up) { ctx.fillStyle = rgba(INK, 0.22); ctx.fillRect(x0, y0 - 0.5, m.w * cs, 1); }
    const rad = Math.max(2, cs * 0.26);
    for (let k = 0; k < m.h * m.w; k++) {
      const r = Math.floor(k / m.w), c = k % m.w, x = x0 + c * cs, y = y0 + r * cs, here = k < v.cells;
      ctx.fillStyle = here ? "#0c1210" : "#080b0a"; ctx.fillRect(x + 1, y + 1, cs - 1, cs - 1);
      ctx.beginPath();
      if (m.g[k]) { ctx.arc(cx(c), cy(r), rad, 0, 7); ctx.fillStyle = rgba(INK, here ? 0.75 : 0.16); }
      else { ctx.arc(cx(c), cy(r), 1.4, 0, 7); ctx.fillStyle = rgba(FAINT, here ? 0.9 : 0.3); }
      ctx.fill();
    }
    if (v.latest >= 0) {
      ctx.strokeStyle = STONE[5]; ctx.lineWidth = 1.5;
      ctx.strokeRect(x0 + (v.latest % m.w) * cs + 1.5, y0 + Math.floor(v.latest / m.w) * cs + 1.5, cs - 2, cs - 2);
    }
    const P = v.tree;
    // The window of tree P: the rows from P's row up m rows, west of P's column; the row the walk is on.
    if (P && P.c > 0) {
      ctx.fillStyle = rgba(CYAN, 0.07); ctx.fillRect(x0, y0 + (P.r - P.m) * cs, P.c * cs, (P.m + 1) * cs);
      ctx.fillStyle = rgba(CYAN, 0.15); ctx.fillRect(x0, y0 + v.row * cs, P.c * cs, cs);
    }
    if (P && v.row < P.r) {
      ctx.strokeStyle = rgba(CYAN, 0.6); ctx.lineWidth = 1; ctx.setLineDash([2, 2]);
      ctx.strokeRect(x0 + P.c * cs + 1.5, y0 + v.row * cs + 1.5, cs - 3, cs - 3);
      ctx.setLineDash([]);
    }
    // The squares counted so far in this map: the latest one bright, tree P's own squares half bright.
    const sq = T.plain.squares, last = v.counted - 1, faint = v.counted - m.first > 40 ? 0.12 : 0.28;
    const poly = (pts) => { ctx.beginPath(); pts.forEach(([r, c], j) => (j ? ctx.lineTo(cx(c), cy(r)) : ctx.moveTo(cx(c), cy(r)))); ctx.closePath(); };
    ctx.lineJoin = "round";
    for (let i = m.first; i < v.counted && i < sq.length && sq[i].mi === m.mi; i++) {
      const own = P && sq[i].ti === P.ti;
      ctx.strokeStyle = rgba(INK, i === last ? 0.95 : own ? 0.55 : faint); ctx.lineWidth = i === last ? 2 : 1.2;
      poly(sq[i].pts); ctx.stroke();
    }
    if (!P) return;
    ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5; ctx.shadowColor = CYAN; ctx.shadowBlur = 8;
    ctx.strokeRect(x0 + P.c * cs + 1.5, y0 + P.r * cs + 1.5, cs - 2, cs - 2);
    ctx.shadowBlur = 0;
    const q = v.pass;
    if (!q) return;
    // The pass: tree Q, the square P, Q, the corner beside Q, the corner beside P, and the corners read.
    const [, qq, cq, cp] = q.pts;
    ctx.strokeStyle = CYAN; ctx.lineWidth = 1.25;
    ctx.strokeRect(x0 + qq[1] * cs + 3.5, y0 + qq[0] * cs + 3.5, cs - 6, cs - 6);
    ctx.setLineDash([4, 3]); poly(q.pts); ctx.stroke(); ctx.setLineDash([]);
    const cr = Math.max(3, cs * 0.34);
    [[st.cx, cp], [st.cy, cq]].forEach(([val, [r, c]]) => {
      if (val < 0) return;
      ctx.beginPath(); ctx.arc(cx(c), cy(r), cr, 0, 7);
      if (val === 1) { ctx.fillStyle = CYAN; ctx.shadowColor = CYAN; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0; }
      else { ctx.fillStyle = "#040605"; ctx.fill(); ctx.strokeStyle = CYAN; ctx.lineWidth = 1.75; ctx.stroke(); }
    });
  }

  function drawMapPanels2(vm, st) {
    const led = $("map-led"), note = $("map-note"), pl = T.plain, N = pl.maps.length, v = view2(vm, st), m = v.m;
    const tNow = st && st.tIdx >= 0 ? Number(vm.stack[st.tIdx]) : null;
    if (!st || st.phase === 0) { led.className = "led dark"; note.textContent = "No map yet: the setup moves the stones to their columns."; }
    else if (st.phase === 1) {
      led.className = "led dark";
      note.textContent = v.cells > 0 ? `Building G for map ${m.mi + 1}: ${v.cells} of ${plural(m.h * m.w, "cell")}.`
        : `Building G for map ${m.mi + 1}: ${v.ground} of ${plural(m.ww, "ground cell")} above the map.`;
    } else if (st.phase === 3) {
      const good = vm.out.replace(/\n$/, "") === String(pl.total);
      led.className = vm.out && !good ? "led bad" : "led lens";
      note.textContent = vm.out ? (good ? `The program printed ${pl.total}, as solution2_bare.py counts.` : `The program printed ${vm.out.trim()}; solution2_bare.py counts ${pl.total}.`) : "T comes up to print.";
    } else if (tNow === null) { led.className = "led dark"; note.textContent = "T is off the stack for a moment."; }
    else if (tNow === v.counted) { led.className = "led lens"; note.textContent = `T = ${tNow}, the count solution2_bare.py gives at this point.`; }
    else { led.className = "led bad"; note.textContent = `T = ${tNow}, but solution2_bare.py gives ${v.counted} at this point.`; }
    $("map-sub").textContent = `map ${m.mi + 1} of ${N} · ${m.h} x ${m.w} · ${plural(m.trees, "tree")}` + (m.up ? ` · ${plural(m.up, "row")} of G above` : "");

    // The pair in progress.
    const P = st && st.phase === 2 ? v.tree : null, q = P ? v.pass : null;
    const Q = q ? m.rowcol(q.Q) : null;
    $("now-sub").textContent = P ? `map ${m.mi + 1}, tree ${P.ti - m.firstTree + 1} of ${m.walk}, window ${plural(P.m, "row")} up` : "";
    const stepping = !!P && st.qt === 0;
    const cells = [
      ["tree P", P ? `(${P.r}, ${P.c})` : "·", P ? `G[${P.slot}]` : "", false],
      ["row", P ? v.row : "·", P ? (v.row === P.r ? "P's row" : `${P.r - v.row} of ${P.m} up`) : "", stepping],
      ["tree Q", Q ? `(${Q.r}, ${Q.c})` : "·", Q ? `${P.c - Q.c} west, ${P.r - Q.r} north` : stepping ? "a row up" : "", !!q],
      ["corners", q ? [st.cx, st.cy].map((x) => (x < 0 ? "·" : x)).join(" ") : "·", q ? "by P, Q" : "", !!q],
      ["T", tNow === null ? "·" : tNow, tNow === null ? "" : "so far", false],
    ];
    $("now").innerHTML = cells.map(([k, val, e, aim]) =>
      `<div class="${aim ? "aim" : ""}"><div class="k">${k}</div><div class="v">${esc(val)}</div><div class="e" title="${esc(e)}">${esc(e) || "&nbsp;"}</div></div>`).join("");

    // Squares counted so far, by box: a square that fits an s x s box, grid-aligned or at a tilt.
    const by = T.byBox(v.counted), aligned = by.aligned.reduce((s, x) => s + x, 0);
    $("sides-sub").textContent = `${plural(v.counted, "square")} of ${fmt(pl.total)} counted, ${fmt(aligned)} grid-aligned`;
    if (sidesShown !== T.key + v.counted) {
      const rows = [];
      for (let s = 1; s <= pl.maxBox; s++) {
        const a = by.aligned[s], t = by.tilted[s], pct = (x) => (100 * x / T.maxByBox).toFixed(1);
        rows.push(`<span>box ${s}</span><span class="w"></span><div class="bar"><i style="width:${pct(a)}%"></i><i class="t" style="width:${pct(t)}%"></i></div><span>${a} + ${t}</span>`);
      }
      $("sides").innerHTML = rows.join("");
      sidesShown = T.key + v.counted;
    }
  }

  // ---- panels: each keeps one height from frame to frame -----------------------------------------

  const NAME = /^(junk|exit|T|M|m|n|A|p|h|w|hw|C0|R|C|a|k|d|TL|TR|BL|BR|Q|bl|go|more|ww|F|z|HW|K|NW|lastRow|lastAll|x|tree|e|c|r|f|g|m2|test|lim|end|P|G|Pn|fP|flag|B|cs|fQ|cX|hit|cY|sq|Qn|cont|M5W)$/;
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
    const pl = T.plain, v = T.lens ? (T.part === 1 ? view : view2)(vm, st) : null;
    T.mapEls.forEach((el, k) => {
      const m = pl.maps[k];
      let cls = "lv", res = "";
      if (st && st.phase >= 1 && T.part === 2) {
        const building = st.phase === 1 && k === st.mi, walking = st.phase === 2 && k === st.mi;
        const done = st.phase === 3 || k < st.mi;
        if (building || walking) cls += " cur";
        if (done) cls += " done";
        res = done ? plural(m.squares, "square") : walking ? `${Math.max(0, v.counted - m.first)} of ${m.squares}` : building ? "building G" : "";
      } else if (st && st.phase >= 1) {
        const copying = st.phase === 1 && k === st.cm, counting = st.phase === 2 && k === st.mi;
        const done = st.phase === 3 || (st.phase === 2 && k < st.mi);
        if (copying || counting) cls += " cur";
        if (done) cls += " done";
        if (done) res = plural(m.squares, "square");
        else if (counting) res = `${Math.max(0, v.counted - m.first)} of ${m.squares}`;
        else if (st.phase === 1) res = k < st.cm ? "copied" : copying ? "copying" : "";
      }
      if (T.mapState[k] !== cls + res) { el.className = cls; el.lastChild.textContent = res; T.mapState[k] = cls + res; }
    });
    $("io-sub").textContent = `${vm.inPos} of ${T.input.length} numbers read`;

    const out = vm.out.replace(/\n$/, ""), finished = vm.out.endsWith("\n"), want = pl.total;
    const good = finished && out === String(want), who = T.part === 1 ? "solution_bare.py" : "solution2_bare.py";
    $("sheet").innerHTML = '<div class="hd">Output</div>' +
      (vm.out ? `<div class="out">${esc(out)}${good ? '<span class="rstamp">Checked</span>' : ""}</div>` : '<div class="blank">nothing printed yet</div>') +
      (finished ? `<div class="blank">${good ? `same count as ${who}` : `${who} counts ${want}`}</div>` : "");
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
    for (const b of $("jumps").children) b.setAttribute("aria-current", String(SECTIONS[T.part][+b.dataset.section] === sectionOf(seg.kind)));
  }

  function render() {
    if (!T || state.view === "problem") return;
    const vm = T.tape.seek(state.f), seg = segAt(state.f);
    const st = T.lens ? T.lens.state(vm) : null;
    drawDeck(vm, seg); drawTape(); drawFilm();
    drawCommand(vm, seg); drawField(vm); drawIO(vm, st);
    if (T.lens && T.part === 1) { drawMap(vm, st); drawMapPanels(vm, st); }
    if (T.lens && T.part === 2) { drawMap2(vm, st); drawMapPanels2(vm, st); }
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
    const seg = T.segs.find((s) => sectionOf(s.kind) === SECTIONS[T.part][section]);
    if (seg) go(seg.f);
  }
  // The start of the segment before or after the playhead: setup, a map's copy or count, a cell (part 1);
  // setup, a map's G or walk, a tree (part 2); print.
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
  // The cell of the map under the pointer, or null. In part 2 a row above the map is one of G's
  // ground rows, with a negative row number.
  function cellAt(e) {
    const G = mapGeo, m = G.m, r = e.currentTarget.getBoundingClientRect();
    if (!m) return null;
    const c = Math.floor((e.clientX - r.left - G.x0) / G.cs), row = Math.floor((e.clientY - r.top - G.y0) / G.cs);
    const top = T.part === 2 ? -G.up : 0;
    return c < 0 || c >= m.w || row < top || row >= m.h ? null : { m, r: row, c, a: m.base + row * m.w + c };
  }
  function mapTip(e) {
    if (T.part === 2) { mapTip2(e); return; }
    const cell = cellAt(e);
    if (!cell) { hideTip(); return; }
    const { m, r, c, a } = cell, k = r * m.w + c, top = Math.min(m.h - 1 - r, m.w - 1 - c);
    const mine = T.plain.squares.filter((s) => s.a === a).map((s) => s.d);
    let text = `row ${r}, column ${c}: ${m.g[k] ? "a tree" : "ground"}\nA[${a}] = ${m.g[k]}; ${plural(top, "side")} fit`;
    text += mine.length ? `\n${plural(mine.length, "square")} with this top-left corner: side ${mine.join(", ")}` : "\nno square has this top-left corner";
    if (T.cellSeg.has(a)) text += "\nclick to jump to this cell";
    showTip(text, e);
  }
  function mapTip2(e) {
    const cell = cellAt(e);
    if (!cell) { hideTip(); return; }
    const { m, r, c } = cell, slot = m.slot(r, c);
    if (r < 0) { showTip(`row ${r}, column ${c}: G's ground above the map\nG[${slot + 2}] = 0, the cell value at slot ${slot}`, e); return; }
    const k = r * m.w + c;
    let text = `row ${r}, column ${c}: ${m.g[k] ? "a tree" : "ground"}\nslot ${slot}; G[${slot + 2}] = ${m.g[k]}`;
    const seg = T.treeSeg.get(m.mi + ":" + slot);
    if (seg) {
      const P = T.plain.trees[seg.i];
      text += `\nas tree P: window ${plural(P.m, "row")} up, ${plural(P.passes, "pass")}, ${plural(P.steps, "step")} up`;
      text += `\n${plural(P.squares, "square")} with this tree as the last corner\nclick to jump to this tree's walk`;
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

    $("map").addEventListener("pointermove", (e) => { if (T.lens) mapTip(e); });
    $("map").addEventListener("pointerleave", hideTip);
    $("map").addEventListener("click", (e) => {
      const cell = T.lens && cellAt(e);
      const seg = cell && (T.part === 1 ? T.cellSeg.get(cell.a) : T.treeSeg.get(cell.m.mi + ":" + cell.m.slot(cell.r, cell.c)));
      if (seg) go(seg.f);
    });

    $("transport").addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b) ACTIONS[b.dataset.act](); });
    $("speeds").addEventListener("click", (e) => { const b = e.target.closest("[data-speed]"); if (b) setSpeed(+b.dataset.speed); });
    $("jumps").addEventListener("click", (e) => { const b = e.target.closest("[data-section]"); if (b) jumpTo(+b.dataset.section); });
    $("maps").addEventListener("click", (e) => {
      const el = e.target.closest("[data-i]"), seg = el && T.mapSeg[+el.dataset.i];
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
      else if (k >= "1" && k <= String(SECTIONS[T.part].length)) jumpTo(+k - 1);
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
