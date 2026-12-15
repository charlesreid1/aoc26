// The Day 2 lens: what each stack value is called, and the robot's waypoint after each color.
// Every rule hangs on a comment that gen.py writes on a program line of solution_comments.stn
// (part 1) or solution2_comments.stn (part 2).
(function (root) {
  "use strict";
  const S = root.Stones || (root.Stones = typeof require !== "undefined" ? require("./stones.js") : {});
  const BASE = 3;   // the three setup values at the bottom of the stack
  const LETTERS = "roygbv";
  const COLOR_NAMES = ["red", "orange", "yellow", "green", "blue", "violet"];

  // ---- the puzzle text and the rules in Day-02/Python ---------------------------------------

  // One color per letter, as the numbers shape.awk prints: r is 0 to v is 5. Spaces and line
  // breaks are skipped.
  function parse(lines) {
    const out = [];
    for (const ch of lines.join("\n")) {
      if (/\s/.test(ch)) continue;
      const k = LETTERS.indexOf(ch);
      if (k < 0) throw new Error(`not a Day 2 color: "${ch}"`);
      out.push(k);
    }
    return out;
  }
  // The input lines a stones program reads: one number per color, then the end marker -1.
  const shape = (colors) => colors.map(String).concat(["-1"]);
  // Day-02/Python/solution_stones.py: the next waypoint of color c after waypoint p.
  const next = (p, c) => c + 6 * Math.floor((p + 6 - c) / 6);

  // ps[k]: the robot's waypoint after k colors, which is also the distance so far.
  function plain(colors) {
    const ps = [0];
    for (const c of colors) ps.push(next(ps[ps.length - 1], c));
    return { ps, distance: ps[ps.length - 1] };
  }
  // Day-02/Python/solution.py: the sum of the steps to each next waypoint.
  function distance(colors) {
    let total = 0, here = 0;
    for (const c of colors) { total += ((((c - here - 1) % 6) + 6) % 6) + 1; here = c; }
    return total;
  }
  // Day-02/Python/solution2.py: the colors in the greedy order r, v, b, g, y, o.
  const rearrange = (colors) => colors.slice().sort((a, b) => ((6 - a) % 6) - ((6 - b) % 6));
  // The rearranged program's waypoints from waypoint 0, one hop per color.
  function path2(colors) {
    const ps = [0];
    for (const c of rearrange(colors)) ps.push(next(ps[ps.length - 1], c));
    return ps;
  }
  // Day-02/Python/solution_bare.py: ks[i] is the lowest color above 0 in the first i colors, 6 while
  // every color is red, and ps[i] = 6 * i - 6 + ks[i] is where the rearranged first i colors end.
  function plain2(colors) {
    const ks = [6], ps = [0];
    colors.forEach((c, i) => {
      const k = c > 0 && c < ks[i] ? c : ks[i];
      ks.push(k);
      ps.push(6 * (i + 1) - 6 + k);
    });
    return { ks, ps, distance: ps[ps.length - 1] };
  }

  // ---- the lens ------------------------------------------------------------------------------

  function day2Lens(program) {
    const { ops, notes, lineOps, blocks } = program;
    const need = (note) => {
      const r = notes.map((_, k) => k).filter((k) => lineOps[k][0] >= 0 && notes[k] === note);
      if (!r.length) throw new Error(`the Day 2 lens needs a program line with the comment "${note}"`);
      return r;
    };
    const rules = new Map();
    const on = (op, fn) => { if (!rules.has(op)) rules.set(op, []); rules.get(op).push(fn); };
    const atEnd = (note, fn) => need(note).forEach((k) => on(lineOps[k][1], fn));
    // atCode(note, code, fn): after each command of that opcode on the line.
    const atCode = (note, code, fn) => need(note).forEach((k) => {
      let hit = 0;
      for (let i = lineOps[k][0]; i <= lineOps[k][1]; i++) if (ops[i].code === code) { on(i, fn); hit++; }
      if (!hit) throw new Error(`the Day 2 lens expected a ${code} on the line "${note}"`);
    });
    // name("a", "b"): the top value is b and the value under it is a.
    const name = (...names) => (vm) => {
      const n = vm.sym.length - names.length;
      names.forEach((s, k) => { vm.sym[n + k] = s; });
    };
    const top = (vm) => vm.stack[vm.stack.length - 1];
    const has = (note) => notes.some((n, k) => lineOps[k][0] >= 0 && n === note);
    const SETUP2 = "n = 0 colors so far; k = 6, the lowest color number above 0 so far";
    const part = has(SETUP2) ? 2 : 1;
    const rec = { ps: [], ks: [] };   // part 1: the robot's waypoint after each color; part 2: k after each color

    ["stone G to column 11; junk bool", "stone O 4 columns west", "stone O to column 1; junk array"]
      .forEach((n) => atEnd(n, name("junk")));
    atCode("read c; is c at least 0?", "input", name("c"));
    atCode("read c", "input", name("c"));
    if (part === 1) {
      atEnd("p = 0, the robot's waypoint and the distance so far", (vm) => { name("p")(vm); rec.ps[0] = Number(top(vm)); });
      atEnd("read c; is c at least 0?", name("c", "more"));
      atEnd("c, x = p + 6 - c", (vm) => { name("c", "x")(vm); vm.aux.x = Number(top(vm)); });
      atCode("p = c + 6 * (x / 6), the next waypoint of color c", "div", (vm) => { name("row")(vm); vm.aux.row = Number(top(vm)); });
      atEnd("p = c + 6 * (x / 6), the next waypoint of color c", (vm) => {
        name("p")(vm);
        vm.aux.x = vm.aux.row = -1;
        rec.ps[++vm.aux.done] = Number(top(vm));
      });
      atEnd("continue?", name("c", "more"));
      atEnd("drop the end marker", (vm) => { name("p")(vm); vm.aux.fin = 1; });
    } else {
      atEnd(SETUP2, (vm) => { name("n", "k")(vm); rec.ks[0] = Number(top(vm)); });
      atEnd("read c; is c at least 0?", name("n", "k", "c", "more"));
      atEnd("drop c", (vm) => { vm.aux.kd = 1; });
      atEnd("k = c", (vm) => { name("k")(vm); vm.aux.kd = 1; });
      atEnd("n += 1", (vm) => {
        name("n", "k")(vm);
        vm.aux.kd = 0;
        rec.ks[++vm.aux.done] = Number(top(vm));
      });
      atEnd("continue?", name("n", "k", "c", "more"));
      atEnd("drop the end marker", (vm) => { name("n", "k")(vm); vm.aux.fin = 1; });
      atEnd("minus 6, the distance", name("dist"));
    }

    // The loop that runs once per color.
    const loop = blocks.findIndex((b) => b.kind === "loop" && b.parent < 0);
    if (loop < 0) throw new Error("the Day 2 lens needs the loop over the colors");
    const bodyOp = blocks[loop].begin + 1, afterLoop = blocks[loop].last;
    const phaseOfOp = new Uint8Array(ops.length);
    ops.forEach((_, k) => { phaseOfOp[k] = k < blocks[loop].begin ? 0 : k < afterLoop ? 1 : 2; });
    const named = (vm, s) => {
      for (let k = vm.sym.length - 1; k >= BASE; k--) if (vm.sym[k] === s) return k;
      return -1;
    };

    return {
      BASE, part, rec, phaseOfOp,
      phases: ["Setup", "Colors", "Print"],
      init(vm) { vm.aux = { done: 0, fin: 0, x: -1, row: -1, kd: 0 }; },
      after(vm, op) { const r = rules.get(op); if (r) for (let k = 0; k < r.length; k++) r[k](vm); },

      // The tape cut where each pass of the loop starts: [{ f, kind, i }], f the frame made by the
      // segment's first command. kind: "setup", "pass" (color i), "print".
      segments(tape) {
        const segs = [{ f: 0, kind: "setup", i: -1 }];
        let i = 0;
        for (let f = 1; f <= tape.length; f++) {
          if (tape.flag[f] & 1) continue;
          if (tape.op[f] === bodyOp) segs.push({ f, kind: "pass", i: i++ });
          else if (tape.op[f] >= afterLoop) { segs.push({ f, kind: "print", i }); break; }
        }
        return segs;
      },

      // Where p, c, x and row sit (part 1), or n, k and c (part 2). pIdx is -1 while the new p is
      // being built from c and x. kd is 1 from the moment a pass settles k until n += 1.
      state(vm) {
        const a = vm.aux;
        return { done: a.done, fin: a.fin, x: a.x, row: a.row, kd: a.kd,
          pIdx: named(vm, "p"), cIdx: named(vm, "c"), xIdx: named(vm, "x"), nIdx: named(vm, "n"), kIdx: named(vm, "k") };
      },

      // One short line on what a named value means.
      explain(nm, v) {
        if (nm === "junk") return "left over from the stone setup";
        if (typeof v === "boolean") return nm === "more" ? (v ? "c is a color: go around again" : "c is the end marker: leave the loop") : "";
        if (typeof v !== "bigint") return "";
        const n = Number(v);
        switch (nm) {
          case "p": return "the robot's waypoint, also the distance so far";
          case "c": return n < 0 ? "the end marker" : `color ${LETTERS[n]}, ${COLOR_NAMES[n]}`;
          case "x": return "p + 6 - c, in the row of the next waypoint of color c";
          case "row": return `x / 6: the next waypoint of color c is in row ${n}`;
          case "n": return "colors counted so far";
          case "k": return n === 6 ? "6: every color so far is red" : `color ${LETTERS[n]}, the lowest color number above 0 so far`;
          case "dist": return "6 * n - 6 + k, the distance of the rearranged program";
        }
        return "";
      },
    };
  }

  Object.assign(S, { day2Lens, day2Parse: parse, day2Shape: shape, day2Next: next, day2Plain: plain, day2Distance: distance,
    day2Rearrange: rearrange, day2Plain2: plain2, day2Path2: path2, day2Distance2: (colors) => distance(rearrange(colors)),
    DAY2_LETTERS: LETTERS, DAY2_COLOR_NAMES: COLOR_NAMES });
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
