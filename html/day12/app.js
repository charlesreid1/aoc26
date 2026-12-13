// The Stones console: every panel around a tape (tape.js) of a Day 12 run.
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
  const SPEEDS = [2, 20, 200, 2000, 20000, 200000, 2000000];
  const SPEED_LABEL = ["2", "20", "200", "2k", "20k", "200k", "2M"];
  const STRIDE = 9;             // lower strip: pixels per frame
  const WORK_ROWS = 11;         // stack panel: row slots for the values the program works on
  const ROOM_ROWS = 9;          // stack panel: row slots for the room loop's counters and walk results
  const SIDE = S.DAY12_SIDES, PAIRS = S.DAY12_PAIRS;
  const SIDE_WORD = ["left", "right", "top", "bottom"];
  const DI = [0, 0, -1, 1], DJ = [-1, 1, 0, 0];   // the neighbor through side L, R, U, D

  const INPUTS = { small: { title: "Small input", file: "Day-12/small-input" }, larger: { title: "Larger input", file: "Day-12/larger-input" } };
  const VIEWS = ["problem", "small", "larger"];   // one per tab; the later tabs play the tape on that input

  const state = { view: "small", tape: "solution", f: 0, pos: 0, dir: 0, speed: 2000 };
  const loaded = {};
  let T = null;                 // the loaded tape and what was built for it
  const memo = {};              // per input: the frame its tab last showed
  let raf = 0, lastTick = 0, hashTimer = 0, viewTicket = 0, pairsShown = "";

  function hex(c) { return [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); }
  function mix(a, b, t) {
    const A = hex(a), B = hex(b);
    return "rgb(" + A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(",") + ")";
  }
  function rgba(c, alpha) { return `rgba(${hex(c).join(",")},${alpha})`; }
  // How many numbers of a sorted list are at most f.
  function countUpTo(list, f) {
    let lo = 0, hi = list.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] <= f) lo = mid + 1; else hi = mid; }
    return lo;
  }

  // ---- loading a tape ----------------------------------------------------------------------

  // The tape of program id on input inputId, run once and kept.
  function load(inputId, id) {
    const key = inputId + ":" + id;
    if (!loaded[key]) {
      const meta = S.DATA.tapes.find((t) => t.id === id);
      const program = S.compile(meta.lines.join("\n"));
      let lens = null;
      try { lens = S.day12Lens(program); } catch (e) { console.warn(e.message); }
      const sch = S.day12Parse(S.DATA.inputs[inputId]), input = S.day12Shape(sch);
      const tape = new S.Tape(program, input, lens);
      const lineStart = new Uint8Array(tape.length + 2);   // 1 where the command that makes frame g starts a source line
      tape.marks.line.forEach((f) => { if (f < tape.length) lineStart[f + 1] = 1; });
      const t = { key, inputId, id, meta, program, lens, sch, input, tape, lineStart, strip: null, rooms: sch.names.length };
      t.segs = lens ? lens.segments(tape) : [{ f: 0, kind: "read", level: -1, room: -1, w: -1 }];
      if (lens) {
        const area = lens.padSize * lens.padSize, rec = lens.rec;
        t.info = S.day12Check(sch);
        t.ref = S.day12Tables(sch, lens.levels);
        t.want = t.ref[lens.levels][16 * t.info.start + 1] - 1n;
        t.cells = 2 * area * t.rooms;
        // grids[room][0 diagram, 1 mundane]: the cell types of the padded grid, as the program reads them.
        t.grids = sch.names.map((_, r) => [0, 1].map((g) => input.slice(3 + (2 * r + g) * area, 3 + (2 * r + g + 1) * area).map(Number)));
        t.joins = t.info.pattern.map((p) => PAIRS.filter(([a, b]) => p[a][b]).length);
        // Sections of the tape: the input, each level, the print.
        t.sections = t.segs.filter((g) => g.kind === "read" || g.kind === "level" || g.kind === "print");
        t.maxFrames = 1;
        rec.walks.forEach((w) => { let n = 0; w.events.forEach((ev) => { n += ev.k ? -1 : 1; if (n > t.maxFrames) t.maxFrames = n; }); });
        // The frames at which each level's walk results land, in order.
        t.resultFrames = rec.results.map((byRoom) => byRoom.flat().map((r) => r.f).sort((a, b) => a - b));
        t.finalWalk = rec.walks.findLastIndex((w) => w.level === lens.levels - 1 && w.room === t.info.start && w.s === 0 && w.t === 1);
        // Room tree: uses[r][x] counts the tiles of room x in the diagram of room r; reach[d] holds the rooms d levels below room T.
        t.uses = t.info.diags.map((dg) => { const n = new Array(t.rooms).fill(0); dg.forEach((x) => { n[x]++; }); return n; });
        t.reach = [new Set([t.info.start])];
        for (let d = 1; d < lens.levels; d++) {
          const next = new Set();
          t.reach[d - 1].forEach((p) => t.uses[p].forEach((n, x) => { if (n) next.add(x); }));
          t.reach.push(next);
        }
      }
      loaded[key] = t;
    }
    T = loaded[key];
    state.tape = id;
    buildListing();
    const levels = T.lens ? T.lens.levels : 0;
    $("levels").innerHTML = Array.from({ length: levels }, (_, k) =>
      `<div class="lv" data-level="${k}"><span class="no">${k}</span><span class="t">${levelText(k)}</span><span class="res"></span></div>`).join("");
    T.rowEls = [...$("levels").children];
    T.rowState = [];
    $("jumps").innerHTML = T.lens ? T.sections.map((g, k) => `<button data-section="${k}">${g.kind === "level" ? g.level : g.kind}</button>`).join("") : "";
    $("bay-sub").textContent = `${INPUTS[inputId].title}, ${plural(T.rooms, "room")} · ${T.meta.sub}`;
    $("deck-sub").textContent = `${fmt(T.tape.length)} frames, one per command`;
    $("list-sub").textContent = `${T.meta.file} · ${fmt(T.program.ops.length)} commands`;
    $("vfd-total").textContent = "/ " + fmt(T.tape.length);
    $("vfd-frame").style.width = fmt(T.tape.length).length + "ch";   // room for the largest frame number
    $("tape").setAttribute("aria-valuemax", T.tape.length);
    document.querySelectorAll(".cass").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tape === id)));
    pairsShown = "";
  }

  // What a level measures: level 0 each room in mundane mode, level k each room after k - 1 expansions.
  function levelText(k) {
    return k === 0 ? "mundane grid" : k === 1 ? "diagram, no expansion" : `diagram, ${k - 1} ${k === 2 ? "expansion" : "expansions"}`;
  }

  // ---- segments: the input, then per level its counters, each room's links, walks and table entries, the print

  function segAt(f) {
    const s = T.segs;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid].f <= f) lo = mid; else hi = mid - 1; }
    return s[lo];
  }
  function sectionAt(seg) { return seg.kind === "read" ? 0 : seg.kind === "print" ? T.sections.length - 1 : seg.level + 1; }
  function segName(seg) {
    if (seg.kind === "read") return "Read input";
    if (seg.kind === "print") return "Print";
    const level = `Level ${seg.level}`;
    if (seg.kind === "level") return level;
    const room = `${level} · room ${T.sch.names[seg.room]}`;
    if (seg.kind === "walk") { const w = T.lens.rec.walks[seg.w]; return `${room} · walk ${SIDE[w.s]} to ${SIDE[w.t]}`; }
    return seg.kind === "store" ? `${room} · table entries` : `${room} · links of level ${seg.level - 1}`;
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
      ctx.font = `600 9px ${UI}`; ctx.textBaseline = "middle";
      T.sections.forEach((seg, k) => {
        const x0 = (Math.max(0, seg.f - 1) / n) * w, x1 = ((k + 1 < T.sections.length ? T.sections[k + 1].f - 1 : n) / n) * w;
        ctx.fillStyle = rgba(CYAN, k % 2 ? 0.2 : 0.11);
        ctx.fillRect(x0, BAND.section[0], Math.max(1, x1 - x0 - 1), BAND.section[1]);
        const long = seg.kind === "level" ? "LEVEL " + seg.level : segName(seg).toUpperCase();
        const name = x1 - x0 > ctx.measureText(long).width + 12 ? long : seg.kind === "level" ? String(seg.level) : "";
        if (name && x1 - x0 > ctx.measureText(name).width + 7) { ctx.fillStyle = CYAN; ctx.fillText(name, x0 + (name === long ? 6 : 3), BAND.section[0] + 8); }
      });
      // A line where the pass over a room starts, after the level's first room.
      let room = -1;
      ctx.fillStyle = rgba(CYAN, 0.5);
      T.segs.forEach((seg) => {
        if (seg.room === room || seg.room < 0) { room = seg.room; return; }
        room = seg.room;
        if (room > 0) ctx.fillRect(Math.round(((seg.f - 1) / n) * w), BAND.section[0] + 10, 1, 5);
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

  // ---- the room grid and the walk over it --------------------------------------------------------

  // The grid the panel shows: while the program reads, the grid the latest read filled; in a
  // level, the grid the level walks for the room in progress; at the end, the diagram of room T.
  function roomView(vm, seg) {
    const lens = T.lens, area = lens.padSize * lens.padSize;
    if (seg.kind === "read") {
      const n = clamp(vm.inPos - 3, 0, T.cells), at = Math.max(0, n - 1);
      return { phase: "read", level: -1, room: Math.floor(at / (2 * area)), grid: Math.floor((at % (2 * area)) / area), read: n ? (at % area) + 1 : 0, w: -1 };
    }
    if (seg.kind === "print") return { phase: "print", level: lens.levels - 1, room: T.info.start, grid: 0, read: area, w: T.finalWalk };
    return { phase: "level", level: seg.level, room: Math.max(0, seg.room), grid: seg.level ? 0 : 1, read: area, w: seg.kind === "walk" ? seg.w : -1 };
  }

  // Walk w at frame f: the frames a pass has taken so far, the frames that wait, the frame in
  // hand, and the cells from the border cell beyond the first doorway to the frame the route ends on.
  function walkView(w, f) {
    const lens = T.lens, walk = lens.rec.walks[w], P = lens.padSize;
    let n = 0;
    while (n < walk.visits.length && walk.visits[n].f <= f) n++;
    const { waiting, hand } = lens.frames(w, f);
    const over = walk.f1 >= 0 && f >= walk.f1, draining = !over && walk.fDrain >= 0 && f >= walk.fDrain;
    const took = [], entry = new Map();
    for (let k = 0; k < n; k++) {
      const c = lens.node(walk.visits[k].n);
      if (c) { took.push(c); entry.set(c.i * P + c.j, c.side); }
    }
    const last = n ? lens.node(walk.visits[n - 1].n) : null, route = [];
    for (let c = last, guard = 0; c && guard < 4 * P * P; guard++) {
      route.push([c.i, c.j]);
      const i = c.i + DI[c.side], j = c.j + DJ[c.side];
      if (!entry.has(i * P + j)) { route.push([i, j]); break; }
      c = { i, j, side: entry.get(i * P + j) };
    }
    const reached = last && T.grids[walk.room][walk.level ? 0 : 1][last.i * P + last.j] === 100 + walk.t;
    return { walk, n, took, waiting: waiting.filter((ev) => lens.node(ev.n)), hand, last, route: route.reverse(), reached, over, draining };
  }

  const roomGeo = { ox: 0, oy: 0, cell: 1, view: null, wv: null };

  function drawRoom(vm, view, wv) {
    const el = $("room"), P = T.lens.padSize, cell = Math.max(8, Math.floor((el.clientWidth - 2) / P));
    const { ctx, w, h } = fit(el, cell * P + 2);
    ctx.clearRect(0, 0, w, h);
    const ox = Math.floor((w - cell * P) / 2), oy = 1, types = T.grids[view.room][view.grid], names = T.sch.names;
    Object.assign(roomGeo, { ox, oy, cell, view, wv });
    const X = (j) => ox + j * cell, Y = (i) => oy + i * cell;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let i = 0; i < P; i++) for (let j = 0; j < P; j++) {
      const type = types[i * P + j], x = X(j), y = Y(i);
      if (type >= 100) {   // the ring of border cells
        ctx.fillStyle = "#070a09"; ctx.fillRect(x, y, cell, cell);
        if (type < 104) {
          const s = type - 100, aim = wv && wv.walk.t === s, from = wv && wv.walk.s === s;
          ctx.fillStyle = aim || from ? INK : FAINT; ctx.font = `${Math.min(11, cell - 2)}px ${MONO}`;
          ctx.fillText(SIDE[s], x + cell / 2, y + cell / 2 + 0.5);
        }
        continue;
      }
      if (i * P + j >= view.read) { ctx.fillStyle = "#080c0a"; ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1); continue; }
      if (view.grid === 1) {
        ctx.fillStyle = type ? rgba(INK, 0.2) : "#0c1210"; ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      } else {
        const joins = T.joins[type];
        ctx.fillStyle = joins ? rgba(INK, joins > 1 ? 0.26 : 0.16) : "#0c1210"; ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
        if (cell >= 12) {
          ctx.fillStyle = joins ? INK : rgba(FAINT, 0.55); ctx.font = `${Math.min(11, cell - 3)}px ${MONO}`;
          ctx.fillText(names[type], x + cell / 2, y + cell / 2 + 0.5);
        }
      }
    }
    // The cell the latest read filled.
    if (view.phase === "read" && view.read > 0 && vm.inPos < T.input.length) {
      const at = view.read - 1;
      ctx.strokeStyle = STONE[5]; ctx.lineWidth = 1.5; ctx.shadowColor = STONE[5]; ctx.shadowBlur = 8;
      ctx.strokeRect(X(at % P) + 1, Y(Math.floor(at / P)) + 1, cell - 2, cell - 2);
      ctx.shadowBlur = 0;
    }
    if (!wv) return;
    // Cells of the frames a pass took, then of the frames that wait.
    for (const c of wv.took) { ctx.fillStyle = rgba(CYAN, 0.36); ctx.fillRect(X(c.j) + 0.5, Y(c.i) + 0.5, cell - 1, cell - 1); }
    ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5;
    for (const ev of wv.waiting) {
      const c = T.lens.node(ev.n);
      ctx.strokeRect(X(c.j) + 2.25, Y(c.i) + 2.25, cell - 4.5, cell - 4.5);
    }
    // The route from the first doorway to the frame in hand, or to the cell the walk ended on.
    if (wv.route.length > 1) {
      ctx.strokeStyle = INK; ctx.lineWidth = wv.reached ? 2.5 : 1.75; ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.beginPath();
      wv.route.forEach(([i, j], q) => { const x = X(j) + cell / 2, y = Y(i) + cell / 2; if (q) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
    }
    if (wv.hand && T.lens.node(wv.hand.n)) {
      const c = T.lens.node(wv.hand.n);
      ctx.save(); ctx.shadowColor = CYAN; ctx.shadowBlur = 12; ctx.fillStyle = CYAN;
      ctx.fillRect(X(c.j) + 2, Y(c.i) + 2, cell - 4, cell - 4);
      ctx.restore();
    }
    // The border cell where the walk ends.
    const t = wv.walk.t, mid = P >> 1, gi = t === 2 ? 0 : t === 3 ? P - 1 : mid, gj = t === 0 ? 0 : t === 1 ? P - 1 : mid;
    const cx = X(gj) + cell / 2, cy = Y(gi) + cell / 2, r = cell * 0.62;
    ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath();
    ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5;
    if (wv.reached) { ctx.save(); ctx.shadowColor = CYAN; ctx.shadowBlur = 10; ctx.stroke(); ctx.restore(); } else ctx.stroke();
  }

  // ---- the room tree: room T at the top level down to level 0, one room per level -------------------

  let treeFocus = null;   // the Room grid tile under the pointer: { level, room, k }, k a diagram cell
  const treeGeo = { rows: [], x0: 0, px: 1, rowH: 1, side: 0 };
  const joinText = (x) => {
    const joined = PAIRS.filter(([a, b]) => T.info.pattern[x][a][b]).map(([a, b]) => SIDE[a] + SIDE[b]);
    return joined.length ? "joins " + joined.join(" ") : "joins no doorways";
  };

  // The diagram cell of room r nearest the middle whose room passes test, or -1.
  function nearMiddle(r, test) {
    const n = T.sch.n, c = n >> 1;
    let best = -1, bd = Infinity;
    T.info.diags[r].forEach((x, k) => {
      if (!test(x, k)) return;
      const d = (Math.floor(k / n) - c) ** 2 + ((k % n) - c) ** 2;
      if (d < bd) { bd = d; best = k; }
    });
    return best;
  }
  // The tile of room r that unfurls into the next row: the tile nearest the middle among rooms that pass
  // test, preferring a room other than r that joins doorways, then any room that joins doorways.
  function middlePick(r, test) {
    for (const ok of [(x) => x !== r && T.joins[x] > 0, (x) => T.joins[x] > 0, () => true]) {
      const k = nearMiddle(r, (x) => test(x) && ok(x));
      if (k >= 0) return k;
    }
    return -1;
  }

  // One row per level, the top level first: { level, room, pick, state, here }. pick is the diagram cell
  // that unfurls into the next row (-1 at level 0), state is "done", "now" or "waits", and here marks the
  // room the Room grid shows. The rows above that room lead down from room T; the rows below follow the
  // tile under the pointer in the Room grid, else the walk's frame in hand, else the route cell nearest
  // the middle, then middle tiles.
  function treeRows(view, wv) {
    const top = T.lens.levels - 1, n = T.sch.n, start = T.info.start;
    const live = view.phase === "level", level = live ? view.level : top, room = live ? view.room : start;
    const stateOf = (lv) => (view.phase === "read" ? "waits" : view.phase === "print" || lv < level ? "done" : lv === level ? "now" : "waits");
    // can[d]: the rooms d levels below room T that lead down to the room in progress.
    const D = top - level, can = [];
    can[D] = new Set(T.reach[D].has(room) ? [room] : []);
    for (let d = D - 1; d >= 0; d--) can[d] = new Set([...T.reach[d]].filter((p) => [...can[d + 1]].some((x) => T.uses[p][x])));
    const rows = [];
    let r = can[0].has(start) ? start : -1;
    for (let d = 0; d < D; d++) {
      const pick = r < 0 ? -1 : middlePick(r, (x) => can[d + 1].has(x));
      rows.push({ level: top - d, room: r, pick, state: stateOf(top - d), here: false });
      if (r >= 0) r = T.info.diags[r][pick];
    }
    let pick = -1;
    if (level > 0) {
      const inside = (c) => c && c.i >= 1 && c.j >= 1 && c.i <= n && c.j <= n, cellOf = (c) => (c.i - 1) * n + c.j - 1;
      const hand = wv && wv.hand ? T.lens.node(wv.hand.n) : null;
      if (treeFocus && treeFocus.level === level && treeFocus.room === room) pick = treeFocus.k;
      else if (inside(hand)) pick = cellOf(hand);
      else {
        const on = new Set(wv ? wv.route.filter(([i, j]) => inside({ i, j })).map(([i, j]) => cellOf({ i, j })) : []);
        pick = on.size ? nearMiddle(room, (x, k) => on.has(k)) : middlePick(room, () => true);
      }
    }
    rows.push({ level, room, pick, state: stateOf(level), here: view.phase !== "read" });
    for (let lv = level - 1, x = pick >= 0 ? T.info.diags[room][pick] : -1; lv >= 0; lv--) {
      const p = lv > 0 ? middlePick(x, () => true) : -1;
      rows.push({ level: lv, room: x, pick: p, state: stateOf(lv), here: false });
      if (p >= 0) x = T.info.diags[x][p];
    }
    return rows;
  }

  function drawTree(view, wv) {
    const el = $("tree"), n = T.sch.n, names = T.sch.names, rows = treeRows(view, wv), top = T.lens.levels - 1;
    const px = 3, side = n * px, gap = 18, rowH = side + gap, x0 = 38, tx = x0 + side + 16;
    const { ctx, w, h } = fit(el, rows.length * rowH - gap + 4);
    ctx.clearRect(0, 0, w, h);
    Object.assign(treeGeo, { rows, x0, px, rowH, side });
    const Y = (k) => 2 + k * rowH;
    ctx.textBaseline = "middle";
    rows.forEach((row, k) => {
      const y = Y(k), r = row.room, done = row.state === "done", now = row.state === "now";
      // Level number: filled once the level's tables are done, outlined while the level is in progress.
      ctx.fillStyle = done ? CYAN : "#0b100e";
      ctx.fillRect(4, y + side / 2 - 9, 24, 18);
      if (!done) { ctx.strokeStyle = now ? CYAN : rgba(FAINT, 0.5); ctx.lineWidth = 1; ctx.strokeRect(4.5, y + side / 2 - 8.5, 23, 17); }
      ctx.fillStyle = done ? "#04100f" : now ? INK : FAINT; ctx.font = `11px ${MONO}`; ctx.textAlign = "center";
      ctx.fillText(String(row.level), 16, y + side / 2 + 0.5);
      // The room's grid: its diagram, or its mundane grid at level 0, with the tiles of the room one row down lit.
      ctx.fillStyle = "#070a09"; ctx.fillRect(x0 - 1, y - 1, side + 2, side + 2);
      ctx.textAlign = "left";
      if (r < 0) {
        ctx.fillStyle = FAINT; ctx.font = `12px ${MONO}`;
        ctx.fillText(k ? "" : `room ${names[view.room]} is not ${top - view.level} levels below room T`, tx, y + side / 2);
        return;
      }
      const child = row.pick >= 0 ? T.info.diags[r][row.pick] : -1;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        let fill;
        if (row.level === 0) fill = T.info.cells[r][i * n + j] ? rgba(INK, 0.34) : "#0c1210";
        else {
          const x = T.info.diags[r][i * n + j], joins = T.joins[x];
          fill = x === child ? rgba(CYAN, 0.42) : joins ? rgba(INK, joins > 1 ? 0.34 : 0.2) : "#0c1210";
        }
        ctx.fillStyle = fill; ctx.fillRect(x0 + j * px, y + i * px, px, px);
      }
      if (row.here) {
        ctx.save(); ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5; ctx.shadowColor = CYAN; ctx.shadowBlur = 8;
        ctx.strokeRect(x0 - 3.25, y - 3.25, side + 6.5, side + 6.5); ctx.restore();
      }
      // Name, the tile that unfurls, and how far the program has got with the room's table.
      const lines = [[`room ${names[r]}`, INK, `13px ${MONO}`], [joinText(r), DIM, `11.5px ${MONO}`]];
      if (row.pick >= 0) lines.push([`row ${Math.floor(row.pick / n) + 1}, column ${(row.pick % n) + 1} is room ${names[child]}`, DIM, `11.5px ${MONO}`]);
      else if (row.level === 0) lines.push(["mundane grid", DIM, `11.5px ${MONO}`]);
      lines.push([row.here ? "in the Room grid above" : done ? "table done" : now ? "level in progress" : "table waits", row.here ? CYAN : FAINT, `11px ${UI}`]);
      const lh = side / lines.length;
      lines.forEach(([text, color, font], q) => { ctx.fillStyle = color; ctx.font = font; ctx.fillText(text, tx, y + lh * (q + 0.5)); });
    });
    // Funnels: from the tile that unfurls to the whole grid one row down.
    rows.forEach((row, k) => {
      if (row.pick < 0 || row.room < 0 || k + 1 >= rows.length || rows[k + 1].room < 0) return;
      const i = Math.floor(row.pick / n), j = row.pick % n, a = x0 + j * px, b = Y(k) + (i + 1) * px, ny = Y(k + 1) - 1;
      ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(x0 - 1, ny); ctx.lineTo(x0 + side + 1, ny); ctx.lineTo(a + px, b); ctx.closePath();
      ctx.fillStyle = rgba(CYAN, 0.08); ctx.fill();
      ctx.strokeStyle = rgba(CYAN, 0.55); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(x0 - 1, ny); ctx.moveTo(a + px, b); ctx.lineTo(x0 + side + 1, ny); ctx.stroke();
      ctx.save(); ctx.fillStyle = CYAN; ctx.shadowColor = CYAN; ctx.shadowBlur = 6;
      ctx.fillRect(a, b - px, px, px); ctx.restore();
    });
    const D = top - (view.phase === "level" ? view.level : top);
    $("tree-sub").textContent = view.phase !== "level" ? `room T at level ${top} down to level 0`
      : D ? `room ${names[view.room]} at level ${view.level}, ${D} ${D === 1 ? "level" : "levels"} below room T`
      : view.room === T.info.start ? `room T at level ${top}` : `room ${names[view.room]} at level ${top}; the answer reads only room T at this level`;
  }

  // The tree row and grid cell under the pointer.
  function treeAt(e) {
    const G = treeGeo, n = T.sch.n, r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top - 2;
    const k = Math.floor(y / G.rowH);
    if (k < 0 || k >= G.rows.length || y - k * G.rowH > G.side) return null;
    const i = Math.floor((y - k * G.rowH) / G.px), j = Math.floor((x - G.x0) / G.px);
    return { row: G.rows[k], cell: i >= 0 && j >= 0 && i < n && j < n ? i * n + j : -1 };
  }
  function treeTip(e) {
    const at = treeAt(e), n = T.sch.n, names = T.sch.names;
    if (!at || at.row.room < 0) { hideTip(); return; }
    const { row, cell } = at, lines = [`level ${row.level} · room ${names[row.room]}: ${joinText(row.room)}`];
    if (cell >= 0) {
      const where = `row ${Math.floor(cell / n) + 1}, column ${(cell % n) + 1}`;
      if (row.level === 0) lines.push(`${where}: ${T.info.cells[row.room][cell] ? "open cell" : "wall"}`);
      else { const x = T.info.diags[row.room][cell]; lines.push(`${where}: room ${names[x]}, ${joinText(x)}`); }
    }
    lines.push("click to jump to the start of this room's table at this level");
    showTip(lines.join("\n"), e);
  }

  const sameTable = (a, b) => Array.isArray(a) && !!b && a.length === b.length && a.every((v, k) => v === b[k]);
  const steps = (entry) => (entry > 0n ? fmt(entry - 1n) : "no passage");

  // Every table and walk result on the stack against the rule in Day-12/Python/solution_stones.py.
  function checkStack(vm, z) {
    const a = vm.aux, ref = T.ref;
    let ok = true, tables = 0;
    for (let k = z.tables[0]; k < z.tables[1]; k++) { tables++; if (!sameTable(vm.stack[k], ref[k - z.tables[0]])) ok = false; }
    const cur = vm.sym.lastIndexOf("TAB");
    if (cur >= 0) { tables++; if (!sameTable(vm.stack[cur], ref[a.done])) ok = false; }
    if (a.level >= 0 && a.done <= a.level) {
      const next = ref[a.level + 1];
      if (vm.aip) for (let k = 0; k < vm.aipLen; k++) if (vm.aip[k] !== next[k]) ok = false;
      for (let k = z.room[0]; k < z.room[1]; k++) {
        const m = /^r(\d)(\d)$/.exec(vm.sym[k] || "");
        if (m && vm.stack[k] !== next[16 * a.room + 4 * m[1] + +m[2]]) ok = false;
      }
    }
    return { ok, tables };
  }

  function drawRoomPanels(vm, seg, view, wv) {
    const lens = T.lens, a = vm.aux, names = T.sch.names, N = T.rooms, area = lens.padSize * lens.padSize;
    $("room-sub").textContent = view.phase === "read"
      ? (view.read ? `room ${names[view.room]} · ${view.grid ? "mundane grid" : "diagram"} · ${fmt(view.read)} of ${fmt(area)} cells read` : "no cell read yet")
      : `level ${view.level} · room ${names[view.room]}, ${view.room + 1} of ${N} · ${view.grid ? "mundane grid" : "diagram"}`;

    const z = lens.zones(vm), chk = checkStack(vm, z), led = $("room-led"), note = $("room-note");
    if (!chk.tables) { led.className = "led dark"; note.textContent = "No table on the stack yet."; }
    else if (!chk.ok) { led.className = "led bad"; note.textContent = "A table or a walk result differs from solution_stones.py."; }
    else {
      led.className = "led lens";
      const level = a.level >= 0 && a.done <= a.level ? a.level : -1;
      note.textContent = `Matches solution_stones.py: ${plural(chk.tables, "table")}` +
        (level >= 0 ? `, ${countUpTo(T.resultFrames[level], vm.frame)} of ${6 * N} results.` : ".");
    }

    // The walk: its two sides, the frames a pass took, the frames that wait, where the walk stands.
    const walk = wv ? wv.walk : null, live = wv && view.phase === "level";
    const status = !live ? "·" : wv.over ? "done" : wv.draining ? "draining" : wv.n ? "walking" : "starting";
    const cells = [
      ["sides", walk ? `${SIDE[walk.s]} to ${SIDE[walk.t]}` : "·", walk ? `${SIDE_WORD[walk.s]} to ${SIDE_WORD[walk.t]}` : ""],
      ["taken", wv ? fmt(wv.n) : "·", wv ? "walk frames" : ""],
      ["waiting", wv ? fmt(wv.waiting.length) : "·", wv ? "walk frames" : ""],
      ["status", view.phase === "print" && wv ? "route" : status, !wv ? "" : view.phase === "print" ? "top level" : wv.over ? (walk.res > 0n ? "passage found" : "no passage")
        : wv.draining ? "drops frames" : wv.hand ? "frame in hand" : ""],
    ];
    $("walk").innerHTML = cells.map(([k, v, e]) =>
      `<div><div class="k">${k}</div><div class="v">${esc(v)}</div><div class="e" title="${esc(e)}">${esc(e) || "&nbsp;"}</div></div>`).join("");
    $("walk-sub").textContent = !wv ? "" : wv.over || view.phase === "print" ? (walk.res > 0n ? `result ${fmt(walk.res - 1n)} steps` : "result: no passage")
      : wv.hand ? `distance of the frame in hand: ${fmt(wv.hand.d)}` : "";

    // The room's six pairs of sides: the table of the level before, and the results of this level.
    const level = view.phase === "read" ? -1 : view.level, room = view.room, found = level >= 0 ? (lens.rec.results[level] || [])[room] || [] : [];
    $("pairs-sub").textContent = level < 0 ? "" : `room ${names[room]} · steps from side to side`;
    const before = level > 0 ? T.ref[level] : null, known = found.map((r) => r && r.f <= vm.frame);
    const shown = [T.key, level, room, walk && live ? walk.s * 4 + walk.t : -1, known.join("")].join(":");
    if (shown === pairsShown) return;
    pairsShown = shown;
    $("pairs").innerHTML = `<span class="p h">sides</span><span class="h">${level > 0 ? "level " + (level - 1) : level === 0 ? "no level before" : "level before"}</span>` +
      `<span class="h">${level >= 0 ? "level " + level : "level"}</span>` + PAIRS.map(([s, t], i) => {
        const cur = live && walk.s === s && walk.t === t ? " cur" : "";
        const b = before ? steps(before[16 * room + 4 * s + t]) : "·", now = known[i] ? steps(found[i].v) : "·";
        return `<span class="p${cur}">${SIDE[s]} to ${SIDE[t]}</span><span class="${(b === "no passage" ? "none" : "") + cur}">${b}</span>` +
          `<span class="${(now === "no passage" ? "none" : "") + cur}">${now}</span>`;
      }).join("");
  }

  // ---- panels: each keeps one height from frame to frame -----------------------------------------

  const NAME = /^(junk|ROOMS|pad|T16|cnt|c8|x16|INFO|TAB|old|k|RB|R16|fd|fn|strip|rb|cd|cn|flag|res|ans|[rpb][0-3][0-3]|[iw][LRUD])$/;
  // An array longer than 4 values shows its first 2 and its length.
  const showValue = (v) => (!Array.isArray(v) || v.length <= 4 ? S.show(v) : `[${v.slice(0, 2).map(S.show).join(", ")}, ... ${fmt(v.length)} values]`);

  function drawStack(vm) {
    const n = vm.stack.length, lens = T.lens, rows = [], blank = '<div class="row"></div>';
    const row = (k) => {
      const s = vm.sym[k], isName = !!s && NAME.test(s);
      return `<div class="row"><span class="i">${k}</span><i class="chip s${vm.maker[k]}" title="computed by the ${S.COLORS[vm.maker[k]]} stone"></i>` +
        `<span class="v">${esc(showValue(vm.stack[k]))}</span>` +
        `<span class="n${isName ? " nm" : ""}"${isName && lens ? ` title="${esc(lens.explain(s, vm.stack[k]))}"` : ""}>${esc(s || "")}</span></div>`;
    };
    // A zone of row slots: the values from index hi - 1 down to lo, top first.
    const slots = (title, lo, hi, count) => {
      const size = hi - lo;
      rows.push(`<div class="zone">${title}<span>${size > count ? `top ${count} of ${size}` : size}</span></div>`);
      for (let slot = 0; slot < count; slot++) rows.push(slot < size ? row(hi - 1 - slot) : blank);
    };
    const bar = (title, text, lo, hi, share) => {
      rows.push(`<div class="zone">${title}<span>${text}</span></div>`);
      rows.push(`<div class="row barrow"><span class="i">${hi > lo ? lo : ""}</span><div class="bar" style="width:${(100 * share).toFixed(1)}%"></div></div>`);
    };
    if (!lens) { slots("Stack", 0, n, WORK_ROWS + ROOM_ROWS); $("stack").innerHTML = rows.join(""); $("stack-sub").textContent = plural(n, "value"); return; }
    const z = lens.zones(vm), nf = (z.frames[1] - z.frames[0]) / 2;
    slots("Working values", z.floor, n, WORK_ROWS);
    bar("Walk frames", nf ? `${plural(nf, "frame")}, ${Math.max(0, nf - 2)} waiting` : "no walk", z.frames[0], z.frames[1], nf / T.maxFrames);
    slots("Room counters and walk results", z.room[0], z.room[1], ROOM_ROWS);
    slots("Counts", z.counts[0], z.counts[1], 2);
    bar("Tables of the levels done", plural(z.tables[1] - z.tables[0], "table"), z.tables[0], z.tables[1], (z.tables[1] - z.tables[0]) / lens.levels);
    slots("Setup leftovers", z.setup[0], z.setup[1], 2);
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
    $("cmd-note").textContent = line < 0 ? "" : `line ${fmt(line + 1)}` + (p.notes[line] ? `: ${p.notes[line]}` : "");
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

  function drawIO(vm, seg) {
    const lens = T.lens, done = lens ? vm.aux.done : 0, cur = seg.kind === "read" || seg.kind === "print" ? -1 : seg.level;
    T.rowEls.forEach((el, k) => {
      const cls = "lv" + (k < done ? " done" : "") + (k === cur ? " cur" : "");
      const res = k < done ? fmt(lens.rec.tables[k + 1][16 * T.info.start + 1] - 1n) : "";
      if (T.rowState[k] !== cls + res) { el.className = cls; el.lastChild.textContent = res; T.rowState[k] = cls + res; }
    });
    $("io-sub").textContent = `${fmt(vm.inPos)} of ${fmt(T.input.length)} numbers read`;
    const cellsRead = clamp(vm.inPos - 3, 0, T.input.length - 3);
    const heads = [["rooms", "room count"], ["grid size", "with border"], ["room T", "room index"]].map(([k, e], i) => {
      const read = vm.inPos > i;
      return `<div class="${read && vm.inPos - 1 === i ? "new" : ""}"><div class="k">${k}</div><div class="v">${read ? esc(T.input[i]) : "·"}</div><div class="e">${read ? e : "&nbsp;"}</div></div>`;
    });
    $("nums").innerHTML = heads.join("") +
      `<div class="${cellsRead && vm.inPos < T.input.length ? "new" : ""}"><div class="k">cells</div><div class="v">${cellsRead ? fmt(cellsRead) : "·"}</div><div class="e">of ${fmt(T.input.length - 3)}</div></div>`;

    const out = vm.out.replace(/\n$/, ""), finished = vm.out.endsWith("\n"), want = T.want;
    const good = finished && want !== undefined && out === String(want);
    $("sheet").innerHTML = '<div class="hd">Output</div>' +
      (vm.out ? `<div class="out">${esc(out)}${good ? '<span class="rstamp">Checked</span>' : ""}</div>` : '<div class="blank">nothing printed yet</div>') +
      (finished && want !== undefined ? `<div class="blank">${good ? "fewest steps, same as solution_stones.py" : `solution_stones.py gives ${want}`}</div>` : "");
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
      (line < 0 ? "before the first command" : `line ${fmt(line + 1)}${p.notes[line] ? ": " + p.notes[line] : ""}`);
    $("k-play").classList.toggle("on", state.dir > 0);
    $("k-rev").classList.toggle("on", state.dir < 0);
    $("k-pause").classList.toggle("on", state.dir === 0);
    $("deck-led").className = $("masterLed").className = "led " + (state.dir ? "run" : "idle");
    const section = T.lens ? sectionAt(seg) : -1;
    for (const b of $("jumps").children) b.setAttribute("aria-current", String(+b.dataset.section === section));
  }

  function render() {
    if (!T || state.view === "problem") return;
    const vm = T.tape.seek(state.f), seg = segAt(state.f);
    drawDeck(vm, seg); drawTape(); drawFilm();
    drawCommand(vm, seg); drawField(vm); drawIO(vm, seg);
    if (T.lens) {
      const view = roomView(vm, seg), wv = view.w >= 0 ? walkView(view.w, view.phase === "print" ? T.tape.length : vm.frame) : null;
      drawRoom(vm, view, wv); drawRoomPanels(vm, seg, view, wv); drawTree(view, wv);
    }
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
    const seg = T.sections && T.sections[section];
    if (seg) go(seg.f);
  }
  // The start of the segment before or after the playhead: a level, a room's links, a walk, a room's table entries.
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

  // A tab: the problem sheet, or the console on one input at the frame that tab last showed.
  function setView(v) {
    if (!VIEWS.includes(v)) v = "small";
    state.dir = 0; cancelAnimationFrame(raf);
    if (T && state.view !== "problem") memo[T.inputId] = { tape: T.id, f: state.f };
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
    const m = memo[v] || { tape: state.tape, f: 0 };
    const enter = () => {
      if (ticket !== viewTicket) return;
      if (!T || T.key !== v + ":" + m.tape) load(v, m.tape);
      state.pos = state.f = clamp(m.f, 0, T.tape.length);
      show(state.f);
    };
    if (loaded[v + ":" + m.tape]) { enter(); return; }
    // The first run of the tape takes a moment; let the deck say so before the run starts.
    $("vfd-mode").textContent = "LOADING";
    $("bay-sub").textContent = `${INPUTS[v].title} · running ${S.DATA.tapes.find((t) => t.id === m.tape).file}`;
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
    const h = state.view === "problem" ? "#view=problem" : `#view=${state.view}&f=${state.f}&speed=${state.speed}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (VIEWS.includes(q.get("view"))) state.view = q.get("view");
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
    return `frame ${fmt(g)}${T.lens ? " · " + segName(segAt(g)) : ""}\n${S.commandText(c)} (${p.ops[c.op].label})\nline ${fmt(line + 1)}${p.notes[line] ? ": " + p.notes[line] : ""}`;
  }
  // The cell of the room grid under the pointer.
  function roomTip(e) {
    const G = roomGeo, view = G.view, P = T.lens.padSize;
    if (!view) return;
    const r = e.currentTarget.getBoundingClientRect(), j = Math.floor((e.clientX - r.left - G.ox) / G.cell), i = Math.floor((e.clientY - r.top - G.oy) / G.cell);
    if (i < 0 || j < 0 || i >= P || j >= P) { hideTip(); return; }
    const type = T.grids[view.room][view.grid][i * P + j], lines = [];
    if (type >= 104) lines.push("border cell");
    else if (type >= 100) lines.push(`border cell beyond the ${SIDE_WORD[type - 100]} doorway (${SIDE[type - 100]})`);
    else {
      lines.push(`row ${i}, column ${j}`);
      if (i * P + j >= view.read) lines.push("not read yet");
      else if (view.grid === 1) lines.push(type ? "open cell" : "wall");
      else lines.push(`room ${T.sch.names[type]}: ${joinText(type)}`);
    }
    // A diagram tile under the pointer unfurls into the row below the room in the Room tree.
    const n = T.sch.n, focus = view.phase !== "read" && view.grid === 0 && type < 100 ? { level: view.level, room: view.room, k: (i - 1) * n + j - 1 } : null;
    if (JSON.stringify(focus) !== JSON.stringify(treeFocus)) { treeFocus = focus; drawTree(view, G.wv); }
    const wv = G.wv, here = (ev) => { const c = T.lens.node(ev.n); return c && c.i === i && c.j === j; };
    if (wv) {
      const took = wv.walk.visits.slice(0, wv.n).find(here), waits = wv.waiting.find(here);
      if (took) lines.push(`${wv.hand && here(wv.hand) ? "frame in hand" : "frame a pass took"}: distance ${fmt(took.d)}, came in through side ${SIDE[T.lens.node(took.n).side]}`);
      if (waits) lines.push(`frame that waits: distance ${fmt(waits.d)}`);
    }
    showTip(lines.join("\n"), e);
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

    $("room").addEventListener("pointermove", (e) => { if (T.lens) roomTip(e); });
    $("room").addEventListener("pointerleave", () => { hideTip(); if (treeFocus) { treeFocus = null; if (roomGeo.view) drawTree(roomGeo.view, roomGeo.wv); } });
    $("tree").addEventListener("pointermove", (e) => { if (T.lens) treeTip(e); });
    $("tree").addEventListener("pointerleave", hideTip);
    $("tree").addEventListener("click", (e) => {
      const at = T.lens ? treeAt(e) : null;
      if (!at || at.row.room < 0) return;
      const seg = T.segs.find((g) => g.level === at.row.level && g.room === at.row.room);
      if (seg) go(seg.f);
    });

    $("transport").addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b) ACTIONS[b.dataset.act](); });
    $("speeds").addEventListener("click", (e) => { const b = e.target.closest("[data-speed]"); if (b) setSpeed(+b.dataset.speed); });
    $("jumps").addEventListener("click", (e) => { const b = e.target.closest("[data-section]"); if (b) jumpTo(+b.dataset.section); });
    $("levels").addEventListener("click", (e) => { const el = e.target.closest("[data-level]"); if (el) jumpTo(+el.dataset.level + 1); });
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
      else if (k >= "0" && k <= "9" && T.lens && +k < T.lens.levels) jumpTo(+k + 1);
    });

    let resizeTimer = 0;
    new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 60); }).observe($("bay"));
  }

  // ---- start ---------------------------------------------------------------------------------

  buildStatic();
  const f0 = readHash();
  if (state.view !== "problem") memo[state.view] = { tape: state.tape, f: f0 };
  wire();
  setView(state.view);
  setSpeed(state.speed);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { Object.values(loaded).forEach((t) => { t.strip = null; }); render(); });
  // For the browser console: StonesConsole.tape.seek(f) is the machine at frame f.
  window.StonesConsole = { state, go, get tape() { return T.tape; }, get lens() { return T.lens; } };
})();
