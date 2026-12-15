// The Day 4 lens: what each stack value is called, and which barcode, width, class and cell the
// program has reached. Every rule hangs on a comment that gen.py writes on a program line of
// solution_comments.stn or solution2_comments.stn.
(function (root) {
  "use strict";
  const S = root.Stones || (root.Stones = typeof require !== "undefined" ? require("./stones.js") : {});
  const BASE = 2;      // the two setup values at the bottom of the stack
  const CELL0 = 50;    // index in A of the first cell
  const END = 8;       // the cell value past the last cell
  const SYMBOLS = "?roygbv";   // a cell's number is its place here: ? is 0, red to violet are 1 to 6
  const COLOR_NAMES = ["any color", "red", "orange", "yellow", "green", "blue", "violet"];

  // Bits of aux.up: the scan values a pass has already moved to their next value. I_STEP and C_STEP
  // move on to cell i + n; I_NEW and C_NEW move to the first cell of the next class or, after a clash, to cell 0.
  const UP = { SEEN_MAX: 1, SEEN_ZERO: 2, I_STEP: 4, C_STEP: 8, START: 16, N: 32, I_NEW: 64, C_NEW: 128 };

  // ---- the puzzle text and the rules in Day-04/Python ---------------------------------------

  // Barcodes as Day-04/Python/solution.py reads them: the text split on whitespace.
  function parse(lines) {
    const out = lines.join("\n").split(/\s+/).filter((b) => b);
    for (const b of out) if (!/^[?roygbv]+$/.test(b)) throw new Error(`not a Day 4 barcode: "${b}"`);
    return out;
  }

  // The input lines a stones program reads, as shape() in solution_bare.py prints them: the barcode
  // count, then for each barcode its length and its cells, ? as 0 and red to violet as 1 to 6.
  function shape(barcodes) {
    const out = [barcodes.length];
    for (const b of barcodes) { out.push(b.length); for (const ch of b) out.push(SYMBOLS.indexOf(ch)); }
    return out.map(String);
  }

  // The color table of gen.py, A[1] to A[49]: entry 7 * seen + c is the S after cell c, or 0.
  function table() {
    const out = [];
    for (let seen = 0; seen < 7; seen++) for (let c = 0; c < 7; c++) {
      out.push(c * seen * seen === seen * c * c ? 7 * Math.max(c, seen) + 1 : 0);
    }
    return out;
  }

  // The loop of solve() in Day-04/Python/solution_bare.py on one barcode, pass by pass. A pass reads
  // cell i of class start for n instructions; res is "fit", "end" (the class ends) or "clash".
  function scan(cells) {
    const L = cells.length, passes = [], widths = [];
    let n = 1, start = 0, i = 0, seen = 0, w = { n: 1, first: 0, seens: [], clash: null };
    widths.push(w);
    while (start < n) {
      const c = cells[i], p = { n, start, i, seen, c, res: "" };
      passes.push(p);
      if (c * seen * seen === seen * c * c) {
        if (c > seen) seen = c;
        i += n;
        if (i >= L) { w.seens.push(seen); start++; i = start; seen = 0; p.res = "end"; } else p.res = "fit";
      } else {
        p.res = "clash";
        w.clash = { i, c, seen, start };
        w.passes = passes.length - w.first;
        n++; start = 0; i = 0; seen = 0;
        w = { n, first: passes.length, seens: [], clash: null };
        widths.push(w);
      }
    }
    w.passes = passes.length - w.first;
    return { n, passes, widths, L };
  }

  // Day-04/Python/solution_bare.py (part 1) or solution2_bare.py (part 2) on the barcodes: the input
  // lines, and one run of the scan per barcode (part 1) or one run on the joined barcode (part 2).
  // passes numbers every pass of every run in the order the stones program makes them.
  function plain(barcodes, part) {
    const lines = [];
    let off = 0;
    barcodes.forEach((text, b) => {
      const cells = [...text].map((ch) => SYMBOLS.indexOf(ch));
      lines.push({ b, text, cells, L: cells.length, off });
      off += cells.length;
    });
    const sources = part === 2 ? [lines.reduce((all, l) => all.concat(l.cells), [])] : lines.map((l) => l.cells);
    const runs = [], passes = [];
    sources.forEach((cells, r) => {
      const run = Object.assign(scan(cells), { r, cells, first: passes.length });
      run.passes.forEach((p, k) => passes.push(Object.assign(p, { r, k })));
      runs.push(run);
    });
    const sum = runs.reduce((s, run) => s + run.n, 0);
    return { part, lines, runs, passes, cells: off, total: part === 2 ? (runs[0] ? runs[0].n : 0) : sum };
  }

  // Day-04/Python/solution.py: the fewest n whose classes each hold at most one known color.
  function fewest(text) {
    for (let n = 1; n <= text.length; n++) {
      let ok = true;
      for (let s = 0; s < n && ok; s++) {
        const known = new Set();
        for (let i = s; i < text.length; i += n) if (text[i] !== "?") known.add(text[i]);
        ok = known.size <= 1;
      }
      if (ok) return n;
    }
    return 0;
  }

  // The values the stack should hold for the scan after a pass p moved the values in aux.up.
  function expected(up, res, p, cells) {
    const step = p.i + p.n, fresh = res === "clash" ? 0 : p.start + 1;
    const cell = (i) => (i < cells.length ? cells[i] : END);
    return {
      n: up & UP.N ? p.n + 1 : p.n,
      start: up & UP.START ? (res === "clash" ? 0 : p.start + 1) : p.start,
      i: up & UP.I_NEW ? fresh : up & UP.I_STEP ? step : p.i,
      seen: up & UP.SEEN_ZERO ? 0 : up & UP.SEEN_MAX ? Math.max(p.seen, p.c) : p.seen,
      c: up & UP.C_NEW ? cell(fresh) : up & UP.C_STEP ? cell(step) : p.c,
    };
  }

  // ---- the lens ------------------------------------------------------------------------------

  function day4Lens(program) {
    const { ops, notes, lineOps, blocks } = program;
    const has = (note) => notes.some((n, k) => lineOps[k][0] >= 0 && n === note);
    const need = (note) => {
      const r = notes.map((_, k) => k).filter((k) => lineOps[k][0] >= 0 && notes[k] === note);
      if (!r.length) throw new Error(`the Day 4 lens needs a program line with the comment "${note}"`);
      return r;
    };
    const part = has("L = 0, the cells of the whole document") ? 2 : 1;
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
    const up = (bits) => (vm) => { vm.aux.up |= bits; };

    ["stone G to column 11; junk bool", "stone R to column 1; junk 2", "stone Y to column 3; junk number",
      "stone O to column 5; junk array"].forEach((n) => atEnd(n, name("junk")));
    atEnd("read the barcode count; B = -count", name("B"));
    atEnd("read a cell; append the cell", () => {});
    atEnd("k += 1; more cells? (0 > k)", name("k", "more"));
    atEnd("exit bools for the shift east", name("exit", "exit", "exit", "exit"));
    if (part === 1) {
      atEnd("T = 0, the sum of the fewest instructions", name("T"));
      atEnd("any barcodes? (0 > B)", name("more"));
      atEnd("read L, the length of the barcode; A starts", (vm) => { name("L")(vm); vm.aux.b++; vm.aux.phase = 1; });
      atEnd("k = -L counts the cells, to 0", name("k"));
      atEnd("drop k, which is 0", name("L"));
      atEnd("drop start, I and S", name("n"));
      atEnd("T += n", (vm) => { name("T", "B")(vm); vm.aux.done++; });
      atEnd("B += 1; more barcodes? (0 > B)", name("B", "more"));
      atEnd("print T; stone G steps aside", (vm) => { vm.aux.phase = 3; });
    } else {
      atEnd("L = 0, the cells of the whole document", name("L"));
      atEnd("A starts", (vm) => { vm.aux.phase = 1; });
      atEnd("read m, the length of the barcode; L += m", (vm) => { name("L", "B", "m")(vm); vm.aux.b++; });
      atEnd("k = -m counts the cells, to 0", name("k"));
      atEnd("drop k, which is 0", name("B"));
      atEnd("B += 1; more barcodes? (0 > B)", name("B", "more"));
      atEnd("drop B, which is 0", name("L"));
      atEnd("print n; stone G steps aside", (vm) => { vm.aux.phase = 3; });
    }
    atEnd("newline", (vm) => { vm.aux.fin = 1; });

    // The padding and the scan, the same in both programs.
    atEnd("k = -L counts the cells past the end, to 0", name("k"));
    atEnd("k += 1; more? (0 > k)", name("k", "more"));
    atEnd("n = k + 1 = 1; start = 0; I = 50, the first cell; S = 1, no color yet", (vm) => {
      name("n", "start", "I", "S")(vm);
      Object.assign(vm.aux, { phase: 2, n: 1, start: 0, i: 0, seen: 0, c: -1, v: -1, rs: -1, rc: -1, res: "", pre: 1, up: 0, ci: -1, cc: -1, cseen: -1 });
      vm.aux.run++;
    });
    atEnd("A ends; stone O to column 4", name("A"));
    atEnd("c = A[I]; stone O to column 5", (vm) => { name("c")(vm); vm.aux.c = Number(top(vm)); });
    atEnd("v = A[S + c], the S after cell c, or 0 for a clash", (vm) => {
      name("v")(vm);
      const a = vm.aux;
      Object.assign(a, { pass: a.pass + 1, pre: 0, up: 0, v: Number(top(vm)), rs: a.seen, rc: a.c, res: "", ci: -1 });
    });
    atEnd("no clash? (0 < v)", name("fits"));
    atEnd("S = v goes under A", (vm) => {
      name("S", "A")(vm);
      Object.assign(vm.aux, { seen: (Number(top(vm, 1)) - 1) / 7, res: "fit" });
      up(UP.SEEN_MAX)(vm);
    });
    atEnd("I += n; c = A[I], the next cell of the class", (vm) => {
      name("I", "S", "A", "c")(vm);
      vm.aux.i = Number(top(vm, 3)) - CELL0; vm.aux.c = Number(top(vm));
      up(UP.I_STEP | UP.C_STEP)(vm);
    });
    atEnd("past the end? (c == 8)", name("end"));
    atEnd("S1 = A[0] = 1, a read that keeps stone O in step", (vm) => { name("S1")(vm); vm.aux.res = "end"; });
    atEnd("start += 1, the next class", (vm) => { name("start")(vm); vm.aux.start++; vm.aux.seen = 0; up(UP.START)(vm); });
    atEnd("more classes? (start < n)", name("more"));
    atEnd("I = 50 + start, the first cell of the class", (vm) => {
      name("I")(vm);
      vm.aux.i = Number(top(vm)) - CELL0;
      up(UP.I_NEW)(vm);
    });
    atEnd("c = A[I]", (vm) => { name("c")(vm); vm.aux.c = Number(top(vm)); up(UP.C_NEW)(vm); });
    atEnd("more goes on top", (vm) => { name("S", "A", "c", "more")(vm); up(UP.SEEN_ZERO)(vm); });
    atEnd("the scan goes on", name("more"));
    atEnd("v is 0, so I = v + 50, the first cell; c = A[I]", (vm) => {
      name("Inew", "A", "c")(vm);
      const a = vm.aux;
      Object.assign(a, { res: "clash", ci: a.i, cc: a.c, cseen: a.seen, i: 0, c: Number(top(vm)) });
      up(UP.C_NEW)(vm);
    });
    atEnd("S = 1, no color yet, in place of the old I", (vm) => {
      name("I", "S", "A", "c")(vm);
      vm.aux.seen = 0;
      up(UP.I_NEW | UP.SEEN_ZERO)(vm);
    });
    atEnd("start = 0", (vm) => { at(4, "start")(vm); vm.aux.start = 0; up(UP.START)(vm); });
    atEnd("n += 1", (vm) => { at(5, "n")(vm); vm.aux.n++; vm.aux.ci = -1; up(UP.N)(vm); });

    // Sections by op: setup, the table, the copy, the padding, the scan, print.
    const first = (note) => lineOps[need(note)[0]][0];
    const loopNamed = (note) => {
      const b = blocks.findIndex((x) => x.kind === "loop" && notes[x.line] === note);
      if (b < 0) throw new Error(`the Day 4 lens needs the loop "${note}"`);
      return b;
    };
    const scanLoop = loopNamed("each step of the scan: cell c of class start, for n instructions");
    const passOp = blocks[scanLoop].begin + 1;
    const tableOp = part === 1 ? first("read L, the length of the barcode; A starts") : first("A starts");
    const copyOp = part === 1 ? first("k = -L counts the cells, to 0") : first("read m, the length of the barcode; L += m");
    const copyFrom = part === 1 ? copyOp : blocks[loopNamed("each barcode: append its cells to A")].begin;
    const padOp = first("k = -L counts the cells past the end, to 0");
    const scanOp = first("n = k + 1 = 1; start = 0; I = 50, the first cell; S = 1, no color yet");
    const printOp = first(part === 1 ? "print T; stone G steps aside" : "print n; stone G steps aside");
    const cuts = [tableOp, copyFrom, padOp, scanOp, printOp];
    const phaseOfOp = new Uint8Array(ops.length);
    ops.forEach((_, k) => { let s = 0; while (s < cuts.length && k >= cuts[s]) s++; phaseOfOp[k] = s; });

    // The number called s on the stack, or null when no number has the name or two copies differ.
    const num = (vm, s) => {
      let v = null;
      for (let k = vm.sym.length - 1; k >= BASE; k--) {
        if (vm.sym[k] !== s || typeof vm.stack[k] !== "bigint") continue;
        if (v !== null && v !== Number(vm.stack[k])) return null;
        v = Number(vm.stack[k]);
      }
      return v;
    };

    return {
      BASE, CELL0, END, UP, part, phaseOfOp,
      phases: ["Setup", "Table", "Copy", "Pad", "Scan", "Print"],
      init(vm) {
        vm.aux = { phase: 0, b: -1, run: -1, done: 0, pass: -1, pre: 0, up: 0, n: 0, start: 0, i: 0, seen: 0, c: -1,
          v: -1, rs: -1, rc: -1, res: "", ci: -1, cc: -1, cseen: -1, fin: 0 };
      },
      after(vm, op) { const r = rules.get(op); if (r) for (let k = 0; k < r.length; k++) r[k](vm); },

      // The tape cut into segments: [{ f, kind, i, b }], f the frame made by the segment's first
      // command. kind: "setup", "table", "copy" (barcode i), "pad", "pass" (pass i over every run),
      // "print". b is the barcode (part 1) or the line being copied (part 2).
      segments(tape) {
        const segs = [{ f: 0, kind: "setup", i: -1, b: -1 }];
        let b = -1, runs = -1, passes = 0, copies = 0;
        for (let f = 1; f <= tape.length; f++) {
          if (tape.flag[f] & 1) continue;
          const op = tape.op[f];
          if (op === tableOp) { if (part === 1) b++; segs.push({ f, kind: "table", i: b, b }); }
          else if (op === copyOp) { if (part === 2) b = copies; segs.push({ f, kind: "copy", i: copies++, b }); }
          else if (op === padOp) segs.push({ f, kind: "pad", i: b, b });
          else if (op === scanOp) runs++;
          else if (op === passOp) segs.push({ f, kind: "pass", i: passes++, b, r: runs });
          else if (op === printOp) { segs.push({ f, kind: "print", i: -1, b }); break; }
        }
        return segs;
      },

      // Where the program stands, and the scan values that sit on the stack under their names.
      state(vm) {
        return Object.assign({ have: { n: num(vm, "n"), start: num(vm, "start"), I: num(vm, "I"), S: num(vm, "S"), c: num(vm, "c"),
          T: num(vm, "T"), L: num(vm, "L") } }, vm.aux);
      },

      // One short line on what a named value means.
      explain(nm, v) {
        if (nm === "junk") return "left over from the stone setup";
        if (nm === "exit") return "a bool the shift east of stone P uses up";
        if (Array.isArray(v)) return nm === "A" ? "A[0] = 1, the color table, the cells, then a cell of 8 past the end for each cell" : "";
        if (typeof v === "boolean") {
          if (nm === "more") return v ? "go around again" : "leave the loop";
          if (nm === "fits") return v ? "the cell fits the class" : "the cell clashes with the class's color";
          if (nm === "end") return v ? "the class ends" : "the class goes on";
          return "";
        }
        if (typeof v !== "bigint") return "";
        const n = Number(v);
        const color = (s) => (s >= 1 && (s - 1) % 7 === 0 && s <= 43 ? COLOR_NAMES[(s - 1) / 7] : "");
        switch (nm) {
          case "T": return "sum of the fewest instructions so far";
          case "B": return `minus the barcodes still to read: ${-n}`;
          case "L": return part === 2 ? "cells of the document read so far" : "cells in the barcode";
          case "m": return "cells in this line of the document";
          case "k": return `minus the cells still to go: ${-n}`;
          case "n": return "instructions tried";
          case "start": return "the class under test: cells start, start + n, ...";
          case "I": case "Inew": return `index in A of the cell: cell ${n - CELL0}`;
          case "S": case "S1": return color(n) ? `7 * seen + 1; seen is ${color(n)}` : "7 * seen + 1";
          case "c": return n === END ? "8, past the last cell" : `the cell: ${COLOR_NAMES[n] || n}`;
          case "v": return n ? "the S after the cell" : "0: the cell clashes with seen";
        }
        return "";
      },
    };
  }

  Object.assign(S, { day4Lens, day4Parse: parse, day4Shape: shape, day4Plain: plain, day4Table: table, day4Scan: scan,
    day4Fewest: fewest, day4Expected: expected, DAY4_SYMBOLS: SYMBOLS, DAY4_COLOR_NAMES: COLOR_NAMES });
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
