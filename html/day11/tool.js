#!/usr/bin/env node
// Helper for the Day 11 glass-box viewer.
//
//   node tool.js embed            report whether data.js matches the files it embeds
//   node tool.js embed --write    rewrite data.js
//   node tool.js larger [--lines N]
//                                 report the larger program that N instructions give (default 60)
//   node tool.js larger [--lines N] --write
//                                 write that program to Day-11/larger-input
//   node tool.js check            data.js is current, the port passes its own tests
//   node tool.js check --stones /path/to/stones [--deep]
//                                 also compare every frame with the Rust interpreter:
//                                 commands and field, and with --deep the whole stack
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process"), readline = require("readline");
const S = require("./stones.js");
require("./tape.js");
require("./lens.js");

const HERE = __dirname, DAY_DIR = path.join(HERE, "..", "..", "Day-11"), STONES_DIR = path.join(DAY_DIR, "Stones");
const ITEM = 2026n;   // item number of the official North Pole hard copy of pi
const TAPES = [
  { id: "part1", part: 1, file: "solution_comments.stn", plain: "solution.stn", title: "Part 1", sub: `location of item ${ITEM}` },
  { id: "part2", part: 2, file: "solution2_comments.stn", plain: "solution2.stn", title: "Part 2", sub: `starting values that end at ${ITEM}` },
];
const INPUTS = [
  { id: "example", file: "example", title: "Example" },
  { id: "larger", file: "larger-input", title: "Larger input" },
];
const read = (p) => fs.readFileSync(p, "utf8");
const textLines = (text) => text.split("\n").filter((l) => l.trim() !== "");
const EMBEDS = INPUTS.map((i) => i.file).map((f) => "Day-11/" + f)
  .concat(TAPES.map((t) => "Day-11/Stones/" + t.file));

// ---- embed ----------------------------------------------------------------------------------

function dataText() {
  const data = {
    inputs: Object.fromEntries(INPUTS.map((i) => [i.id, textLines(read(path.join(DAY_DIR, i.file)))])),
    tapes: TAPES.map((t) => ({ id: t.id, part: t.part, file: t.file, title: t.title, sub: t.sub,
      lines: read(path.join(STONES_DIR, t.file)).split("\n") })),
  };
  return "// Written by \"node tool.js embed --write\" from these files. Edit them, then run the command again.\n" +
    EMBEDS.map((f) => "//   " + f + "\n").join("") +
    "(function (root) {\n  const S = root.Stones || (root.Stones = {});\n  S.DATA = " +
    JSON.stringify(data, null, 1).replace(/\n/g, "\n  ") +
    ";\n  if (typeof module !== \"undefined\") module.exports = S;\n})(typeof globalThis !== \"undefined\" ? globalThis : this);\n";
}
const DATA_PATH = path.join(HERE, "data.js");
const dataCurrent = () => fs.existsSync(DATA_PATH) && read(DATA_PATH) === dataText();

function embed(write) {
  if (dataCurrent()) { console.log("data.js is current."); return; }
  if (!write) { console.log("data.js is out of date. Run: node tool.js embed --write"); return; }
  fs.writeFileSync(DATA_PATH, dataText());
  console.log("wrote " + DATA_PATH);
}

// ---- larger input -----------------------------------------------------------------------------

