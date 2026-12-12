// The Day 12 lens: what each stack value is called, where the frames of a walk sit on the stack,
// and what each walk took and found. Every rule hangs on a comment that gen.py writes on a
// program line of solution_comments.stn.
(function (root) {
  "use strict";
  const S = root.Stones || (root.Stones = typeof require !== "undefined" ? require("./stones.js") : {});
  const L = 0, R = 1, U = 2, D = 3;
  const SIDE = "LRUD", OPP = [R, L, D, U];
  const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];   // side pairs, in the order the program walks them
  const BORDER = 100;       // a border cell is 100 + side at the middle of a wall, 104 elsewhere
  const BOTTOM = 9 ** 8;    // node of the frame at the bottom of every walk

  // ---- the schematic and the rule in Day-12/Python/solution_stones.py --------------------------

  // { names, diagrams, grids, n, m }: per room, the rows of its diagram and of its mundane grid.
  function parse(lines) {
    const names = [], blocks = [];
    for (const raw of lines) {
      const line = raw.replace(/\r$/, "");
      if (line.startsWith('Room "') && line.endsWith('":')) { names.push(line.slice(6, -2)); blocks.push([[]]); }
      else if (!line.trim()) { if (blocks.length && blocks[blocks.length - 1].at(-1).length) blocks[blocks.length - 1].push([]); }
      else if (!blocks.length) throw new Error(`not a Day 12 schematic: "${line}" comes before the first room`);
      else blocks[blocks.length - 1].at(-1).push(line);
    }
    if (!blocks.length) throw new Error("not a Day 12 schematic: no room");
    blocks.forEach((b, r) => { if (b.length < 2 || !b[1].length) throw new Error(`room "${names[r]}" needs a diagram and a mundane grid`); });
    return { names, diagrams: blocks.map((b) => b[0]), grids: blocks.map((b) => b[1]), n: blocks[0][0].length, m: blocks[0][1].length };
  }

  // Cell index of position p along wall s of a size x size grid (top to bottom, or left to right).
  function wallCell(s, p, size) {
    return s === L ? p * size : s === R ? p * size + size - 1 : s === U ? p : (size - 1) * size + p;
  }

  // Union-find over doorway nodes cell * 4 + side, as components() in solution_stones.py: each node's
  // component and, per component, whether its side groups and wall crossings form a tree.
  function components(size, linked) {
    const up = Array.from({ length: 4 * size * size }, (_, k) => k);
    const find = (x) => { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; };
    for (let cell = 0; cell < size * size; cell++) {
      for (let s = 0; s < 4; s++) for (let t = s + 1; t < 4; t++) if (linked(cell, s, t)) up[find(cell * 4 + s)] = find(cell * 4 + t);
    }
    const groups = new Set(up.map((_, x) => find(x)));
    const crossings = [];
    for (let cell = 0; cell < size * size; cell++) if (cell % size < size - 1) crossings.push([cell * 4 + R, (cell + 1) * 4 + L]);
    for (let cell = 0; cell < size * size - size; cell++) crossings.push([cell * 4 + D, (cell + size) * 4 + U]);
    for (const [a, b] of crossings) up[find(a)] = find(b);
    const comp = up.map((_, x) => find(x)), nodes = new Map(), edges = new Map();
    for (const g of groups) nodes.set(comp[g], (nodes.get(comp[g]) || 0) + 1);
    for (const [a] of crossings) edges.set(comp[a], (edges.get(comp[a]) || 0) + 1);
    const tree = new Map();
    for (const [k, v] of nodes) tree.set(k, v - (edges.get(k) || 0) === 1);
    return { comp, tree };
  }

  // The checks of shape() in solution_stones.py, with its error messages. Returns { diags, cells, pattern, start }:
  // room index per diagram cell, 1 (open) or 0 (wall) per mundane cell, pattern[x][s][t] where room x joins sides s and t, index of T.
  function check(sch) {
    const { names, n, m } = sch, need = (ok, why) => { if (!ok) throw new Error(why); };
    need(n % 2 === 1 && m % 2 === 1, "diagrams and rooms need a middle row and column");
    need(4 * n * n <= 2048 && 4 * m * m <= 2048, "too many doorway nodes to pack under KEY");
    need(names.includes("T"), "the schematic needs a room T");
    sch.diagrams.forEach((d) => need(d.length === n && d.every((row) => row.length === n), "diagram size differs"));
    sch.grids.forEach((g) => need(g.length === m && g.every((row) => row.length === m), "mundane size differs"));
    const diags = sch.diagrams.map((d) => [...d.join("")].map((ch) => {
      need(names.includes(ch), `a diagram names a room "${ch}" that the schematic does not list`);
      return names.indexOf(ch);
    }));
    const cells = sch.grids.map((g) => [...g.join("")].map((ch) => (ch === "." ? 1 : 0)));
    const pattern = cells.map((g) => {
      for (let s = 0; s < 4; s++) {
        const open = [];
        for (let p = 0; p < m; p++) if (g[wallCell(s, p, m)]) open.push(p);
        need(open.length === 1 && open[0] === m >> 1, "need one middle doorway per wall");
      }
      const { comp, tree } = components(m, (cell) => g[cell] === 1);
      const mids = [0, 1, 2, 3].map((s) => comp[wallCell(s, m >> 1, m) * 4 + s]);
      need(mids.every((x) => tree.get(x)), "a mundane room's passages form a loop");
      return mids.map((a) => mids.map((b) => a === b));
    });
    const c = n >> 1;
    diags.forEach((dg, r) => {
      const { comp, tree } = components(n, (cell, s, t) => pattern[dg[cell]][s][t]);
      const outer = [];
      for (let s = 0; s < 4; s++) for (let p = 0; p < n; p++) outer.push([s, p, comp[wallCell(s, p, n) * 4 + s]]);
      for (const [s, p, a] of outer) {
        for (const [t, q, b] of outer) {
          if (s !== t || p !== q) need((a === b) === (p === c && q === c && pattern[r][s][t]), "the table method does not apply to this input");
        }
        need(p !== c || tree.get(a), "a diagram's passages form a loop");
      }
    });
    return { diags, cells, pattern, start: names.indexOf("T") };
  }

  // A size x size grid inside a ring of border cells, as shape.py pads a grid.
  function pad(cells, size) {
    const p = size + 2, c = p >> 1, out = [];
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < p; j++) {
        if (i >= 1 && i <= size && j >= 1 && j <= size) out.push(cells[(i - 1) * size + j - 1]);
        else if (j === 0 && i === c) out.push(BORDER + L);
        else if (j === p - 1 && i === c) out.push(BORDER + R);
        else if (i === 0 && j === c) out.push(BORDER + U);
        else if (i === p - 1 && j === c) out.push(BORDER + D);
        else out.push(BORDER + 4);
      }
    }
    return out;
  }

  // The input lines the stones program reads, as shape.py prints them: room count, padded grid size,
  // index of room T, then each room's padded diagram and padded mundane grid.
  function shape(sch) {
    const { diags, cells, start } = check(sch);
    if (sch.n !== sch.m) throw new Error("the stones program needs diagrams and mundane rooms of one size");
    if (sch.names.length > 64) throw new Error("room rows in the tables need room numbers below 64");
    const out = [sch.names.length, sch.n + 2, start];
    diags.forEach((dg, r) => { out.push(...pad(dg, sch.n), ...pad(cells[r], sch.m)); });
    return out.map(String);
  }

  // The walk of solution_stones.py from the middle doorway of wall s over a grid of cell types.
  // found[t]: steps to the middle doorway of wall t, plus 1, or 0 where the walk never arrives.
  function walk(types, size, tab, s) {
    const c = size >> 1, found = [0n, 0n, 0n, 0n], stack = [[0n, wallCell(s, c, size) * 4 + s]];
    while (stack.length) {
      const [d, node] = stack.pop(), cell = node >> 2, e = node & 3, x = types[cell];
      const i = Math.floor(cell / size), j = cell % size;
      for (let y = 0; y < 4; y++) {
        const w = tab[x * 16 + e * 4 + y];
        if (y === e || w === 0n) continue;
        const odd = y % 2, pos = y < 2 ? j : i, along = y < 2 ? i : j, step = y < 2 ? 1 : size;
        if (pos === odd * (size - 1)) { if (along === c) found[y] = d + w; }
        else stack.push([d + w, (cell + (2 * odd - 1) * step) * 4 + OPP[y]]);
      }
    }
    return found;
  }

  // tables[0] describes single cells, wall then open. tables[k + 1] is the table after level k: entry
  // 16 * room + 4 * s + t is the steps from the middle of side s to the middle of side t, plus 1, or 0 for no passage.
  function tables(sch, levels) {
    const { diags, cells } = check(sch), out = [];
    let tab = [];
    for (let x = 0; x < 2; x++) for (let s = 0; s < 4; s++) for (let t = 0; t < 4; t++) tab.push(x === 1 && s !== t ? 1n : 0n);
    out.push(tab);
    for (let level = 0; level < levels; level++) {
      const next = [];
      sch.names.forEach((_, r) => {
        const found = [0, 1, 2].map((s) => walk(level ? diags[r] : cells[r], level ? sch.n : sch.m, tab, s));
        for (let s = 0; s < 4; s++) for (let t = 0; t < 4; t++) next.push(s === t ? 0n : found[Math.min(s, t)][Math.max(s, t)]);
      });
      out.push(tab = next);
    }
    return out;
  }

  // ---- the lens ------------------------------------------------------------------------------

  function day12Lens(program) {
    const { ops, notes, lineOps, blocks } = program;
    const rules = new Map();
    const on = (op, fn) => { if (!rules.has(op)) rules.set(op, []); rules.get(op).push(fn); };
    const has = (k) => lineOps[k][0] >= 0;
    const lines = (test) => notes.map((_, k) => k).filter((k) => has(k) && (typeof test === "string" ? notes[k] === test : test.test(notes[k])));
    const need = (test) => {
      const r = lines(test);
      if (!r.length) throw new Error(`the Day 12 lens needs a program line with the comment "${test}"`);
      return r;
    };
    // atEnd(test, fn): fn(vm, k, m) after the last command of every line whose comment matches;
    // m is the match when test is a pattern.
    const atEnd = (test, fn) => need(test).forEach((k) => {
      const m = typeof test === "string" ? null : test.exec(notes[k]);
      on(lineOps[k][1], (vm) => fn(vm, k, m));
    });
    const atStart = (test, fn) => need(test).forEach((k) => on(lineOps[k][0], (vm) => fn(vm, k)));
    const top = (vm, depth) => vm.stack[vm.stack.length - 1 - depth];
    const at = (vm, depth, s) => { vm.sym[vm.sym.length - 1 - depth] = s; };
    // name("a", "b"): the top value is b and the value under it is a.
    const name = (...names) => (vm) => {
      const n = vm.sym.length - names.length;
      names.forEach((s, k) => { vm.sym[n + k] = s; });
    };
    const endsOnRoll = (k) => ops[lineOps[k][1]].code === "roll";
    const sideOf = (ch) => SIDE.indexOf(ch);

    // What the program text fixes for each line: the level, and inside a walk its two sides.
    const levelOfLine = new Int8Array(notes.length).fill(-1), walkOfLine = new Array(notes.length).fill(null);
    const sideOfLine = new Int8Array(notes.length).fill(-1), pairLine = new Int8Array(notes.length);
    {
      let level = -1, walk = null, draining = false, side = -1, pair = 0;
      notes.forEach((note, k) => {
        let m;
        if ((m = /^level (\d+): the next table starts$/.exec(note))) level = +m[1];
        if (note === "the T table, side L to side R") level = -1;
        if (note === "bottom frame") {
          const t = /^sentinel frame: no passage reaches side ([LRUD])$/.exec(notes[k + 1] || "");
          const s = /^first frame: the middle of side ([LRUD]), distance 0$/.exec(notes[k + 2] || "");
          if (!s || !t) throw new Error(`the Day 12 lens expected the sentinel frame and the first frame after line ${k + 1}`);
          const tt = sideOf(t[1]);
          walk = { s: sideOf(s[1]), t: tt, ys: [tt].concat([0, 1, 2, 3].filter((y) => y !== tt)) };
          draining = false;
        }
        if (note === "INFO fd strip TAB rb") pair = 0;
        if (note === "a pair of table reads") pairLine[k] = pair++;
        if ((m = /^does side ([LRUD]) lead on\?$/.exec(note))) side = sideOf(m[1]);
        levelOfLine[k] = level; walkOfLine[k] = walk; sideOfLine[k] = side;
        if (note === "drain the remaining frames") draining = true;
        if (draining && note === "stone P 1 column east") { walk = null; draining = false; }
      });
    }

    const rec = { walks: [], results: [], tables: [] };   // what the run found, by walk, by level and room, by level
    const pairIndex = (s, t) => PAIRS.findIndex((p) => p[0] === s && p[1] === t);

    // Setup and the cells.
    ["stone G to column 11; junk bool", "stone R to column 1; junk 2", "stone Y to column 3; junk number"]
      .forEach((n) => atEnd(n, name("junk")));
    need("read the room count and the padded grid size").forEach((k) => {
      const reads = [];
      for (let i = lineOps[k][0]; i <= lineOps[k][1]; i++) if (ops[i].code === "input") reads.push(i);
      if (reads.length !== 2) throw new Error("the Day 12 lens expected two reads on the line \"read the room count and the padded grid size\"");
      on(reads[0], (vm) => { name("ROOMS")(vm); vm.aux.bottom = vm.stack.length - 1; }); on(reads[1], name("pad"));
    });
    atEnd("drop the size", name("ROOMS"));
    atEnd("T16 = 16 * index of room T", name("T16"));
    atEnd("cells to read", name("cnt"));
    atEnd("c8 = 8 + 8 * cell", name("c8"));
    atEnd("read a cell type x; 16x", name("x16"));
    atEnd("c8 += 8", name("c8"));
    atEnd("cnt -= 1", name("cnt"));
    atEnd("INFO ends; stone O to column 5", (vm) => { name("INFO")(vm); vm.aux.info = 1; });
    atEnd("TAB ends; stone O to column 4", (vm) => { name("TAB")(vm); rec.tables[0] = top(vm, 0); });

    // Levels and rooms.
    atEnd(/^level (\d+): the next table starts$/, (vm, k, m) => { vm.aux.level = +m[1]; vm.aux.room = 0; });
    atEnd("k = ROOMS", name("k"));
    atEnd("RB, INFO index of the room", (vm) => at(vm, 2, "RB"));
    atEnd("R16 = 16 * room", (vm) => { at(vm, 2, "R16"); vm.aux.inRoom = 1; });
    atStart("drop the room counters", (vm) => { vm.aux.inRoom = 0; });
    atEnd(/^link from ([LRUD]) to ([LRUD]) last level$/, (vm, k, m) => at(vm, 2, "p" + sideOf(m[1]) + sideOf(m[2])));
    atEnd(/^link from ([LRUD]) to ([LRUD])\?$/, (vm, k, m) => at(vm, endsOnRoll(k) ? 2 : 0, "b" + sideOf(m[1]) + sideOf(m[2])));
    atEnd("no link", name("res"));
    atEnd(/^r(\d)(\d) under INFO$/, (vm, k, m) => {
      const a = vm.aux, i = vm.sym.lastIndexOf("res");
      if (i >= 0) {
        vm.sym[i] = "r" + m[1] + m[2];
        const byRoom = rec.results[a.level] || (rec.results[a.level] = []), row = byRoom[a.room] || (byRoom[a.room] = []);
        row[pairIndex(+m[1], +m[2])] = { f: vm.frame, v: vm.stack[i] };
        if (a.stage) { rec.walks[a.w].res = vm.stack[i]; rec.walks[a.w].f1 = vm.frame; }
      }
      a.stage = 0;
    });
    atEnd("k -= 1", name("k"));
    atEnd("RB moves to the next room", name("RB"));
    atEnd("R16 moves to the next room", name("R16"));
    atEnd("more rooms?", (vm) => { vm.aux.room++; });
    atEnd("the table ends; the old table goes under ROOMS", (vm) => {
      name("TAB")(vm); at(vm, 4, "old");
      rec.tables[vm.aux.level + 1] = top(vm, 0);
      vm.aux.done = vm.aux.level + 1;
    });
    atStart("the T table, side L to side R", (vm) => { vm.aux.print = 1; });   // the line takes T16 off the stack
    atEnd("the T table, side L to side R", (vm) => { name("ans")(vm); vm.aux.level = -1; });
    atEnd("minus 1", name("ans"));

    // A walk's frames sit under INFO and the table: aux.nf frames from stack index aux.base up.
    // stage: 0 no walk, 1 walking, 2 draining the frames left over.
    // An event of kind k: 0 a frame goes on the stack, 1 a pass takes the top frame, 2 the drain drops the top frame.
    const event = (vm, k, d, n) => {
      const a = vm.aux, w = rec.walks[a.w];
      w.events[a.e++] = { f: vm.frame, k, d, n };
      if (k === 1) w.visits[a.v++] = { f: vm.frame, d, n };
      a.nf += k ? -1 : 1;
    };
    // The new frame sits under INFO and the table.
    const built = (vm) => {
      at(vm, 3, "fd"); at(vm, 2, "fn");
      event(vm, 0, top(vm, 3), Number(top(vm, 2)));
    };
    atEnd("bottom frame", (vm, k) => {
      const a = vm.aux, w = walkOfLine[k];
      a.w++; a.v = a.e = a.nf = 0; a.stage = 1; a.base = vm.stack.length - 4;
      if (!rec.walks[a.w]) rec.walks[a.w] = { level: a.level, room: a.room, s: w.s, t: w.t, f1: -1, fDrain: -1, events: [], visits: [], res: null };
      built(vm);
    });
    atEnd(/^sentinel frame: no passage reaches side [LRUD]$/, built);
    atEnd(/^first frame: the middle of side [LRUD], distance 0$/, built);
    // The pass takes the top frame: fd and fn sit under INFO, TAB and the 1 the first command pushed.
    atStart("fd TAB INFO fn", (vm) => event(vm, 1, top(vm, 4), Number(top(vm, 3))));
    atEnd("fd TAB INFO fn", name("fd", "TAB", "INFO", "fn"));
    atEnd("strip = INFO[fn + 1]", name("strip"));
    atEnd("rb = INFO[fn], the row offset", name("rb"));
    atEnd("flag 0 from the strip index", name("flag"));
    atEnd("fd is the result", (vm) => at(vm, 1, "res"));
    atEnd("flag from the strip index", name("flag"));
    atEnd("drop fd; flag 1", name("flag"));
    atEnd("INFO fd strip TAB rb", name("INFO", "fd", "strip", "TAB", "rb"));
    atEnd(/^index for side ([LRUD])$/, (vm, k, m) => at(vm, endsOnRoll(k) ? 2 : 0, "i" + m[1]));
    atEnd("a pair of table reads", (vm, k) => {
      const ys = walkOfLine[k].ys, first = pairLine[k] === 0;
      at(vm, first ? 4 : 2, "w" + SIDE[ys[first ? 0 : 2]]);
      at(vm, 0, "w" + SIDE[ys[first ? 1 : 3]]);
    });
    atEnd("child distance", name("cd"));
    atEnd(/^child frame through side [LRUD]$/, (vm) => { name("cn")(vm); vm.aux.cd = top(vm, 1); vm.aux.cn = Number(top(vm, 0)); });
    atEnd("the child goes under INFO", (vm) => {
      const a = vm.aux;
      event(vm, 0, a.cd, a.cn);
      vm.sym[a.base + 2 * a.nf - 2] = "fd"; vm.sym[a.base + 2 * a.nf - 1] = "fn";
    });
    // A step of 0 goes into the value under it, and that value keeps its name.
    atEnd("the step is 0", (vm, k) => {
      const ys = walkOfLine[k].ys, i = ys.indexOf(sideOfLine[k]);
      at(vm, 0, i > 0 ? "w" + SIDE[ys[i - 1]] : "strip");
    });
    atEnd("flag 1", name("flag"));
    atEnd("drain the remaining frames", (vm) => {
      const a = vm.aux;
      a.stage = 2;
      rec.walks[a.w].fDrain = vm.frame;
    });
    atEnd("drop a frame distance", (vm) => { name("res")(vm); event(vm, 2, null, -1); });

    // Sections of the program: the input, one per level, the print.
    const levelLoops = need(/^level (\d+): each room$/).map((k) => blocks.findIndex((b) => b.kind === "loop" && b.line === k));
    if (levelLoops.some((b) => b < 0)) throw new Error("the Day 12 lens needs the loop over the rooms of each level");
    const levels = levelLoops.length;
    const firstOp = (test) => lineOps[need(test)[0]][0];
    const levelStart = need(/^level (\d+): the next table starts$/).map((k) => lineOps[k][0]);
    const printOp = firstOp("the T table, side L to side R");
    const phaseOfOp = new Uint8Array(ops.length);
    ops.forEach((_, k) => {
      let p = 0;
      while (p < levels && k >= levelStart[p]) p++;
      phaseOfOp[k] = k >= printOp ? levels + 1 : p;
    });
    // Where a segment starts: op index -> kind.
    const startOf = new Map();
    need(/^level (\d+): the next table starts$/).forEach((k) => startOf.set(lineOps[k][0], "level"));
    const roomOps = new Set(levelLoops.map((b) => blocks[b].begin + 1));   // first command of a pass over a room
    roomOps.forEach((op) => startOf.set(op, "room"));
    need("bottom frame").forEach((k) => startOf.set(lineOps[k][0], "walk"));
    need("a side never joins itself").forEach((k) => {
      if (/^r\d\d under INFO$/.test(notes[k - 1] || "")) startOf.set(lineOps[k][0], "store");
    });
    startOf.set(printOp, "print");

    const padSize = Number(/^is the grid size (\d+)\?$/.exec(notes[need(/^is the grid size (\d+)\?$/)[0]])[1]);
    const area = padSize * padSize;

    return {
      rec, phaseOfOp, levels, padSize, PAIRS, SIDE,
      phases: ["Read input"].concat(levelLoops.map((_, k) => "Level " + k), ["Print"]),
      init(vm) { vm.aux = { level: -1, room: 0, done: 0, inRoom: 0, bottom: 0, print: 0, w: -1, v: 0, e: 0, nf: 0, stage: 0, base: 0, cd: 0n, cn: 0, info: 0 }; },
      after(vm, op) { const r = rules.get(op); if (r) for (let k = 0; k < r.length; k++) r[k](vm); },

      // The tape cut where each part of the run starts: [{ f, kind, level, room, w }], f the frame made by the first command.
      // kind: "read", "level" (counters), "room" (links one level before), "walk", "store" (a room's table entries), "print".
      segments(tape) {
        const segs = [{ f: 0, kind: "read", level: -1, room: -1, w: -1 }];
        let level = -1, room = -1, w = -1;
        for (let f = 1; f <= tape.length; f++) {
          if (tape.flag[f] & 1) continue;
          const kind = startOf.get(tape.op[f]);
          if (!kind) continue;
          if (kind === "level") { level++; room = -1; }
          if (kind === "print") { level = levels; room = -1; }
          if (roomOps.has(tape.op[f])) room++;   // at level 0 a room's pass starts with its first walk
          if (kind === "walk") w++;
          segs.push({ f, kind, level, room, w: kind === "walk" ? w : -1 });
        }
        return segs;
      },

      // The cell of doorway node n: room, grid (0 diagram, 1 mundane), row i and column j of the padded grid,
      // and the side the walk came in through. null for the bottom frame and the sentinel frame.
      node(n) {
        if (n < 8 || n >= BOTTOM) return null;
        const cell = (n - 8) >> 3, at = cell % (2 * area), pos = at % area;
        return { room: Math.floor(cell / (2 * area)), grid: at < area ? 0 : 1, i: Math.floor(pos / padSize), j: pos % padSize, side: ((n - 8) & 7) >> 1 };
      },

      // Walk w after tape frame f, from the walk's events: `waiting`, the frames on the stack, bottom
      // first, and `hand`, the frame a pass took and still works on, or null.
      frames(w, f) {
        const waiting = [];
        let hand = null;
        for (const ev of rec.walks[w].events) {
          if (ev.f > f) break;
          if (ev.k === 0) waiting.push(ev);
          else { waiting.pop(); hand = ev.k === 1 ? ev : null; }
        }
        const walk = rec.walks[w];
        if (walk.f1 >= 0 && f >= walk.f1) hand = null;
        return { waiting, hand };
      },

      // Index ranges [from, to) of the stack: setup leftovers, tables of the levels done, counts (ROOMS, T16),
      // room loop values, walk frames. floor: the lowest index of the values the program works on.
      zones(vm) {
        const a = vm.aux, n = vm.stack.length, low = Math.min(n, a.bottom), counts = Math.min(n, low + a.done), room = Math.min(n, counts + (a.print ? 1 : 2));
        const out = { setup: [0, low], tables: [low, counts], counts: [counts, room], room: [room, room], frames: [room, room], floor: room };
        if (!a.inRoom) return out;
        let end = room;
        if (a.nf > 0) end = Math.min(n, a.base);
        else while (end < n && !Array.isArray(vm.stack[end])) end++;
        out.room = [room, end];
        out.frames = a.nf > 0 ? [end, Math.min(n, a.base + 2 * a.nf)] : [end, end];
        out.floor = out.frames[1];
        return out;
      },

      // One short line on what a named value means.
      explain(nm, v) {
        if (nm === "junk") return "left over from the stone setup";
        const m = /^([rpbiw])([0-3LRUD])([0-3])?$/.exec(nm);
        if (m && m[1] === "r") return `walk result from side ${SIDE[m[2]]} to side ${SIDE[m[3]]}: steps plus 1, or 0 for no passage`;
        if (m && m[1] === "p") return `entry from side ${SIDE[m[2]]} to side ${SIDE[m[3]]} in the table of the level before`;
        if (m && m[1] === "b") return `whether the table of the level before joins side ${SIDE[m[2]]} and side ${SIDE[m[3]]}`;
        if (m && m[1] === "i") return `index of the table entry for side ${m[2]}`;
        if (m && m[1] === "w") return `steps through the cell to side ${m[2]}, plus 1; 0 for no passage`;
        switch (nm) {
          case "ROOMS": return "number of rooms";
          case "pad": return "grid size with the ring of border cells";
          case "T16": return "16 * index of room T";
          case "cnt": return "cells left to read";
          case "c8": return "8 + 8 * the number of cells read";
          case "x16": return "16 * the cell type";
          case "INFO": return "per doorway of each cell: the table row offset, then 8 + 8 * cell";
          case "TAB": return "table of the level before: 16 entries per room";
          case "old": return "table of an earlier level";
          case "k": return "rooms left in this level";
          case "RB": return "INFO index of the room's grid";
          case "R16": return "16 * index of the room";
          case "fd": return "distance of a walk frame";
          case "fn": return v === BigInt(BOTTOM) ? "node of the bottom frame" : "INFO index of a walk frame's doorway";
          case "strip": return "8 + 8 * cell of the frame in hand";
          case "rb": return "table row offset: 16 * cell type + 4 * side";
          case "cd": return "distance of the child frame";
          case "cn": return "INFO index of the child frame's doorway";
          case "flag": return v === 1n ? "more frames to try" : "the walk is over";
          case "res": return "steps to the target side plus 1, or 0 for no passage";
          case "ans": return "fewest steps from the left column to the right column";
        }
        return "";
      },
    };
  }

  Object.assign(S, { day12Lens, day12Parse: parse, day12Check: check, day12Shape: shape, day12Tables: tables,
    DAY12_PAIRS: PAIRS, DAY12_SIDES: SIDE });
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
