// The Day 1 lens: which stack values are the counter ring, which word is at the head, what
// each working value is called, and which phase is running. Every rule hangs on a comment
// that gen.py writes on a program line of solution_comments.stn or solution2_comments.stn.
(function (root) {
  "use strict";
  const S = root.Stones || (root.Stones = typeof require !== "undefined" ? require("./stones.js") : {});
  const RING = 200, SLOTS = 5, IDS = 1000, BASE = 3;   // BASE: the three setup values under the ring
  const SLOT = 4096n, SHIFT = 1024n;

  // The five 12-bit counters packed in one ring word, slot 0 first.
  function counters(v) {
    if (typeof v !== "bigint" || v < 0n) return null;
    const out = [];
    for (let j = 0; j < SLOTS; j++) { out.push(Number(v % SLOT)); v /= SLOT; }
    return v === 0n ? out : null;
  }

  // Counts of the IDs 0..999 among the first `lines` input lines.
  function tally(input, lines) {
    const t = new Uint16Array(IDS);
    for (let k = 0; k < lines && k < input.length; k++) {
      const x = Number(input[k]);
      if (Number.isInteger(x) && x >= 0 && x < IDS) t[x]++;
    }
    return t;
  }

  // The answer by the rule in Day-01/Python/solution.py, or null with under three distinct IDs.
  function expected(input, part) {
    const t = tally(input, input.length), keys = [];
    for (let x = 0; x < IDS; x++) if (t[x]) keys.push((part === 2 ? 4096 - t[x] : t[x]) * 1024 + x);
    if (keys.length < 3) return null;
    keys.sort((a, b) => b - a);
    const ids = keys.slice(0, 3).map((k) => k % 1024);
    return { ids, counts: ids.map((x) => t[x]), product: ids[0] * ids[1] * ids[2] };
  }

  function day01Lens(program) {
    const { ops, notes, lineOps } = program;
    const find = (test) => notes.map((_, k) => k).filter((k) => lineOps[k][0] >= 0 &&
      (typeof test === "string" ? notes[k] === test : test.test(notes[k])));
    const need = (test) => {
      const r = find(test);
      if (!r.length) throw new Error(`the Day 1 lens needs a program line with the comment "${test}"`);
      return r;
    };
    const rules = new Map();
    const on = (op, fn) => { if (!rules.has(op)) rules.set(op, []); rules.get(op).push(fn); };
    const atEnd = (test, fn) => need(test).forEach((k) => on(lineOps[k][1], fn));
    const atFirstRoll = (test, fn) => need(test).forEach((k) => {
      for (let i = lineOps[k][0]; i <= lineOps[k][1]; i++) if (ops[i].code === "roll") { on(i, fn); return; }
      throw new Error(`the Day 1 lens expected a roll on the line "${notes[k]}"`);
    });
    // name("a", "b"): the top value is b and the value under it is a.
    const name = (...names) => (vm) => {
      const n = vm.sym.length - names.length;
      names.forEach((s, k) => { vm.sym[n + k] = s; });
    };
    const at = (vm, depth, s) => { vm.sym[vm.sym.length - 1 - depth] = s; };
    const part = find("c = 4096 - c ranks rare IDs first").length ? 2 : 1;

    // Names. A name rides along when a value is rolled, swapped or copied.
    ["stone G to column 11; junk bool", "stone O 4 columns west", "stone O to column 1; junk array"]
      .forEach((n) => atEnd(n, name("junk")));
    atEnd("first word, k = 1", name("k"));
    atEnd("k += 1", name("k"));
    atEnd("p = 0, label of the word on top", name("p"));
    ops.forEach((o, k) => { if (o.code === "input") on(k, name("x")); });
    atEnd("x = 1000: spin to word 0, count nothing", name("x"));
    atEnd("w = x / 5", name("w"));
    atEnd("t = p - w, keep x", name("t"));
    atEnd("t -= 200", name("t"));
    atEnd("t += 1", name("t"));
    atEnd("j = x % 5", name("j"));
    atEnd("pow = 1", name("pow", "j"));
    atEnd("pow *= 4096", name("pow", "j"));
    atEnd("p = x / 5; minus 0 moves stone Y back", name("p"));
    atEnd("id = 0; best 3 so far A = B = C = 0", name("A", "B", "C", "id"));
    atEnd(/^rest, count of slot \d$/, name("rest", "c"));
    if (part === 2) atEnd("c = 4096 - c ranks rare IDs first", name("c"));
    atEnd("id+1 rest A B C y, y = c * 1024 + id", name("y"));
    atEnd("A B C, sorted", name("A", "B", "C"));
    atEnd("A B C id+1 rest", name("id", "rest"));
    atEnd("product of the 3 IDs", name("product"));

    // The ring: aux.n words from stack index BASE up, bottom label aux.bottom, labels falling by 1 per step up.
    // aux.out, head word off the ring: 1 lifted for a spin, 2 lifted for an add, 3 being unpacked, 4 a new word coming in.
    need("first word, k = 1").forEach((k) => on(lineOps[k][0], (vm) => { vm.aux.n = 1; }));
    atFirstRoll("new word under k", (vm) => { vm.aux.n--; vm.aux.out = 4; });
    atEnd("new word under k", (vm) => { vm.aux.n += 2; vm.aux.out = 0; name("k")(vm); });
    atFirstRoll("word to top", (vm) => { vm.aux.n--; vm.aux.out = 1; at(vm, 1, "word"); });
    atEnd("bury it under the ring", (vm) => {
      vm.aux.n++; vm.aux.out = 0; vm.aux.bottom = (vm.aux.bottom + 1) % RING; vm.sym[BASE] = null;
    });
    atFirstRoll("word += pow", (vm) => { vm.aux.n--; vm.aux.out = 2; at(vm, 1, "word"); });
    atEnd("word += pow", (vm) => { vm.aux.n++; vm.aux.out = 0; at(vm, 1, null); });
    atFirstRoll("A B C id word", (vm) => { vm.aux.n--; vm.aux.out = 3; at(vm, 3, "word"); });
    atEnd("drop the empty rest", (vm) => { vm.aux.out = 0; });

    // Phases, by the op each one starts on.
    const firstOp = (test) => lineOps[need(test)[0]][0];
    const starts = [0, firstOp("first word, k = 1"), lineOps[need("each input line x")[0] - 1][0],
      firstOp("id = 0; best 3 so far A = B = C = 0"), firstOp("drop id")];
    const phaseOfOp = new Uint8Array(ops.length);
    ops.forEach((_, k) => { let p = 0; while (p + 1 < starts.length && starts[p + 1] <= k) p++; phaseOfOp[k] = p; });

    const wrap = (x) => ((x % RING) + RING) % RING;
    const lens = {
      part, RING, SLOTS, IDS, BASE, phaseOfOp, counters,
      phases: [
        { name: "Setup", sub: "stones to their lanes" },
        { name: "Build ring", sub: "200 zero words" },
        { name: "Count", sub: "one input line per pass" },
        { name: "Rank", sub: "best three keys" },
        { name: "Print", sub: "product of three IDs" },
      ],
      names: ["k", "p", "x", "w", "t", "j", "pow", "id", "rest", "c", "y", "A", "B", "C", "product"],
      init(vm) { vm.aux = { n: 0, bottom: RING - 1, out: 0 }; },
      after(vm, op) { const r = rules.get(op); if (r) for (let k = 0; k < r.length; k++) r[k](vm); },

      // head: label of the top ring word, or of the word off the ring when out is nonzero.
      // outIdx: stack index of that lifted word while a value named "word" exists, else -1.
      ring(vm) {
        const a = vm.aux, n = a.n, top = wrap(a.bottom - (n - 1));
        let outIdx = -1;
        if (a.out) {
          for (let k = vm.sym.length - 1; k >= Math.max(BASE + n, vm.sym.length - 12); k--) {
            if (vm.sym[k] === "word") { outIdx = k; break; }
          }
        }
        return { n, base: BASE, bottom: a.bottom, out: a.out, top, head: a.out ? wrap(top - 1) : top, outIdx };
      },
      label(r, i) { return wrap(r.bottom - i); },   // i: 0 for the bottom ring word

      // Ring words by label: values[label] is a BigInt, or undefined where no word exists.
      words(vm) {
        const r = this.ring(vm), values = new Array(RING);
        for (let i = 0; i < r.n; i++) values[wrap(r.bottom - i)] = vm.stack[BASE + i];
        if (r.outIdx >= 0) values[r.head] = vm.stack[r.outIdx];
        return { r, values };
      },

      // Every counter on the ring against a plain count of the input lines read: "lock" equal,
      // "hand" equal once the newest line (read, not yet added) is left out, else "mismatch".
      recount(vm, all, older) {
        const { r, values } = this.words(vm);
        all = all || tally(vm.input, vm.inPos);
        older = older || tally(vm.input, vm.inPos - 1);
        let okAll = true, okOlder = true, words = 0;
        for (let w = 0; w < RING; w++) {
          if (values[w] === undefined) continue;
          const c = counters(values[w]);
          words++;
          for (let j = 0; j < SLOTS; j++) {
            if (!c || c[j] !== all[w * SLOTS + j]) okAll = false;
            if (!c || c[j] !== older[w * SLOTS + j]) okOlder = false;
          }
        }
        return { words, state: okAll ? "lock" : okOlder ? "hand" : "mismatch", ring: r };
      },

      // A key packs a count and an ID: count * 1024 + ID (part 2 stores 4096 - count).
      key(v) {
        if (typeof v !== "bigint" || v <= 0n) return null;
        const n = Number(v / SHIFT);
        return { id: Number(v % SHIFT), count: part === 2 && n > 0 ? 4096 - n : n };
      },

      // One short line on what a named value means.
      explain(nm, v) {
        if (typeof v !== "bigint") return "";
        const n = Number(v);
        switch (nm) {
          case "k": return "words built so far";
          case "p": return n >= RING ? "past the last word" : `head word, IDs ${n * 5} to ${n * 5 + 4}`;
          case "x": return n < 0 ? "end marker" : n >= IDS ? "stands for the end marker" : "input ID";
          case "w": return n >= RING ? "word 0, after a full turn" : `word for x, IDs ${n * 5} to ${n * 5 + 4}`;
          case "t": return n === 0 ? "no spins left" : `${-n} ${n === -1 ? "spin" : "spins"} left`;
          case "j": return "slot of x in its word";
          case "pow": return "adds 1 to that slot";
          case "id": return "ID being unpacked";
          case "rest": return "slots still packed";
          case "c": return part === 2 ? "count, or 4096 - count" : "count of that ID";
          case "y": case "A": case "B": case "C": {
            const k = this.key(v);
            return k ? `ID ${k.id}, seen ${k.count}` : "empty";
          }
          case "product": return "the answer";
        }
        return "";
      },
    };
    return lens;
  }

  Object.assign(S, { day01Lens, day01Expected: expected, day01Tally: tally, day01Counters: counters });
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