// A seeded program of n instructions, with the six kinds of line in the proportions of the puzzle
// input. Every condition tests a number near the acc that the item number has reached, a mirror
// with a condition folds the line close to that number, and the last line slides the tallest
// count onto the item number.
function largerLines(n) {
  let seed = 20261211;
  const next = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rand = (k) => Math.floor(next() * k);
  const pm = (v) => (rand(2) ? v : -v);
  const lines = [];
  let a = Number(ITEM);
  const step = (text) => {
    lines.push(text);
    const q = S.day11Parse([text])[0];
    if (q.side * BigInt(a) < q.limit) a = Number(q.sign * BigInt(a) + q.add);
  };
  for (let i = 0; i < n - 1; i++) {
    const r = rand(167);
    const kind = r < 40 ? "add" : r < 79 ? "neg" : r < 109 ? "add>" : r < 137 ? "add<" : r < 156 ? "neg<" : "neg>";
    if (kind === "add") { step(`acc = acc + ${pm(20 + rand(680))}`); continue; }
    if (kind === "neg") { step(`acc = ${2 * a + rand(1801) - 900} - acc`); continue; }
    const m = rand(100), y = a + pm(m < 45 ? 1 + rand(12) : m < 80 ? 13 + rand(138) : 151 + rand(1050)), cmp = kind.slice(-1);
    if (kind.startsWith("add")) step(`acc = acc + ${pm(rand(100) < 60 ? 1 + rand(12) : 13 + rand(588))} if acc ${cmp} ${y}`);
    else step(`acc = ${2 * y + rand(13) - 6} - acc if acc ${cmp} ${y}`);
  }
  const instrs = S.day11Parse(lines);
  let best = null;
  for (const run of S.day11Runs(S.day11Profile(S.day11Plain(instrs, ITEM, 0).rings[instrs.length]))) {
    if (run.from !== null && run.to !== null && (!best || run.count > best.count)) best = run;
  }
  lines.push(`acc = acc + ${best ? ITEM - best.from : 0}`);
  return lines;
}

function larger(args) {
  const at = args.indexOf("--lines"), n = at >= 0 ? Number(args[at + 1]) : 60;
  if (!Number.isInteger(n) || n < 13 || n > 120) { console.log("--lines takes a whole number from 13 to 120."); process.exit(1); }
  const lines = largerLines(n), file = path.join(DAY_DIR, "larger-input");
  const instrs = S.day11Parse(lines), pl = S.day11Plain(instrs, ITEM, 0);
  console.log(`${lines.length} instructions, ${instrs.filter((q) => q.side !== 0n).length} with a condition`);
  console.log(`part 1: item ${ITEM} is at location ${pl.accs[instrs.length]} (${pl.ran.filter(Boolean).length} instructions run)`);
  console.log(`part 2: ${pl.count} starting values end at ${ITEM}`);
  const text = lines.join("\n") + "\n";
  if (fs.existsSync(file) && read(file) === text) { console.log("Day-11/larger-input is current."); return; }
  if (!args.includes("--write")) { console.log("Day-11/larger-input differs. Run: node tool.js larger" + (at >= 0 ? ` --lines ${n}` : "") + " --write"); return; }
  fs.writeFileSync(file, text);
  console.log(`wrote ${file}. Then run: node tool.js embed --write`);
}

// ---- check ----------------------------------------------------------------------------------

let failures = 0;
function ok(cond, what) {
  if (cond) return true;
  failures++;
  console.log("  FAIL: " + what);
  return false;
}

