// The Day 3 lens: what each stack value is called, and which map, cell and side the program has
// reached. Every rule hangs on a comment that gen.py writes on a program line of solution_comments.stn.
(function (root) {
  "use strict";
  const S = root.Stones || (root.Stones = typeof require !== "undefined" ? require("./stones.js") : {});
  const BASE = 3;    // the three setup values at the bottom of the stack
  const KEY = 4096;  // a square's order key is a * KEY + d, for the cell a in A and the side d

  // ---- the puzzle text and the rules in Day-03/Python ---------------------------------------

  // Maps of rows, as the maps in Day-03/Python read them: blank lines split the maps, and a cell
  // is # (a tree) or . (ground).
  function parse(lines) {
    const maps = [];
    let cur = null;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) { cur = null; continue; }
      if (!/^[#.]+$/.test(line)) throw new Error(`not a Day 3 map row: "${line}"`);
      if (!cur) { cur = []; maps.push(cur); }
      if (cur.length && line.length !== cur[0].length) throw new Error("map rows differ in length");
      cur.push(line);
    }
    if (!maps.length) throw new Error("no map in the input");
    return maps;
  }

  // The input lines a stones program reads, as shape() in solution_bare.py prints them: the map
  // count, then for each map h, w and its h * w cells, 1 for a tree and 0 for ground.
  function shape(maps) {
    const out = [maps.length];
    for (const rows of maps) {
      out.push(rows.length, rows[0].length);
      for (const row of rows) for (const ch of row) out.push(ch === "#" ? 1 : 0);
    }
    return out.map(String);
  }

  // Day-03/Python/solution_bare.py, square by square: each map's place in A (the numbers after the
  // map count), and each square in the order the stones program counts squares.
  function plain(maps) {
    const out = { maps: [], squares: [], keys: [], total: 0, maxSide: 1, cells: 0 };
    let p = 0;
    maps.forEach((rows, mi) => {
      const h = rows.length, w = rows[0].length, base = p + 2;
      const g = rows.join("").split("").map((ch) => (ch === "#" ? 1 : 0));
      const m = { mi, h, w, p, base, g, trees: g.reduce((s, x) => s + x, 0), squares: 0, first: out.squares.length };
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
        const a = r * w + c, top = Math.min(h - 1 - r, w - 1 - c);
        out.maxSide = Math.max(out.maxSide, top);
        if (g[a] !== 1) continue;
        for (let d = 1; d <= top; d++) {
          if (g[a + d] * g[a + d * w] * g[a + d * w + d] === 1) {
            out.squares.push({ mi, a: base + a, r, c, d });
            out.keys.push((base + a) * KEY + d);
            m.squares++;
          }
        }
      }
      out.cells += h * w;
      out.maps.push(m);
      p = base + h * w;
    });
    out.total = out.squares.length;
    out.length = p;   // the length of A
    return out;
  }

  // Squares that come before side d of the cell at index a of A, in the program's order.
  function before(pl, a, d) {
    const key = a * KEY + d, keys = pl.keys;
    let lo = 0, hi = keys.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (keys[mid] < key) lo = mid + 1; else hi = mid; }
    return lo;
  }

  // Day-03/Python/solution.py: for each pair of trees on a row, the two cells one side length below.
  function countSquares(rows) {
    const trees = new Set();
    rows.forEach((row, r) => [...row].forEach((x, c) => { if (x === "#") trees.add(r * 1000 + c); }));
    let total = 0;
    rows.forEach((row, r) => {
      const cols = [...row].map((x, c) => (x === "#" ? c : -1)).filter((c) => c >= 0);
      cols.forEach((c1, i) => cols.slice(i + 1).forEach((c2) => {
        const d = c2 - c1;
        if (trees.has((r + d) * 1000 + c1) && trees.has((r + d) * 1000 + c2)) total++;
      }));
    });
    return total;
  }

  // Day-03/Python/solution2.py: for each pair of trees, the edge that points right and not up, and the
  // two corners a quarter turn from it.
  function countSquares2(rows) {
    const trees = [];
    rows.forEach((row, r) => [...row].forEach((x, c) => { if (x === "#") trees.push([r, c]); }));
    const set = new Set(trees.map(([r, c]) => r * 1000 + c));
    let total = 0;
    trees.forEach(([r1, c1], i) => trees.slice(i + 1).forEach(([r2, c2]) => {
      const dr = r2 - r1, dc = c2 - c1;
      if (dc > 0 && dr >= 0 && set.has((r1 + dc) * 1000 + c1 - dr) && set.has((r2 + dc) * 1000 + c2 - dr)) total++;
    }));
    return total;
  }

  const SLOT = 5;   // values per cell of G in part 2

  // Day-03/Python/solution2_bare.py, pass by pass. Each map builds G: cell 0, then w rows of ground
  // above the map, then the map, 5 values per cell. The walk goes from the last tree P back to the
  // first, and from each P along the trees Q west of P, row by row up to the window's top row. A pass
  // tests one pair P, Q; a step moves the walk one row up. A slot is the index of a cell's first value,
  // and rowcol() turns a slot into the cell's row and column, a negative row for ground above the map.
  function plain2(maps) {
    const out = { maps: [], trees: [], passes: [], squares: [], cum: [0], total: 0, cells: 0, steps: 0, maxBox: 1 };
    maps.forEach((rows, mi) => {
      const h = rows.length, w = rows[0].length, ww = w * w;
      const g = rows.join("").split("").map((ch) => (ch === "#" ? 1 : 0));
      const rowcol = (s) => { const k = s / SLOT - 1 - ww, r = Math.floor(k / w); return { r, c: k - r * w }; };
      const G = [0, -SLOT * w, 0, 0, 0].concat(new Array(SLOT * ww).fill(0));
      let lastRow = 0, lastAll = 0;
      for (let r = 0; r < h; r++) {
        for (let c = 0; c < w; c++) {
          const x = g[r * w + c], at = G.length;
          G.push(lastRow);
          if (x === 1) {
            const m = Math.min(r, w - 1 - c);
            G.push(SLOT * (c * w - r), x, lastAll, at - (SLOT * w * m + 1));
            lastRow = lastAll = at;
          } else G.push(0, x, lastAll, 0);
        }
        lastRow = 0;
      }
      const M = { mi, h, w, ww, g, rowcol, slot: (r, c) => SLOT * (1 + ww + r * w + c), trees: g.reduce((s, x) => s + x, 0),
        squares: 0, first: out.squares.length, firstPass: out.passes.length, firstTree: out.trees.length, up: 0 };
      for (let P = lastAll; P > 0;) {
        const p = rowcol(P), lim = G[P + 4], B = 2 - G[P + 1];
        const T = { mi, ti: out.trees.length, slot: P, r: p.r, c: p.c, m: Math.min(p.r, w - 1 - p.c),
          firstPass: out.passes.length, passes: 0, steps: 0, first: out.squares.length, squares: 0 };
        let Q = G[P], cs = P, more = true;
        while (more) {
          if (Q > 0) {
            const q = rowcol(Q), a = G[Q + 1] + B, cx = G[P + a], cy = cx > 0 ? G[Q + a] : -1;
            const dr = q.r - p.r, dc = q.c - p.c, hit = cx > 0 && cy === 1;
            const pts = [[p.r, p.c], [q.r, q.c], [q.r + dc, q.c - dr], [p.r + dc, p.c - dr]];
            M.up = Math.max(M.up, -(q.r + dc));
            out.passes.push({ mi, ti: T.ti, P, Q, cx, cy, hit, pts });
            if (hit) {
              const box = -dc - dr;
              out.squares.push({ mi, ti: T.ti, pts, box, aligned: dr === 0 });
              out.maxBox = Math.max(out.maxBox, box);
              M.squares++; T.squares++;
            }
            out.cum.push(out.cum[out.cum.length - 1] + (hit ? 1 : 0));
            T.passes++;
            Q = G[Q];
          } else {
            cs += G[1];
            more = cs > lim;
            Q = G[cs];
            T.steps++;
          }
        }
        out.steps += T.steps;
        out.trees.push(T);
        P = G[P + 3];
      }
      M.passes = out.passes.length - M.firstPass;
      M.walk = out.trees.length - M.firstTree;
      out.cells += h * w;
      out.maps.push(M);
    });
    out.total = out.squares.length;
    return out;
  }

  // ---- the lens ------------------------------------------------------------------------------

  // The pieces both lenses use: rules hung on the last command of a commented line, and stack names.
  function kit(program) {
    const { notes, lineOps, blocks } = program;
    const need = (note) => {
      const r = notes.map((_, k) => k).filter((k) => lineOps[k][0] >= 0 && notes[k] === note);
      if (!r.length) throw new Error(`the Day 3 lens needs a program line with the comment "${note}"`);
      return r;
    };
    const rules = new Map();
    const on = (op, fn) => { if (!rules.has(op)) rules.set(op, []); rules.get(op).push(fn); };
    const atEnd = (note, fn) => need(note).forEach((k) => on(lineOps[k][1], fn));
    // atLine(note, j, fn): fn runs after line j of the lines that carry the comment note.
    const atLine = (note, j, fn) => {
      const k = need(note)[j];
      if (k === undefined) throw new Error(`the Day 3 lens needs ${j + 1} program lines with the comment "${note}"`);
      on(lineOps[k][1], fn);
    };
    const top = (vm, k) => vm.stack[vm.stack.length - 1 - (k || 0)];
    // at(k, s): the value k places under the top is called s.
    const at = (k, s) => (vm) => { vm.sym[vm.sym.length - 1 - k] = s; };
    // name("a", "b"): the top value is b and the value under it is a.
    const name = (...names) => (vm) => {
      const n = vm.sym.length - names.length;
      names.forEach((s, k) => { vm.sym[n + k] = s; });
    };
    const loopNamed = (note) => {
      const b = blocks.findIndex((x) => x.kind === "loop" && notes[x.line] === note);
      if (b < 0) throw new Error(`the Day 3 lens needs the loop "${note}"`);
      return b;
    };
    const named = (vm, s) => {
      for (let k = vm.sym.length - 1; k >= BASE; k--) if (vm.sym[k] === s) return k;
      return -1;
    };
    const after = (vm, op) => { const r = rules.get(op); if (r) for (let k = 0; k < r.length; k++) r[k](vm); };
    const has = (note) => notes.some((n, k) => lineOps[k][0] >= 0 && n === note);
    return { need, on, atEnd, atLine, top, at, name, loopNamed, named, after, has };
  }

  // Part 1 or part 2, by the comments the program carries.
  function day3Lens(program) {
    return kit(program).has("G starts") ? lens2(program) : lens1(program);
  }

  function lens1(program) {
    const { ops, notes, lineOps, blocks } = program;
    const { need, atEnd, top, at, name, loopNamed, named, after } = kit(program);
    const newPass = (vm) => { const a = vm.aux; a.tl = a.tr = a.bl = a.br = a.q = -1; a.sq = 0; };

    ["stone G to column 11; junk bool", "stone R to column 1; junk 2", "stone Y to column 3; junk number",
      "stone O to column 5; junk array"].forEach((n) => atEnd(n, name("junk")));
    atEnd("T = 0, the squares counted so far", name("T"));
    atEnd("read the map count; M = -maps", name("M"));
    atEnd("m = M, the map counter for the copy", name("m"));
    atEnd("A starts", (vm) => { vm.aux.phase = 1; });
    atEnd("read h; append h", (vm) => { name("h")(vm); vm.aux.cm++; });
    atEnd("read w; append w", name("w"));
    atEnd("n = -h * w, the cells to copy", name("n"));
    atEnd("n += 1; more cells?", name("n", "more"));
    atEnd("drop n, which is 0", name("m"));
    atEnd("m += 1; more maps?", name("m", "more"));
    atEnd("drop m, which is 0", name("M"));
    atEnd("A ends; stone O to column 4", (vm) => { name("A")(vm); vm.aux.phase = 2; });
    atEnd("exit bools for the shift east", name("exit", "exit", "exit", "exit"));
    atEnd("p = 0, the index of h in A", name("M", "T", "p", "A"));
    atEnd("h = A[p]", name("h", "A"));
    atEnd("w = A[p + 1]", (vm) => {
      name("w")(vm);
      const a = vm.aux;
      a.mi++; a.cell = Number(top(vm, 3)) + 2; a.d = 0; a.top = 0;
      newPass(vm);
    });
    atEnd("M += 1; more maps after this map? (M < 0)", name("M", "more"));
    atEnd("C0 = 1 - w, the column counter at column 0", name("C0"));
    atEnd("R = 1 - h, the row counter at row 0", name("R", "h"));
    atEnd("hw = h * w, the map's cells", name("hw"));
    atEnd("a = p + 2, the first cell; p = a + hw, the next map's h", name("a", "p"));
    atEnd("C = C0 for column 0", name("C"));
    atEnd("k = R", name("k"));
    atEnd("k = C", name("k"));
    atEnd("d = 1; k = max(R, C), minus the sides that fit", (vm) => {
      at(1, "d")(vm);
      vm.aux.top = -Number(top(vm, 2));
    });
    atEnd("TR = A[a + d], the top-right corner", (vm) => {
      at(1, "TR")(vm);
      newPass(vm);
      vm.aux.d = Number(top(vm, 2)); vm.aux.tr = Number(top(vm, 1));
    });
    atEnd("TL = A[a], the top-left corner", (vm) => { name("TL")(vm); vm.aux.tl = Number(top(vm)); });
    atEnd("k = (k + 1) * TL, so ground at TL leaves no sides", name("k"));
    atEnd("more sides? (k < 0)", name("go"));
    atEnd("Q = TL * TR", at(1, "Q"));
    atEnd("BL = A[bl], bl = a + d * w, the bottom-left corner", (vm) => {
      name("bl", "A", "BL")(vm); vm.aux.bl = Number(top(vm));
    });
    atEnd("BR = A[bl + d], the bottom-right corner", (vm) => { name("BR")(vm); vm.aux.br = Number(top(vm)); });
    atEnd("Q = TL * TR * BL * BR", (vm) => { name("Q")(vm); vm.aux.q = Number(top(vm)); });
    atEnd("T += 1", (vm) => { at(4, "T")(vm); vm.aux.sq = 1; });
    atEnd("d += 1", at(1, "d"));
    atEnd("drop k and d; a += 1, the next cell", (vm) => {
      at(1, "a")(vm);
      const a = vm.aux;
      a.cell++; a.d = 0; a.top = 0;
      newPass(vm);
    });
    atEnd("C += 1; is the cell in the row? (1 > C)", at(1, "C"));
    atEnd("C = C0, back to column 0", name("C"));
    atEnd("R += 1, the next row", at(5, "R"));
    atEnd("print T; stone G steps aside", (vm) => { vm.aux.phase = 3; });
    atEnd("newline", (vm) => { vm.aux.fin = 1; });

    // The loops that mark the segments: each map of the copy, each map of the count, each cell.
    const copyLoop = loopNamed("each map: copy h, w and the cells into A"), mapLoop = loopNamed("each map");
    const cellLoop = loopNamed("each cell a");
    const copyOp = blocks[copyLoop].begin + 1, mapOp = blocks[mapLoop].begin + 1, cellOp = blocks[cellLoop].begin + 1;
    const startOp = lineOps[need("A starts")[0]][0], countOp = lineOps[need("p = 0, the index of h in A")[0]][0];
    const printOp = lineOps[need("print T; stone G steps aside")[0]][0];
    const phaseOfOp = new Uint8Array(ops.length);
    ops.forEach((_, k) => { phaseOfOp[k] = k < startOp ? 0 : k < countOp ? 1 : k < printOp ? 2 : 3; });

    return {
      BASE, part: 1, phaseOfOp, after,
      phases: ["Setup", "Copy", "Count", "Print"],
      init(vm) {
        vm.aux = { phase: 0, cm: -1, mi: -1, cell: -1, d: 0, top: 0, tl: -1, tr: -1, bl: -1, br: -1, q: -1, sq: 0, fin: 0 };
      },

      // The tape cut into segments: [{ f, kind, i }], f the frame made by the segment's first
      // command. kind: "setup", "copy" (map i), "map" (the count of map i starts), "cell" (cell i
      // of the count, over every map), "print".
      segments(tape) {
        const segs = [{ f: 0, kind: "setup", i: -1 }];
        let copies = 0, maps = 0, cells = 0;
        for (let f = 1; f <= tape.length; f++) {
          if (tape.flag[f] & 1) continue;
          const op = tape.op[f];
          if (op === copyOp) segs.push({ f, kind: "copy", i: copies++ });
          else if (op === mapOp) segs.push({ f, kind: "map", i: maps++ });
          else if (op === cellOp) segs.push({ f, kind: "cell", i: cells++, mi: maps - 1 });
          else if (op === printOp) { segs.push({ f, kind: "print", i: -1 }); break; }
        }
        return segs;
      },

      // Where the program stands, and where T sits on the stack (-1 while T is off the stack).
      state(vm) { return Object.assign({ tIdx: named(vm, "T") }, vm.aux); },

      // One short line on what a named value means.
      explain(nm, v) {
        if (nm === "junk") return "left over from the stone setup";
        if (nm === "exit") return "a bool the shift east of stone P uses up";
        if (Array.isArray(v)) return nm === "A" ? "every number after the map count: h, w and the cells of each map" : "";
        if (typeof v === "boolean") {
          if (nm === "more") return v ? "go around again" : "leave the loop";
          if (nm === "go") return v ? "test the next side" : "no side left for this cell";
          return "";
        }
        if (typeof v !== "bigint") return "";
        const n = Number(v);
        switch (nm) {
          case "T": return "squares counted so far";
          case "M": return `minus the maps still to count: ${-n}`;
          case "m": return `minus the maps still to copy: ${-n}`;
          case "n": return `minus the cells still to copy: ${-n}`;
          case "p": return "index in A of a map's h";
          case "h": return "rows in the map";
          case "w": return "columns in the map";
          case "hw": return "cells in the map";
          case "C0": return "C at column 0";
          case "R": return `row counter, the row minus the last row: ${n}`;
          case "C": return `column counter, the column minus the last column: ${n}`;
          case "a": return "index in A of the cell, the top-left corner";
          case "k": return `minus the sides still to test: ${-n}`;
          case "d": return "side of the square";
          case "TL": case "TR": case "BL": case "BR": return n === 1 ? "a tree" : "ground";
          case "Q": return n === 1 ? "every corner read so far is a tree" : "a corner is ground";
          case "bl": return "index in A of the bottom-left corner";
        }
        return "";
      },
    };
  }

  // Part 2: each map builds G, then walks from each tree P along the trees Q west and north of it.
  // aux.pass counts the passes that test a pair P, Q, over every map; aux.tree counts the trees P.
  function lens2(program) {
    const { ops, blocks } = program, lineOps = program.lineOps;
    const { need, atEnd, atLine, top, at, name, loopNamed, named, after } = kit(program);
    const num = (vm, k) => Number(top(vm, k));

    ["stone G to column 11; junk bool", "stone R to column 1; junk 2", "stone Y to column 3; junk number",
      "stone O to column 5; junk array"].forEach((n) => atEnd(n, name("junk")));
    atEnd("T = 0, the squares counted so far", name("T"));
    atEnd("read the map count; M = -maps", name("M"));
    atEnd("read h and w", (vm) => {
      name("h", "w")(vm);
      const a = vm.aux;
      a.phase = 1; a.mi++; a.ground = 0; a.cell = -1; a.qt = -1;
    });
    atEnd("ww = w * w, the ground cells above the map", name("ww"));
    atEnd("F = 5 * w, the slots in a row", name("F"));
    atEnd("z = -ww counts the ground cells, to 0", name("z"));
    atEnd("append a ground cell, 5 zeros", (vm) => { vm.aux.ground++; });
    atEnd("z += 1; more ground? (0 > z)", name("z", "more"));
    atEnd("drop z, which is 0", name("F"));
    atEnd("exit bools for the shift east", name("exit", "exit", "exit", "exit"));
    atEnd("HW = h * w, the cells of the map", name("HW"));
    atEnd("K = 5 * (ww + 1), the slot of the first cell of the map", name("K"));
    atEnd("NW = -w", name("NW"));
    atEnd("C = NW, the column minus w; no trees yet", name("C", "lastRow", "lastAll"));
    atEnd("n = -HW counts the cells, to 0", name("n"));
    atEnd("read cell x; append lastRow; a tree? (x == 1)", (vm) => { name("x", "tree")(vm); vm.aux.cell++; });
    atEnd("e = n + HW, the place of the cell in the map; c = C + w, the column", name("e", "c"));
    atEnd("r = (e - c) / w, the row", name("r"));
    atEnd("f = 5 * (c * w - r)", name("f"));
    atEnd("g = 5 * e + K, the slot of the tree", name("g"));
    atEnd("m2 = w - (c + 1), the columns east of the tree", name("m2"));
    atEnd("is m2 > r?", name("test"));
    atEnd("m = r", name("m"));
    atEnd("m = m2", name("m"));
    atEnd("lim = g - (F * m + 1), 1 under the slot of the last row the window reaches", name("lim"));
    atEnd("lastRow = g", at(3, "lastRow"));
    atEnd("lastAll = g", at(1, "lastAll"));
    atEnd("C += 1; the row ends? (C == 0)", name("C", "end"));
    atEnd("C = NW", name("C"));
    atEnd("lastRow = 0", at(3, "lastRow"));
    atEnd("n += 1; more cells? (0 > n)", name("n", "more"));
    atEnd("drop w, F, HW, K, NW, C, lastRow and n", name("P"));
    atEnd("G ends; stone O to column 4", (vm) => { name("P", "G")(vm); vm.aux.phase = 2; });
    atEnd("any trees? (P > 0)", name("go"));
    atEnd("Q = G[P], the nearest tree west of P", (vm) => {
      name("P", "Q", "G")(vm);
      const a = vm.aux;
      a.tree++; a.tmi = a.mi; a.P = num(vm, 2); a.cs = a.P; a.lim = 0; a.qt = -1; a.Q = 0; a.cx = a.cy = -1;
    });
    atEnd("Pn = G[P + 3], the tree before P", name("Pn"));
    atEnd("more trees? (0 < Pn)", name("Pn", "more"));
    atEnd("lim = G[P + 4]", (vm) => { name("lim", "G")(vm); vm.aux.lim = num(vm, 1); });
    atEnd("fP = G[P + 1], f of tree P", name("fP"));
    // "is Q a tree? (0 < Q)" ends two lines: the first before the walk of tree P, the second after a step up.
    atLine("is Q a tree? (0 < Q)", 0, name("flag"));
    atEnd("B = 2 - fP", name("B"));
    atEnd("cs = P, the slot in the column of P", name("cs"));
    atEnd("fQ = G[Q + 1], f of tree Q", (vm) => {
      name("fQ")(vm);
      const a = vm.aux;
      a.pass++; a.qt = 1; a.Q = num(vm, 2); a.cx = a.cy = -1; a.sq = 0;
    });
    atEnd("a = fQ + B", name("a"));
    atEnd("cX = G[P + a], the corner beside P", (vm) => { name("cX")(vm); vm.aux.cx = num(vm); });
    atEnd("a tree there? (0 < cX)", name("hit"));
    atEnd("cY = G[Q + a], the corner beside Q", (vm) => { name("cY")(vm); vm.aux.cy = num(vm); });
    atEnd("4 trees? (cY == 1)", name("sq"));
    atEnd("T += 1", (vm) => { at(9, "T")(vm); vm.aux.sq = 1; });
    atEnd("drop a; G[0] = 0, a read to keep stone O in step", name("z"));
    atEnd("Qn = G[Q], the next tree west", name("Qn"));
    atEnd("is Qn a tree? (0 < Qn)", name("Q", "G", "flag"));
    atEnd("the walk goes on", name("flag", "cont"));
    atEnd("M5W = G[Q + 1] = G[1], minus the slots in a row", (vm) => {
      name("M5W")(vm);
      const a = vm.aux;
      a.qt = 0; a.step++;
    });
    atEnd("cs += M5W, the row above", (vm) => { name("cs")(vm); vm.aux.cs = num(vm); });
    atEnd("more rows? (cs > lim)", name("cs", "cont"));
    atEnd("Q = G[cs], the nearest tree west of cs", name("Q"));
    atLine("is Q a tree? (0 < Q)", 1, name("flag", "cont"));
    atEnd("drop the pair values; P = Pn", name("P"));
    atEnd("more trees?", name("P", "G", "more"));
    atEnd("G goes under T and M; drop P", name("G", "T", "M"));
    atEnd("M += 1; more maps? (0 > M)", name("M", "more"));
    atEnd("print T; stone G steps aside", (vm) => { vm.aux.phase = 3; });
    atEnd("newline", (vm) => { vm.aux.fin = 1; });

    // The loops and lines that mark the segments: each map's G, each map's walk, each tree P.
    const mapOp = blocks[loopNamed("each map")].begin + 1, treeOp = blocks[loopNamed("each tree P, last tree first")].begin + 1;
    const readOp = lineOps[need("read h and w")[0]][0], walkOp = lineOps[need("any trees? (P > 0)")[0]][0];
    const printOp = lineOps[need("print T; stone G steps aside")[0]][0];
    const phaseOfOp = new Uint8Array(ops.length);
    ops.forEach((_, k) => { phaseOfOp[k] = k < readOp ? 0 : k < walkOp ? 1 : k < printOp ? 2 : 3; });

    return {
      BASE, part: 2, phaseOfOp, after,
      phases: ["Setup", "Build", "Walk", "Print"],
      init(vm) {
        vm.aux = { phase: 0, mi: -1, ground: 0, cell: -1, tree: -1, tmi: -1, P: 0, cs: 0, lim: 0, pass: -1, step: 0,
          qt: -1, Q: 0, cx: -1, cy: -1, sq: 0, fin: 0 };
      },

      // The tape cut into segments: [{ f, kind, i }], f the frame made by the segment's first
      // command. kind: "setup", "build" (G of map i), "walk" (the walk of map i starts), "tree"
      // (tree i of the walk, over every map), "print".
      segments(tape) {
        const segs = [{ f: 0, kind: "setup", i: -1 }];
        let maps = 0, walks = 0, trees = 0;
        for (let f = 1; f <= tape.length; f++) {
          if (tape.flag[f] & 1) continue;
          const op = tape.op[f];
          if (op === mapOp) segs.push({ f, kind: "build", i: maps++ });
          else if (op === walkOp) segs.push({ f, kind: "walk", i: walks++ });
          else if (op === treeOp) segs.push({ f, kind: "tree", i: trees++, mi: walks - 1 });
          else if (op === printOp) { segs.push({ f, kind: "print", i: -1 }); break; }
        }
        return segs;
      },

      // Where the program stands, and where T sits on the stack (-1 while T is off the stack).
      // qt: 1 while a pass tests tree Q, 0 while a step moves the walk a row up, -1 before either.
      state(vm) { return Object.assign({ tIdx: named(vm, "T") }, vm.aux); },

      // One short line on what a named value means.
      explain(nm, v) {
        if (nm === "junk") return "left over from the stone setup";
        if (nm === "exit") return "a bool the shift east of stone P uses up";
        if (Array.isArray(v)) return nm === "G" ? "5 values per cell: the tree west, f, the cell, the tree before, lim" : "";
        if (typeof v === "boolean") {
          if (nm === "more") return v ? "go around again" : "leave the loop";
          if (nm === "tree") return v ? "the cell is a tree" : "the cell is ground";
          if (nm === "test") return v ? "m2 > r, so m = r" : "m2 <= r, so m = m2";
          if (nm === "end") return v ? "the row ends here" : "the row goes on";
          if (nm === "go") return v ? "the map has trees: walk" : "no trees: skip the walk";
          if (nm === "flag") return v ? "Q is a tree: test the square" : "no tree west: step a row up";
          if (nm === "hit") return v ? "a tree beside P: read the corner beside Q" : "ground beside P";
          if (nm === "sq") return v ? "4 trees: count the square" : "ground beside Q";
          if (nm === "cont") return v ? "the walk goes on" : "the window ends: next tree P";
          return "";
        }
        if (typeof v !== "bigint") return "";
        const n = Number(v);
        switch (nm) {
          case "T": return "squares counted so far";
          case "M": return `minus the maps still to count: ${-n}`;
          case "h": return "rows in the map";
          case "w": return "columns in the map";
          case "ww": return "ground cells above the map, w rows of w";
          case "F": return "5 * w, the slots in a row";
          case "z": return n < 0 ? `minus the ground cells still to append: ${-n}` : "a zero";
          case "HW": return "cells in the map";
          case "K": return "slot of the map's first cell";
          case "NW": return "-w";
          case "C": return `the column minus w: ${n}`;
          case "lastRow": return n ? `slot of the latest tree in the row: ${n}` : "no tree in the row yet";
          case "lastAll": return n ? `slot of the latest tree: ${n}` : "no tree yet";
          case "n": return `minus the cells still to read: ${-n}`;
          case "x": return n === 1 ? "a tree" : "ground";
          case "e": return "place of the cell in the map";
          case "c": return "column of the tree";
          case "r": return "row of the tree";
          case "f": return "5 * (c * w - r)";
          case "g": return "slot of the tree";
          case "m2": return "columns east of the tree";
          case "m": return "rows the window reaches above the tree";
          case "lim": return "1 under the slot of the window's top row in P's column";
          case "P": return n ? `slot of tree P: ${n}` : "no tree left";
          case "Q": return n ? `slot of tree Q: ${n}` : "no tree west in this row";
          case "Qn": return n ? `slot of the next tree west: ${n}` : "no tree west in this row";
          case "Pn": return n ? `slot of the tree before P: ${n}` : "P is the first tree";
          case "fP": return "f of tree P";
          case "fQ": return "f of tree Q";
          case "B": return "2 - f of P";
          case "cs": return "slot in P's column of the row the walk is on";
          case "a": return "offset from P and Q to the cell values of the other two corners";
          case "cX": return n === 1 ? "a tree beside P" : "ground beside P";
          case "cY": return n === 1 ? "a tree beside Q" : "ground beside Q";
          case "M5W": return "-5 * w, one row up";
        }
        return "";
      },
    };
  }

  Object.assign(S, { day3Lens, day3Parse: parse, day3Shape: shape, day3Plain: plain, day3Before: before,
    day3CountSquares: countSquares, day3CountSquares2: countSquares2, day3Plain2: plain2, DAY3_KEY: KEY, DAY3_SLOT: SLOT });
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
