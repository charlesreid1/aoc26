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

  // ---- the lens ------------------------------------------------------------------------------

  function day3Lens(program) {
    const { ops, notes, lineOps, blocks } = program;
    const need = (note) => {
      const r = notes.map((_, k) => k).filter((k) => lineOps[k][0] >= 0 && notes[k] === note);
      if (!r.length) throw new Error(`the Day 3 lens needs a program line with the comment "${note}"`);
      return r;
    };
    const rules = new Map();
    const on = (op, fn) => { if (!rules.has(op)) rules.set(op, []); rules.get(op).push(fn); };
    const atEnd = (note, fn) => need(note).forEach((k) => on(lineOps[k][1], fn));
    const top = (vm, k) => vm.stack[vm.stack.length - 1 - (k || 0)];
    // at(k, s): the value k places under the top is called s.
    const at = (k, s) => (vm) => { vm.sym[vm.sym.length - 1 - k] = s; };
    // name("a", "b"): the top value is b and the value under it is a.
    const name = (...names) => (vm) => {
      const n = vm.sym.length - names.length;
      names.forEach((s, k) => { vm.sym[n + k] = s; });
    };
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
    const loopNamed = (note) => {
      const b = blocks.findIndex((x) => x.kind === "loop" && notes[x.line] === note);
      if (b < 0) throw new Error(`the Day 3 lens needs the loop "${note}"`);
      return b;
    };
    const copyLoop = loopNamed("each map: copy h, w and the cells into A"), mapLoop = loopNamed("each map");
    const cellLoop = loopNamed("each cell a");
    const copyOp = blocks[copyLoop].begin + 1, mapOp = blocks[mapLoop].begin + 1, cellOp = blocks[cellLoop].begin + 1;
    const startOp = lineOps[need("A starts")[0]][0], countOp = lineOps[need("p = 0, the index of h in A")[0]][0];
    const printOp = lineOps[need("print T; stone G steps aside")[0]][0];
    const phaseOfOp = new Uint8Array(ops.length);
    ops.forEach((_, k) => { phaseOfOp[k] = k < startOp ? 0 : k < countOp ? 1 : k < printOp ? 2 : 3; });
    const named = (vm, s) => {
      for (let k = vm.sym.length - 1; k >= BASE; k--) if (vm.sym[k] === s) return k;
      return -1;
    };

    return {
      BASE, phaseOfOp,
      phases: ["Setup", "Copy", "Count", "Print"],
      init(vm) {
        vm.aux = { phase: 0, cm: -1, mi: -1, cell: -1, d: 0, top: 0, tl: -1, tr: -1, bl: -1, br: -1, q: -1, sq: 0, fin: 0 };
      },
      after(vm, op) { const r = rules.get(op); if (r) for (let k = 0; k < r.length; k++) r[k](vm); },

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

  Object.assign(S, { day3Lens, day3Parse: parse, day3Shape: shape, day3Plain: plain, day3Before: before,
    day3CountSquares: countSquares, DAY3_KEY: KEY });
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