// VM.move against the collision cases in src/field.rs, posed on row 0 of the 12 by 6 field
// (one case runs down column 0). "." is an empty cell; "*" marks a pushed stone's command.
function fieldTests() {
  const L = { r: 1, o: 2, y: 3, g: 4, b: 5, p: 6 };
  const cases = [
    ["red stops at blue", "rb..........", "red right one", "rb..........", []],
    ["orange stops one short of purple", "o.p.........", "orange right two", ".op.........", ["orange right one"]],
    ["green wraps across the left edge", "g...........", "green left", "...........g", ["green left"]],
    ["green pushes yellow left", ".yg.........", "green left", "yg..........", ["yellow left*", "green left"]],
    ["green pushes yellow across the right edge", "..........gy", "green right", "y..........g", ["yellow right*", "green right"]],
    ["orange pushes red twice", "or..........", "orange right two", "..or........", ["red right one*", "red right one*", "orange right two"]],
    ["orange pushes red once, then stops at blue", "or.b........", "orange right two", ".orb........", ["red right one*", "orange right one"]],
    ["orange pushes red across the right edge, then stops at blue", ".b........or", "orange right two", "rb.........o", ["red right one*", "orange right one"]],
    ["purple pushes the other five", ".roygbp.....", "purple left", "roygbp......", ["red left one*", "orange left one*", "yellow left*", "green left*", "blue left*", "purple left"]],
    ["green pushes yellow across the top edge", "yg....", "green up", "g....y", ["yellow up*", "green up"], true],
  ];
  for (const [name, before, cmdText, after, want, vertical] of cases) {
    const vm = new S.VM(S.compile(""), []);
    vm.grid.fill(0);
    const cell = (k) => (vertical ? k * 12 : k);
    const used = new Set();
    [...before].forEach((ch, k) => { if (L[ch]) { vm.grid[cell(k)] = L[ch]; vm.pos[2 * L[ch]] = cell(k) / 12 | 0; vm.pos[2 * L[ch] + 1] = cell(k) % 12; used.add(L[ch]); } });
    for (let c = 1, k = 0; c <= 6; c++) if (!used.has(c)) { const at = 3 * 12 + 3 + k++; vm.grid[at] = c; vm.pos[2 * c] = 3; vm.pos[2 * c + 1] = at % 12; }
    const [color, dir, num] = cmdText.split(" "), cmds = [];
    vm.move(cmds, { color: S.COLORS.indexOf(color), dir: S.DIRS.indexOf(dir), num: num ? S.NUMS.indexOf(num) : 0, side: false });
    const got = cmds.map((c) => S.commandText(c) + (c.side ? "*" : ""));
    const row = [...before].map((_, k) => ".roygbp"[vm.grid[cell(k)]]).join("");
    ok(row === after && got.join(",") === want.join(","), `field rule ${name}: got ${row} [${got}], want ${after} [${want}]`);
  }
  return cases.length;
}

// Small programs where stones collide: a push, a partly blocked move that changes its opcode,
// a fully blocked move, and the purple stone pushing green inside nested ifs.
const COLLISION_PROGRAMS = [
  "red down one red down one yellow left green down yellow left",
  "red down one red down one orange left two orange up two orange left one",
  "red down one red down one red right two red right one green down",
  "red up one green right green right red up one red down one red down one red down one purple up purple up purple right purple right",
];

function rustName(op) {
  const m = { arrStart: "StartArray", arrAppend: "EndArray", arrPush: "PushArray", nth: "NthArray", eq: "Comparison(Equal)",
    gt: "Comparison(LessThan)", lt: "Comparison(GreaterThan)", quine: "Quine", mul: "Math(Multiply)", add: "Math(Add)",
    sub: "Math(Subtract)", div: "Math(Divide)", roll: "Roll", dup: "Dup", drop: "Drop", not: "Not", print: "Print",
    input: "Input", printc: "Printc", swap: "Swap" };
  if (op.code === "num") return `PushNumber(${op.arg})`;
  if (op.code === "bool") return `PushBool(${op.arg})`;
  if (op.code === "jf") return `JumpFalse(${op.arg})`;
  if (op.code === "jmp") return `JumpForward(${op.arg})`;
  if (op.code === "jb") return `JumpBackward(${op.arg})`;
  return m[op.code];
}
const rustValue = (v) => (typeof v === "bigint" ? `Num(${v})` : typeof v === "boolean" ? `Bool(${v})` : "Arr([" + v.map(rustValue).join(", ") + "])");
const FIELD_NAMES = ["__", "Red", "Orange", "Yellow", "Green", "Blue", "Purple"];

