// The Day 11 lens: what each stack value is called, where the ring of pairs sits while a turn is
// under way, and what the stack held after each instruction. Every rule hangs on a comment that
// gen.py writes on a program line of solution_comments.stn or solution2_comments.stn.
(function (root) {
  "use strict";
  const S = root.Stones || (root.Stones = typeof require !== "undefined" ? require("./stones.js") : {});
  const BASE = 3;   // the three setup values at the bottom of the stack

  // ---- the puzzle text and the rule in Day-11/Python/solution.py ------------------------------

  // One instruction per puzzle line, as the four numbers shape.awk prints:
  // acc = sign * acc + add if side * acc < limit.
  function parse(lines) {
    return lines.filter((l) => l.trim() !== "").map((line) => {
      const text = line.trim(), w = text.split(/\s+/);
      const bad = () => { throw new Error(`not a Day 11 instruction: "${text}"`); };
      const int = (s) => (/^-?\d+$/.test(s) ? BigInt(s) : bad());
      if ((w.length !== 5 && w.length !== 9) || w[0] !== "acc" || w[1] !== "=") bad();
      let sign, add, side = 0n, limit = 1n;
      if (w[2] === "acc" && w[3] === "+") { sign = 1n; add = int(w[4]); }
      else if (w[3] === "-" && w[4] === "acc") { sign = -1n; add = int(w[2]); }
      else bad();
      if (w.length === 9) {
        if (w[5] !== "if" || w[6] !== "acc" || (w[7] !== "<" && w[7] !== ">")) bad();
        side = w[7] === "<" ? 1n : -1n;
        limit = side * int(w[8]);
      }
      return { text, sign, add, side, limit };
    });
  }
  // The input lines a stones program reads: four per instruction, then the end marker 0.
  const shape = (instrs) => instrs.flatMap((q) => [q.sign, q.add, q.side, q.limit].map(String)).concat(["0"]);
  // The lowest acc above an instruction's cut.
  const cutOf = (q) => q.side * q.limit + (1n - q.side) / 2n;
  // The last turn of part 2 cuts just above the item number. Its sign is the end marker 0, so a
  // pair below the cut becomes 0 0 once the turn has counted it.
  const countTurn = (item) => ({ sign: 0n, add: 0n, side: 1n, limit: item + 1n });

  // One instruction applied to every pair [d, p] of a ring. c: starting values that reach the acc
  // below the cut.
  function turn(ring, q) {
    const shift = q.add + (1n - q.sign) / 2n;
    let bal = 0n;
    const out = ring.map(([d, p]) => {
      if (q.side * p < q.limit) { bal += d; return [q.sign * d, q.sign * p + shift]; }
      bal -= d;
      return [d, p];
    });
    return { ring: out, c: 1n + q.side * bal / 2n };
  }

  // accs[k]: acc after k instructions, from the item number. ran[k]: whether instruction k ran.
  // rings[k]: the pairs after k instructions, in the order the stones program keeps them on the
  // stack: `zeros` pairs of zeros first, and no new pair when no starting value reaches the cut.
  // count: starting values that end at the item number.
  function plain(instrs, item, zeros) {
    const accs = [item], ran = [];
    for (const q of instrs) {
      const a = accs[accs.length - 1], go = q.side * a < q.limit;
      ran.push(go);
      accs.push(go ? q.sign * a + q.add : a);
    }
    let ring = [];
    for (let k = 0; k < zeros; k++) ring.push([0n, 0n]);
    const rings = [ring];
    for (const q of instrs) {
      const t = turn(ring, q), dA = q.side * t.c;
      ring = t.ring;
      if (dA !== 0n) {
        const cut = cutOf(q);
        ring = ring.concat([[dA, cut], [-q.sign * dA, q.sign * cut + q.add + (1n - q.sign) / 2n]]);
      }
      rings.push(ring);
    }
    return { accs, ran, rings, count: turn(ring, countTurn(item)).c };
  }

  // The steps of a ring, lowest acc first: pairs with the same p merged, d = 0 left out. base is
  // the count below the lowest step; each step adds its d to the count from its p up.
  function profile(pairs) {
    const m = new Map();
    let sum = 0n;
    for (const [d, p] of pairs) { m.set(p, (m.get(p) || 0n) + d); sum += d; }
    const steps = [...m].filter((e) => e[1] !== 0n).map(([p, d]) => ({ p, d }))
      .sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0));
    return { base: 1n - sum / 2n, steps };
  }
  function countAt(prof, acc) {
    let c = prof.base;
    for (const s of prof.steps) { if (s.p > acc) break; c += s.d; }
    return c;
  }
  // Stretches of acc with one count: [{ from, to, count }], from null below the lowest step and
  // to null above the highest.
  function runs(prof) {
    const out = [];
    let c = prof.base, from = null;
    for (const s of prof.steps) { out.push({ from, to: s.p - 1n, count: c }); c += s.d; from = s.p; }
    out.push({ from, to: null, count: c });
    return out;
  }

  // ---- the lens ------------------------------------------------------------------------------

  function day11Lens(program) {
    const { ops, notes, lineOps, blocks } = program;
    const find = (test) => notes.map((_, k) => k).filter((k) => lineOps[k][0] >= 0 &&
      (typeof test === "string" ? notes[k] === test : test.test(notes[k])));
    const need = (test) => {
      const r = find(test);
      if (!r.length) throw new Error(`the Day 11 lens needs a program line with the comment "${test}"`);
      return r;
    };
    const rules = new Map();
    const on = (op, fn) => { if (!rules.has(op)) rules.set(op, []); rules.get(op).push(fn); };
    const atEnd = (test, fn) => need(test).forEach((k) => on(lineOps[k][1], fn));
    const codeOps = (k, code) => {
      const out = [];
      for (let i = lineOps[k][0]; i <= lineOps[k][1]; i++) if (ops[i].code === code) out.push(i);
      return out;
    };
    // atRoll(test, n, fn): after the nth roll on the line.
    const atRoll = (test, n, fn) => need(test).forEach((k) => {
      const r = codeOps(k, "roll");
      if (r.length < n) throw new Error(`the Day 11 lens expected ${n} rolls on the line "${notes[k]}"`);
      on(r[n - 1], fn);
    });
    // name("a", "b"): the top value is b and the value under it is a.
    const name = (...names) => (vm) => {
      const n = vm.sym.length - names.length;
      names.forEach((s, k) => { vm.sym[n + k] = s; });
    };
    const at = (vm, depth, s) => { vm.sym[vm.sym.length - 1 - depth] = s; };
    // inputs(test, names): the values the line reads, in order.
    const inputs = (test, names) => need(test).forEach((k) => {
      const r = codeOps(k, "input");
      if (r.length !== names.length) throw new Error(`the Day 11 lens expected ${names.length} reads on the line "${notes[k]}"`);
      r.forEach((op, i) => on(op, name(names[i])));
    });
    const numberIn = (test) => BigInt(test.exec(notes[need(test)[0]])[1]);

    const part = find("each pair").length ? 2 : 1;
    const item = numberIn(part === 2 ? /^end of the list: count the starting values that reach (\d+)$/ : /^acc = (\d+), the item number$/);
    const rec = { accs: [], ran: [], raw: [] };   // what the stack held after each instruction

    ["stone G to column 11; junk bool", "stone O 4 columns west", "stone O to column 1; junk array"]
      .forEach((n) => atEnd(n, name("junk")));
    inputs("read sign; is sign 0, the end marker?", ["sign"]);
    atEnd("flag 1: more to read", name("flag"));

    let zeros = 0;
    if (part === 1) {
      atEnd(/^acc = \d+, the item number$/, (vm) => { name("acc")(vm); rec.accs[0] = vm.stack[vm.stack.length - 1]; });
      inputs("acc, new = sign * acc + add", ["add"]);
      atEnd("acc, new = sign * acc + add", name("acc", "new"));
      inputs("new, acc, is limit above side * acc?", ["side", "limit"]);
      const keep = (ran) => (vm) => {
        name("acc")(vm);
        rec.ran[vm.aux.done] = ran;
        rec.accs[++vm.aux.done] = vm.stack[vm.stack.length - 1];
      };
      atEnd("keep new", keep(true));
      atEnd("keep acc", keep(false));
      // The branch test runs on every pass; the pass that read the end marker leaves its 0 on top.
      atEnd("end of the list; the 0 stays as the flag", (vm) => {
        if (vm.stack[vm.stack.length - 1] === 0n) { vm.aux.fin = 1; name("flag")(vm); }
      });
    } else {
      // The ring at rest: n pairs d p from stack index BASE up. In a turn the pair in hand works
      // on top, the scalars sink one by one under the next pair, and each finished pair goes back
      // to the bottom. stage: 0 at rest, 1 turning, 2 turned and waiting for the cut's two pairs.
      const pairsAt = (vm) => {
        const out = [];
        for (let k = 0; k < vm.aux.n; k++) out.push([vm.stack[BASE + 2 * k], vm.stack[BASE + 2 * k + 1]]);
        return out;
      };
      zeros = Number(numberIn(/^ring of (\d+) pairs d p of zeros; D = \d+$/));
      atEnd(/^ring of \d+ pairs d p of zeros; D = \d+$/, (vm) => { vm.aux.n = zeros; name("D")(vm); rec.raw[0] = pairsAt(vm); });
      atEnd("k = (6 - D) / 2, minus the number of pairs", name("D", "k"));
      atRoll("k and D go under the top pair", 1, (vm) => { const a = vm.aux; a.stage = 1; a.j = a.sunk = a.back = 0; });
      atEnd("k and D go under the top pair", name("k", "D", "d", "p"));
      atEnd("bal = 0", (vm) => at(vm, 2, "bal"));
      atEnd(/^add = 0, side = 1, limit = \d+$/, name("add", "side", "limit"));
      inputs("read add, side, limit", ["add", "side", "limit"]);
      atEnd("h = (1 - sign) / 2", name("h"));
      atEnd("u = sign * (add + h) goes under limit", (vm) => at(vm, 4, "u"));

      const sunk = (n) => (vm) => { vm.aux.sunk = n; };
      atRoll("t = side * p; side sinks under the next pair", 2, sunk(1));
      atEnd("t = side * p; side sinks under the next pair", name("t"));
      atRoll("limit sinks; is limit above t?", 2, sunk(2));
      atRoll("u sinks; q = p + u", 1, sunk(3));
      atEnd("u sinks; q = p + u", name("q"));
      atRoll("sign sinks", 2, sunk(4));
      atEnd("p = sign * q", name("p"));
      atEnd("p waits under bal; new d = sign * d", name("d"));
      atEnd("bal += d", name("bal"));
      atRoll("u and sign sink", 1, sunk(3));
      atRoll("u and sign sink", 3, sunk(4));
      atEnd("p waits under bal; bal -= d", name("bal"));
      atEnd("bal / 1 moves stone Y back", name("bal"));
      atRoll("bal sinks; d p", 1, sunk(5));
      atRoll("p goes under the ring, D + 1 deep, then d, D deep", 1, (vm) => { vm.aux.back = 1; });
      atRoll("p goes under the ring, D + 1 deep, then d, D deep", 2, (vm) => { vm.aux.back = 2; vm.sym[BASE] = vm.sym[BASE + 1] = null; });
      atRoll("k += 1; D sinks", 3, sunk(6));
      atEnd("k += 1; D sinks", name("k"));
      atEnd("k sinks; a copy stays for the test", (vm) => {   // the next pair is now the pair in hand
        const a = vm.aux;
        a.j++; a.sunk = a.back = 0;
        name("d", "p", "k")(vm);
      });
      atEnd("the top pair goes under the scalars", (vm) => {
        const top = BASE + 2 * vm.aux.n;
        vm.aux.stage = 2;
        vm.sym[top - 2] = vm.sym[top - 1] = null;
      });
      atEnd("c = 1 + side * bal / 2 starting values reach the acc below the cut", name("c"));
      atEnd("flag 0: stop", (vm) => { vm.aux.fin = 1; name("flag")(vm); });
      atEnd("dA = side * c", name("dA"));
      atEnd("drop the scalars; k is 0, so D + k = D", name("D"));
      atEnd("cut = side * limit + (1 - side) / 2, the lowest acc above the cut", name("cut"));
      atEnd("pB = sign * (cut + u)", name("pB"));
      atEnd("dB = 0 - sign * dA; the ring gains dA cut dB pB", name("dA", "cut", "dB", "pB"));
      atEnd("D += 4; k is 0, so D + k = D", (vm) => { vm.aux.n += 2; name(null, null, null, null, "D")(vm); });
      need("flag 1: more to read").forEach((k) => on(lineOps[k][1], (vm) => {
        const a = vm.aux;
        a.stage = 0;
        rec.raw[++a.done] = pairsAt(vm);
      }));
    }

    // The loop that runs once per instruction, and once more for the end marker.
    const loop = blocks.findIndex((b) => b.kind === "loop" && b.parent < 0);
    if (loop < 0) throw new Error("the Day 11 lens needs the loop over the instructions");
    const bodyOp = blocks[loop].begin + 1, afterLoop = blocks[loop].last;
    const phaseOfOp = new Uint8Array(ops.length);
    ops.forEach((_, k) => { phaseOfOp[k] = k < blocks[loop].begin ? 0 : k < afterLoop ? 1 : 2; });
    const named = (vm, s, floor) => {
      for (let k = vm.sym.length - 1; k >= floor; k--) if (vm.sym[k] === s) return k;
      return -1;
    };

    return {
      part, BASE, item, zeros, rec, phaseOfOp,
      phases: ["Setup", "Instructions", "Print"],
      init(vm) { vm.aux = { done: 0, fin: 0, n: 0, stage: 0, j: 0, sunk: 0, back: 0 }; },
      after(vm, op) { const r = rules.get(op); if (r) for (let k = 0; k < r.length; k++) r[k](vm); },

      // The tape cut where each pass of the loop starts: [{ f, kind, i }], f the frame made by the
      // segment's first command. kind: "setup", "pass" (instruction i), "end" (the pass that reads
      // the end marker), "print".
      segments(tape) {
        const segs = [{ f: 0, kind: "setup", i: -1 }];
        let i = 0, printing = false;
        for (let f = 1; f <= tape.length && !printing; f++) {
          if (tape.flag[f] & 1) continue;
          if (tape.op[f] === bodyOp) segs.push({ f, kind: "pass", i: i++ });
          else if (tape.op[f] >= afterLoop) { segs.push({ f, kind: "print", i }); printing = true; }
        }
        for (let k = segs.length - 1; k > 0; k--) if (segs[k].kind === "pass") { segs[k].kind = "end"; break; }
        return segs;
      },

      // Part 1: where acc and the candidate value sit. accIdx is -1 for the one frame in which a
      // new value replaces acc.
      state(vm) {
        let accIdx = -1;
        for (let k = BASE; k < vm.sym.length && accIdx < 0; k++) if (vm.sym[k] === "acc") accIdx = k;
        return { done: vm.aux.done, fin: vm.aux.fin, accIdx, newIdx: named(vm, "new", BASE) };
      },

      // Part 2: every pair of the ring with its stack indices, in the order the ring rests in
      // (index 0 at the bottom). state: "rest", or in a turn "wait", "hand", "done". A value of
      // the pair in hand that is off the stack for a moment has index -1.
      ring(vm) {
        const a = vm.aux, n = a.n, pairs = new Array(n);
        const out = { n, stage: a.stage, j: a.j, done: a.done, fin: a.fin, pairs, hand: -1, floor: BASE + 2 * n };
        const put = (r, iD, iP, state) => {
          pairs[r] = { r, iD, iP, state, d: iD < 0 ? null : vm.stack[iD], p: iP < 0 ? null : vm.stack[iP] };
        };
        if (a.stage !== 1) {
          for (let r = 0; r < n; r++) put(r, BASE + 2 * r, BASE + 2 * r + 1, a.stage ? "done" : "rest");
          return out;
        }
        const inA = a.sunk > 0 ? n - 2 : n - 1, low = BASE + a.back;
        out.floor = low + 2 * inA;
        for (let q = 0; q < n - 1; q++) {
          const idx = q < inA ? low + 2 * q : out.floor + a.sunk;   // the next pair rides above the sunk scalars
          put(q < a.j ? n - a.j + q : q - a.j, idx, idx + 1, q < a.j ? "done" : "wait");
        }
        out.hand = a.j >= n ? n - 1 : n - 1 - a.j;
        if (a.back === 2) put(out.hand, BASE, BASE + 1, "hand");
        else put(out.hand, named(vm, "d", out.floor), a.back === 1 ? BASE : named(vm, "p", out.floor), a.j >= n ? "done" : "hand");
        return out;
      },

      // One short line on what a named value means.
      explain(nm, v) {
        if (typeof v !== "bigint") return nm === "junk" ? "left over from the stone setup" : "";
        switch (nm) {
          case "acc": return part === 1 ? "the accumulator" : "";
          case "new": return "acc if this instruction runs";
          case "sign": return v === 0n ? "end marker" : v === 1n ? "acc + X" : "X - acc";
          case "add": return "X of this instruction";
          case "side": return v === 0n ? "no condition" : v === 1n ? "if acc < Y" : "if acc > Y";
          case "limit": return "runs where side * acc is below this number";
          case "flag": return v === 1n ? "more to read" : "stop";
          case "k": return v === 0n ? "every pair turned" : `${-v} ${v === -1n ? "pair" : "pairs"} left in this turn`;
          case "D": return "roll depth that goes under the whole ring";
          case "bal": return "d of the pairs that moved, minus d of the pairs that stayed";
          case "h": return "(1 - sign) / 2";
          case "u": return "a pair that moves goes to sign * (p + u)";
          case "t": return "side * p, compared with limit";
          case "q": return "p + u";
          case "d": return "step height of the pair in hand";
          case "p": return "acc of the pair in hand";
          case "c": return "starting values that reach the acc below the cut";
          case "dA": case "dB": return "step height of a new pair";
          case "cut": return "lowest acc above the cut";
          case "pB": return "acc that the cut moves to";
        }
        return "";
      },
    };
  }

  Object.assign(S, { day11Lens, day11Parse: parse, day11Shape: shape, day11Plain: plain, day11Turn: turn, day11CountTurn: countTurn,
    day11CutOf: cutOf, day11Profile: profile, day11CountAt: countAt, day11Runs: runs });
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