// Runs the Rust interpreter with -o -f (and -s when deep) and walks its output beside the port.
async function compareWithRust(bin, programPath, input, deep, label) {
  const program = S.compile(read(programPath));
  const vm = new S.VM(program, input);
  const child = cp.spawn(bin, [deep ? "-s" : "-o", "-f", programPath], { stdio: ["pipe", "pipe", "ignore"] });
  child.stdin.on("error", () => {});
  child.stdin.end(input.join("\n") + "\n");
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  let frames = 0, bad = 0, row = -1, stackAt = -1, printed = "", started = false;
  const fail = (what) => { if (bad++ < 5) { failures++; console.log(`  FAIL: ${label} frame ${frames}: ${what}`); } };
  const endStack = () => {
    if (deep && stackAt >= 0 && stackAt !== vm.stack.length) fail(`stack has ${vm.stack.length} values, Rust printed ${stackAt}`);
    stackAt = -1;
  };
  for await (let line of rl) {
    if (!started) { if (line.startsWith("init")) started = true; continue; }
    if (printed && line.startsWith(printed)) { line = line.slice(printed.length); printed = ""; }
    if (line.startsWith("┌")) { row = 0; continue; }
    if (line.startsWith("└")) { row = -1; continue; }
    if (line.startsWith("│")) {
      if (frames > 0) {
        const cells = line.slice(1).match(/.{10}/g).map((c) => c.trim());
        for (let k = 0; k < 12; k++) if (cells[k] !== FIELD_NAMES[vm.grid[row * 12 + k]]) { fail(`field row ${row} column ${k}: ${FIELD_NAMES[vm.grid[row * 12 + k]]}, Rust has ${cells[k]}`); break; }
      }
      row++;
      continue;
    }
    if (line === "") continue;
    if (/^(Num|Bool|Arr)\(/.test(line)) {
      if (deep) {
        if (stackAt < 0) stackAt = 0;
        const v = vm.stack[stackAt];
        if (v === undefined || rustValue(v) !== line) fail(`stack index ${stackAt}: ${v === undefined ? "nothing" : rustValue(v)}, Rust has ${line}`);
        stackAt++;
      }
      continue;
    }
    if (/^(pushed|blocked|partially blocked) /.test(line)) continue;
    const m = /^\s*(\d+) (.{30}) (.*)$/.exec(line);
    if (!m) { fail(`unexpected Rust output: ${line}`); continue; }
    endStack();
    const before = vm.out.length;
    let r = vm.step();
    while (r && r.blocked) r = vm.step();
    frames++;
    if (!r) { fail("the port stopped before the Rust interpreter"); break; }
    const op = program.ops[r.op];
    const want = `${String(r.op + 1).padStart(4)} ${(r.color === 6 ? rustName(op) : rustName(S.opcode(r.color, r.dir, r.num))).padEnd(30)} ${S.commandText(r)}${r.side ? " (side effect)" : ""}`;
    if (line !== want) fail(`command "${want.trim()}", Rust ran "${line.trim()}"`);
    printed = vm.out.slice(before);
    if (deep) stackAt = 0;
  }
  endStack();
  await new Promise((res) => child.on("close", res));
  let extra = 0;
  for (let r = vm.step(); r; r = vm.step()) if (!r.blocked) extra++;
  ok(extra === 0, `${label}: the port ran ${extra} more commands than the Rust interpreter`);
  if (!bad) console.log(`  ${label}: ${frames} frames match the Rust interpreter (commands, field${deep ? ", stack" : ""})${vm.collisions ? `, collisions: ${vm.collisions}` : ""}`);
  return { frames, collisions: vm.collisions };
}

// shape.awk and the parser in lens.js must print the same numbers.
function shapeCheck(file) {
  const got = S.day11Shape(S.day11Parse(textLines(read(file)))).join("\n") + "\n";
  const want = cp.execFileSync("awk", ["-f", path.join(STONES_DIR, "shape.awk"), file], { encoding: "utf8" });
  ok(got === want, `${path.basename(file)}: lens.js shapes the lines differently from shape.awk`);
}

// Every starting value that could end near the item number, run through the instructions one
// value at a time: the count at each acc within 40 of the item number. null when the search
// would be too wide.
function bruteCounts(instrs, item) {
  let reach = item < 0n ? -item : item;
  for (const q of instrs) reach += q.add < 0n ? -q.add : q.add;
  if (reach > 2000000n) return null;
  const q = instrs.map((x) => ({ sign: Number(x.sign), add: Number(x.add), side: Number(x.side), limit: Number(x.limit) }));
  const lo = Number(item) - 40, counts = new Uint32Array(81), span = Number(reach) + 41;
  for (let s = -span; s <= span; s++) {
    let a = s;
    for (let k = 0; k < q.length; k++) if (q[k].side * a < q[k].limit) a = q[k].sign * a + q[k].add;
    if (a >= lo && a <= lo + 80) counts[a - lo]++;
  }
  return { lo, counts };
}

// The lens against the rule in Day-11/Python/solution.py: at every frame, or at each pass start.
function lensRun(label, t, source, lines, everyFrame) {
  const program = S.compile(source), lens = S.day11Lens(program), instrs = S.day11Parse(lines), input = S.day11Shape(instrs);
  const pl = S.day11Plain(instrs, lens.item, lens.zeros), N = instrs.length;
  const vm = new S.VM(program, input, lens.after);
  lens.init(vm);
  const lineEnd = (note) => program.notes.map((n, k) => (n === note ? program.lineOps[k][1] : -1)).filter((k) => k >= 0);
  const pictures = new Map();   // op -> names the top of the stack must carry
  const expect = (note, names) => lineEnd(note).forEach((k) => pictures.set(k, names));
  if (t.part === 1) {
    expect("acc, new = sign * acc + add", ["acc", "new"]);
    expect("keep new", ["acc"]);
    expect("keep acc", ["acc"]);
  } else {
    expect("u = sign * (add + h) goes under limit", ["k", "D", "bal", "sign", "u", "limit", "side", "d", "p"]);
    expect("k sinks; a copy stays for the test", ["k", "D", "bal", "sign", "u", "limit", "side", "d", "p", "k"]);
    expect("bal sinks; d p", ["k", "D", "d", "p"]);
    expect("the top pair goes under the scalars", ["k", "D", "bal", "sign", "u", "limit", "side"]);
    expect("dB = 0 - sign * dA; the ring gains dA cut dB pB", ["dA", "cut", "dB", "pB"]);
  }
  const passStart = program.blocks[program.blocks.findIndex((b) => b.kind === "loop" && b.parent < 0)].begin + 1;
  const top = (d) => vm.stack[vm.stack.length - 1 - d];
  let frames = 0, mismatches = 0, hand = 0, pictureFails = 0, looked = 0;
  const miss = (what) => { if (mismatches++ < 3) console.log(`  FAIL: ${label} frame ${frames}: ${what}`); };
  for (;;) {
    if (everyFrame || (vm.ip === passStart && !vm.queue.length)) {
      looked++;
      if (t.part === 1) {
        const st = lens.state(vm);
        if (st.accIdx < 0) { if (vm.inPos) hand++; }
        else if (vm.stack[st.accIdx] !== pl.accs[st.done]) miss(`acc is ${vm.stack[st.accIdx]}, the rule gives ${pl.accs[st.done]} after ${st.done} instructions`);
      } else {
        const r = lens.ring(vm);
        if (r.n) {
          const before = pl.rings[r.done], after = S.day11Turn(before, r.done < N ? instrs[r.done] : S.day11CountTurn(lens.item)).ring;
          for (let k = 0; k < r.n; k++) {
            const pr = r.pairs[k];
            if (!pr) { miss(`the lens found no pair ${k}`); continue; }
            if (pr.state === "hand") { hand++; continue; }
            const want = pr.state === "done" ? (k < after.length ? after[k] : pl.rings[r.done + 1][k]) : before[k];
            if (!want || pr.d !== want[0] || pr.p !== want[1]) miss(`pair ${k} (${pr.state}) is ${pr.d} ${pr.p}, the rule gives ${want}`);
          }
        }
      }
    }
    const res = vm.step();
    if (!res) break;
    frames++;
    const names = pictures.get(res.op);
    if (names) {
      const got = vm.sym.slice(-names.length);
      if (got.join("|") !== names.join("|") && pictureFails++ < 3) console.log(`  FAIL: ${label} frame ${frames}: stack names ${got.join(" ")}, expected ${names.join(" ")}`);
      const note = program.notes[program.ops[res.op].line];
      if (note === "acc, new = sign * acc + add" && top(0) !== instrs[vm.aux.done].sign * top(1) + instrs[vm.aux.done].add) pictureFails++;
      if (note === "u = sign * (add + h) goes under limit" && top(7) !== BigInt(2 * vm.aux.n + 6)) pictureFails++;
    }
  }
  const want = t.part === 1 ? pl.accs[N] : pl.count;
  const recOk = t.part === 1
    ? lens.rec.accs.length === N + 1 && lens.rec.accs.every((a, k) => a === pl.accs[k]) && lens.rec.ran.every((a, k) => a === pl.ran[k])
    : lens.rec.raw.length === N + 1 && lens.rec.raw.every((ring, k) => ring.length === pl.rings[k].length && ring.every((p, i) => p[0] === pl.rings[k][i][0] && p[1] === pl.rings[k][i][1]));
  ok(mismatches === 0, `${label}: ${mismatches} frames where the stack disagrees with the rule in solution.py`);
  ok(pictureFails === 0, `${label}: ${pictureFails} stack pictures disagree with the lens names`);
  ok(recOk, `${label}: the values the lens kept after each instruction differ from the rule in solution.py`);
  ok(vm.aux.done === N && vm.aux.fin === 1, `${label}: the lens counted ${vm.aux.done} of ${N} instructions`);
  ok(vm.halt && vm.halt.code === 0, `${label}: exit ${vm.halt ? vm.halt.code + " (" + vm.halt.why + ")" : "none"}`);
  ok(vm.out === want + "\n", `${label}: printed ${JSON.stringify(vm.out)}, the rule in solution.py gives ${want}`);
  ok(vm.collisions === 0, `${label}: ${vm.collisions} collisions`);
  console.log(`  ${label}: ${frames} frames, prints ${vm.out.trim()}, ` +
    (t.part === 1 ? "acc equals the rule in solution.py" : "every ring pair equals the rule in solution.py") +
    ` at ${everyFrame ? "every frame" : `${looked} pass starts`}` + (everyFrame ? ` (${hand} ${t.part === 1 ? "frames with acc being replaced" : "looks at a pair in hand"})` : ""));
  if (t.part === 2) {
    const brute = bruteCounts(instrs, lens.item);
    if (brute) {
      const prof = S.day11Profile(pl.rings[N]);
      let bad = 0;
      brute.counts.forEach((c, k) => { if (BigInt(c) !== S.day11CountAt(prof, BigInt(brute.lo + k))) bad++; });
      ok(bad === 0, `${label}: ${bad} of 81 counts near ${lens.item} differ from a run of every starting value`);
      console.log(`  ${label}: the final ring gives the counts that a run of every starting value gives, for the 81 acc nearest ${lens.item}`);
    }
  }
  return frames;
}

async function check(args) {
  if (!dataCurrent()) {
    console.log("COMMIT BLOCKED: html/day11/data.js is out of date.");
    console.log(`Why: data.js embeds ${EMBEDS.join(", ")}, and one of those files changed.`);
    console.log(`Fix: cd ${HERE} && node tool.js embed --write`);
    console.log("Then: run \"node tool.js check\" again and commit data.js together with the changed file.");
    process.exit(1);
  }
  require("./data.js");
  console.log("data.js is current.");
  console.log(`field rules: ${fieldTests()} collision cases after src/field.rs`);
  const bin = args.includes("--stones") ? args[args.indexOf("--stones") + 1] : null;
  const deep = args.includes("--deep");
  const real = path.join(DAY_DIR, "input");
  INPUTS.map((i) => path.join(DAY_DIR, i.file)).concat(fs.existsSync(real) ? [real] : []).forEach(shapeCheck);
  console.log("shape.awk and lens.js print the same numbers for every input.");
  const largerText = largerLines(textLines(read(path.join(DAY_DIR, "larger-input"))).length).join("\n") + "\n";
  ok(read(path.join(DAY_DIR, "larger-input")) === largerText, "Day-11/larger-input differs from the program that \"node tool.js larger\" gives for its line count");

  for (const t of TAPES) {
    const source = read(path.join(STONES_DIR, t.file));
    for (const inp of INPUTS) {
      console.log(`${t.title} (${t.file}), ${inp.title.toLowerCase()} (Day-11/${inp.file}):`);
      const lines = textLines(read(path.join(DAY_DIR, inp.file)));
      const frames = lensRun("lens", t, source, lines, true);
      const data = S.DATA.tapes.find((d) => d.id === t.id), program = S.compile(data.lines.join("\n"));
      const input = S.day11Shape(S.day11Parse(S.DATA.inputs[inp.id]));
      const tape = new S.Tape(program, input, S.day11Lens(program));
      const segs = tape.lens.segments(tape);
      ok(tape.length === frames && segs.length === lines.length + 3, "tape from data.js differs from the run on the files");
      // Seeking: every 997th frame, backward, must equal a straight run to that frame.
      const straight = new S.VM(tape.program, tape.input, tape.lens.after);
      tape.lens.init(straight);
      const want = new Map();
      for (let f = 0; f <= tape.length; f++) {
        if (f % 997 === 0 || f === tape.length) want.set(f, JSON.stringify([straight.stack.map(String), straight.sym, straight.maker, [...straight.pos], straight.ip, straight.out, straight.aux]));
        straight.step();
      }
      let seekBad = 0;
      for (const f of [...want.keys()].reverse()) {
        const vm = tape.seek(f);
        if (JSON.stringify([vm.stack.map(String), vm.sym, vm.maker, [...vm.pos], vm.ip, vm.out, vm.aux]) !== want.get(f)) seekBad++;
      }
      ok(seekBad === 0, `${seekBad} seeks differ from a straight run`);
      console.log(`  tape: ${tape.length} frames, ${segs.length - 3} instruction passes, ${tape.keys.length} snapshots, ${want.size} backward seeks equal a straight run`);
      if (bin && inp.id === "example") {
        await compareWithRust(bin, path.join(STONES_DIR, t.file), input, deep, "commented program");
        const n = (await compareWithRust(bin, path.join(STONES_DIR, t.plain), input, false, "plain program")).frames;
        ok(n === frames, `${t.plain} runs ${n} commands, ${t.file} runs ${frames}`);
      }
    }
    if (fs.existsSync(real)) lensRun("puzzle input", t, source, textLines(read(real)), false);
  }

  if (bin) {
    console.log("collision programs:");
    const tmp = path.join(require("os").tmpdir(), `stones-check-${process.pid}.stn`);
    for (const src of COLLISION_PROGRAMS) {
      fs.writeFileSync(tmp, src + "\n");
      const r = await compareWithRust(bin, tmp, [], true, src);
      ok(r.collisions > 0, `"${src}" ran without a collision`);
    }
    fs.renameSync(tmp, tmp + ".done");
  }
  console.log(failures ? `${failures} checks failed.` : "All checks passed.");
  process.exit(failures ? 1 : 0);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "embed") embed(rest.includes("--write"));
else if (cmd === "larger") larger(rest);
else if (cmd === "check") check(rest);
else console.log(read(__filename).split("\n").slice(1, 13).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
