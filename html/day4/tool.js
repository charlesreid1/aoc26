#!/usr/bin/env node
// Helper for the Day 4 glass-box viewer.
//
//   node tool.js embed            report whether data.js matches the files it embeds
//   node tool.js embed --write    rewrite data.js
//   node tool.js larger [--lines N]
//                                 report the larger input that N seeded lines give (default 32)
//   node tool.js larger [--lines N] --write
//                                 write that input to Day-04/larger-input
//   node tool.js check            data.js is current, the port passes its own tests
//   node tool.js check --stones /path/to/stones [--deep]
//                                 also compare every frame of the examples with the Rust
//                                 interpreter: commands and field, and with --deep the whole
//                                 stack for the frames before the array A reaches the stack
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process"), readline = require("readline");
const S = require("./stones.js");
require("./tape.js");
require("./lens.js");

const HERE = __dirname, DAY_DIR = path.join(HERE, "..", "..", "Day-04"), STONES_DIR = path.join(DAY_DIR, "Stones");
const TAPES = [
  { id: "part1", part: 1, file: "solution_comments.stn", plain: "solution.stn", title: "Part 1", sub: "fewest instructions for each barcode, summed" },
  { id: "part2", part: 2, file: "solution2_comments.stn", plain: "solution2.stn", title: "Part 2", sub: "fewest instructions for the joined barcode" },
];
// Each tab plays part 1 on one file and part 2 on one file.
const INPUTS = [
  { id: "example", title: "Example", files: { part1: "example", part2: "example2" } },
  { id: "larger", title: "Larger input", files: { part1: "larger-input", part2: "larger-input" } },
];
const FILES = ["example", "example2", "larger-input"];
const read = (p) => fs.readFileSync(p, "utf8");
const fileLines = (p) => read(p).replace(/\n+$/, "").split("\n");
const EMBEDS = FILES.map((f) => "Day-04/" + f).concat(TAPES.map((t) => "Day-04/Stones/" + t.file));

// ---- embed ----------------------------------------------------------------------------------

function dataText() {
  const data = {
    files: Object.fromEntries(FILES.map((f) => [f, fileLines(path.join(DAY_DIR, f))])),
    inputs: INPUTS,
    tapes: TAPES.map((t) => ({ id: t.id, part: t.part, file: t.file, title: t.title, sub: t.sub, lines: read(path.join(STONES_DIR, t.file)).split("\n") })),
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

function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// n seeded lines of 4 to 16 cells, cut from one barcode that 17 seeded instructions print, with ? in
// about half the cells. Part 2 joins the lines back into that barcode.
const PERIOD = 17;
function largerText(n) {
  const next = rng(20261204), seq = [], lines = [];
  for (let k = 0; k < PERIOD; k++) seq.push("roygbv"[Math.floor(next() * 6)]);
  let pos = 0;
  for (let l = 0; l < n; l++) {
    const len = 4 + Math.floor(next() * 13);
    let line = "";
    for (let k = 0; k < len; k++, pos++) line += next() < 0.5 ? "?" : seq[pos % PERIOD];
    lines.push(line);
  }
  return lines.join("\n") + "\n";
}

function larger(args) {
  const at = args.indexOf("--lines"), n = at >= 0 ? Number(args[at + 1]) : 32;
  if (!Number.isInteger(n) || n < 1 || n > 60) { console.log("--lines takes a whole number from 1 to 60."); process.exit(1); }
  const text = largerText(n), bars = S.day4Parse(text.split("\n")), file = path.join(DAY_DIR, "larger-input");
  const p1 = S.day4Plain(bars, 1), p2 = S.day4Plain(bars, 2);
  console.log(`${bars.length} lines, ${p1.cells} cells`);
  console.log(`part 1: ${p1.total} (${p1.runs.map((r) => r.n).join(" + ")})`);
  console.log(`part 2: ${p2.total}, after ${p2.runs[0].widths.length} widths and ${p2.passes.length} passes`);
  if (fs.existsSync(file) && read(file) === text) { console.log("Day-04/larger-input is current."); return; }
  if (!args.includes("--write")) { console.log("Day-04/larger-input differs. Run: node tool.js larger" + (at >= 0 ? ` --lines ${n}` : "") + " --write"); return; }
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
// An array built by appends, copied, read by index and printed.
const ARRAY_PROGRAM = "orange up one red down two orange down one red up three orange down one red down three orange down one orange left one " +
  "green down red down one orange right one blue up blue up";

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

// Runs the Rust interpreter with -o -f (and -s when deep) and walks its output beside the port,
// for `limit` frames when a limit is given.
async function compareWithRust(bin, programPath, input, deep, label, limit) {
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
    if (limit && frames >= limit) break;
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
  if (limit) {
    child.kill();
    if (!bad) console.log(`  ${label}: the first ${frames} frames match the Rust interpreter (commands, field${deep ? ", stack" : ""})`);
    return { frames, collisions: vm.collisions };
  }
  endStack();
  await new Promise((res) => child.on("close", res));
  let extra = 0;
  for (let r = vm.step(); r; r = vm.step()) if (!r.blocked) extra++;
  ok(extra === 0, `${label}: the port ran ${extra} more commands than the Rust interpreter`);
  if (!bad) console.log(`  ${label}: ${frames} frames match the Rust interpreter (commands, field${deep ? ", stack" : ""})${vm.collisions ? `, collisions: ${vm.collisions}` : ""}`);
  return { frames, collisions: vm.collisions };
}

// shape.py and the parser in lens.js print the same numbers, and the rules in Day-04/Python give the
// answers that lens.js gives for both parts. Returns [part 1, part 2].
function pythonCheck(file) {
  const name = path.relative(STONES_DIR, file), bars = S.day4Parse(fileLines(file));
  const got = S.day4Shape(bars).join("\n") + "\n";
  const want = cp.execFileSync("python3", ["shape.py", name], { cwd: STONES_DIR, encoding: "utf8", maxBuffer: 1 << 28 });
  ok(got === want, `${path.basename(file)}: lens.js shapes the barcodes differently from shape.py`);
  const p1 = S.day4Plain(bars, 1), p2 = S.day4Plain(bars, 2);
  const fewest = bars.map(S.day4Fewest);
  ok(p1.runs.every((r, k) => r.n === fewest[k]), `${path.basename(file)}: the loop of solution_bare.py and the rule of solution.py differ on a barcode`);
  ok(p2.total === S.day4Fewest(bars.join("")), `${path.basename(file)}: part 2 gives ${p2.total}, the rule of solution.py on the joined barcode differs`);
  const py = (code) => cp.execFileSync("python3", ["-c", code], { cwd: path.join(DAY_DIR, "Python"), encoding: "utf8", maxBuffer: 1 << 28 }).trim();
  const f = JSON.stringify(file);
  const theirs = py(`from solution_bare import shape, solve\nfrom solution2_bare import solve2\nfrom solution import part1\nfrom solution2 import part2\n` +
    `print(solve(shape(${f})), solve2(shape(${f})), part1(${f}), part2(${f}))`).split(" ").map(Number);
  ok(theirs.join() === [p1.total, p2.total, p1.total, p2.total].join(),
    `${path.basename(file)}: lens.js gives ${p1.total} and ${p2.total}; solution_bare.py, solution2_bare.py, solution.py and solution2.py give ${theirs.join(", ")}`);
  return [p1.total, p2.total];
}

// A short text for one machine state; an array counts as its length and its two ends.
function stateText(vm) {
  const val = (v) => (Array.isArray(v) ? `A${v.length}:${v[0]}:${v[v.length - 1]}` : String(v));
  return JSON.stringify([vm.stack.map(val), vm.sym, vm.maker, [...vm.pos], vm.ip, vm.out, vm.aipLen, vm.aux], (k, v) => (typeof v === "bigint" ? String(v) : v));
}

// The lens against the loop of Day-04/Python/solution_bare.py, at every frame: the scan values named
// on the stack, T in part 1, and the lens's own reading at the top of each pass.
function lensRun(label, source, bars, part) {
  const program = S.compile(source), lens = S.day4Lens(program), pl = S.day4Plain(bars, part);
  const vm = new S.VM(program, S.day4Shape(bars), lens.after);
  lens.init(vm);
  ok(lens.part === part, `${label}: the lens reads part ${lens.part}`);
  const sums = [0];
  pl.runs.forEach((r) => sums.push(sums[sums.length - 1] + r.n));
  const lineEnd = (note) => program.notes.map((n, k) => (n === note ? program.lineOps[k][1] : -1)).filter((k) => k >= 0);
  const pictures = new Map();   // op -> names the top of the stack must carry
  const expect = (note, names) => lineEnd(note).forEach((k) => pictures.set(k, names));
  expect("c = A[I]; stone O to column 5", ["n", "start", "I", "S", "A", "c"]);
  expect("v = A[S + c], the S after cell c, or 0 for a clash", ["n", "start", "I", "A", "v"]);
  expect("I += n; c = A[I], the next cell of the class", ["n", "start", "I", "S", "A", "c"]);
  expect("more goes on top", ["n", "start", "I", "S", "A", "c", "more"]);
  expect("the scan goes on", ["n", "start", "I", "S", "A", "c", "more"]);
  if (part === 1) expect("T += n", ["T", "B"]);
  let frames = 0, bad = 0, checked = 0, pictureFails = 0, topBad = 0, passes = 0;
  const miss = (what) => { if (bad++ < 3) console.log(`  FAIL: ${label} frame ${frames}: ${what}`); };
  for (;;) {
    const st = lens.state(vm), h = st.have;
    if (st.phase === 2) {
      const run = pl.runs[st.run];
      const want = st.pre ? { n: 1, start: 0, i: 0, seen: 0, c: run.cells[0] } : S.day4Expected(st.up, st.res, pl.passes[st.pass], run.cells);
      const got = { n: h.n, start: h.start, i: h.I === null ? null : h.I - lens.CELL0, seen: h.S === null ? null : (h.S - 1) / 7, c: h.c };
      for (const k in got) if (got[k] !== null) { checked++; if (got[k] !== want[k]) miss(`${k} is ${got[k]}, solution_bare.py has ${want[k]}`); }
    }
    if (part === 1 && h.T !== null && h.T !== sums[st.done]) miss(`T is ${h.T}, the sum of the first ${st.done} barcodes is ${sums[st.done]}`);
    const res = vm.step();
    if (!res) break;
    frames++;
    if (res.side) continue;
    const names = pictures.get(res.op);
    if (names) {
      const got = vm.sym.slice(-names.length);
      if (got.join("|") !== names.join("|") && pictureFails++ < 3) console.log(`  FAIL: ${label} frame ${frames}: stack names ${got.join(" ")}, expected ${names.join(" ")}`);
    }
    if (program.notes[program.ops[res.op].line] === "v = A[S + c], the S after cell c, or 0 for a clash" && res.op === program.lineOps[program.ops[res.op].line][1]) {
      passes++;
      const a = vm.aux, q = pl.passes[a.pass];
      if (!q || q.r !== a.run || q.n !== a.n || q.start !== a.start || q.i !== a.i || q.seen !== a.rs || q.c !== a.rc ||
        a.v !== (q.res === "clash" ? 0 : 7 * Math.max(q.seen, q.c) + 1)) topBad++;
    }
  }
  ok(bad === 0, `${label}: ${bad} frames where a stack value differs from solution_bare.py`);
  ok(pictureFails === 0, `${label}: ${pictureFails} stack pictures disagree with the lens names`);
  ok(topBad === 0 && passes === pl.passes.length, `${label}: ${passes} passes of ${pl.passes.length}, ${topBad} where the lens reads a pass other than solution_bare.py's`);
  ok(vm.aux.run === pl.runs.length - 1 && vm.aux.fin === 1, `${label}: the lens counted ${vm.aux.run + 1} of ${pl.runs.length} scans`);
  ok(vm.halt && vm.halt.code === 0, `${label}: exit ${vm.halt ? vm.halt.code + " (" + vm.halt.why + ")" : "none"}`);
  ok(vm.out === pl.total + "\n", `${label}: printed ${JSON.stringify(vm.out)}, solution_bare.py gives ${pl.total}`);
  ok(vm.collisions === 0, `${label}: ${vm.collisions} collisions`);
  console.log(`  ${label}: ${frames} frames, ${passes} passes, prints ${vm.out.trim()}, ${checked} stack values equal solution_bare.py`);
  return { frames, passes, runs: pl.runs.length };
}

async function check(args) {
  if (!dataCurrent()) {
    console.log("COMMIT BLOCKED: html/day4/data.js is out of date.");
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
  const largerNow = read(path.join(DAY_DIR, "larger-input"));
  ok(largerNow === largerText(S.day4Parse(largerNow.split("\n")).length), "Day-04/larger-input differs from the input that \"node tool.js larger\" gives for its line count");

  // The puzzle's example answers.
  const ex = S.day4Plain(S.day4Parse(fileLines(path.join(DAY_DIR, "example"))), 1);
  ok(ex.runs.map((r) => r.n).join() === "3,2,5,4,1,1" && ex.total === 16, `Day-04/example: the barcodes take ${ex.runs.map((r) => r.n).join(", ")}, the asserts in solution.py say 3, 2, 5, 4, 1, 1`);
  const ex2 = S.day4Plain(S.day4Parse(fileLines(path.join(DAY_DIR, "example2"))), 2);
  ok(ex2.total === 16, `Day-04/example2: part 2 gives ${ex2.total}, the puzzle says 16`);
  for (const file of FILES.map((f) => path.join(DAY_DIR, f)).concat(fs.existsSync(real) ? [real] : [])) {
    const [a, b] = pythonCheck(file);
    console.log(`${path.basename(file)}: shape.py and lens.js print the same numbers; Day-04/Python and lens.js give ${a} for part 1 and ${b} for part 2`);
  }

  const sources = TAPES.map((t) => read(path.join(STONES_DIR, t.file)));
  // Random inputs run straight through: the printed answer against the rule.
  const next = rng(2026);
  let randomBad = 0;
  for (let k = 0; k < 60; k++) {
    const bars = [];
    for (let m = 1 + Math.floor(next() * 4); m > 0; m--) {
      const len = 1 + Math.floor(next() * 20), period = 1 + Math.floor(next() * 6), q = next(), seq = [];
      for (let j = 0; j < period; j++) seq.push("roygbv"[Math.floor(next() * 6)]);
      let b = "";
      for (let j = 0; j < len; j++) b += next() < q ? "?" : k % 2 ? seq[j % period] : "roygbv"[Math.floor(next() * 6)];
      bars.push(b);
    }
    TAPES.forEach((t, j) => {
      const vm = new S.VM(S.compile(sources[j]), S.day4Shape(bars));
      while (vm.step());
      if (vm.out !== S.day4Plain(bars, t.part).total + "\n" || vm.halt.code !== 0 || vm.collisions) randomBad++;
    });
  }
  ok(randomBad === 0, `${randomBad} of 120 random runs print an answer other than the rule's`);
  console.log("random inputs: 60 inputs of 1 to 4 barcodes of 1 to 20 cells, half of them periodic, print the answer of the rule in both parts.");

  for (const [j, t] of TAPES.entries()) {
    for (const inp of INPUTS) {
      const file = inp.files[t.id];
      console.log(`${t.title} (${t.file}), ${inp.title.toLowerCase()} (Day-04/${file}):`);
      const bars = S.day4Parse(fileLines(path.join(DAY_DIR, file)));
      const run = lensRun("lens", sources[j], bars, t.part);
      const data = S.DATA.tapes.find((d) => d.id === t.id), program = S.compile(data.lines.join("\n"));
      const input = S.day4Shape(S.day4Parse(S.DATA.files[file]));
      const tape = new S.Tape(program, input, S.day4Lens(program));
      const segs = tape.lens.segments(tape), count = (kind) => segs.filter((g) => g.kind === kind).length;
      ok(tape.length === run.frames && count("pass") === run.passes && count("copy") === bars.length && count("print") === 1 &&
        count("table") === (t.part === 1 ? bars.length : 1) && count("pad") === run.runs,
        "tape from data.js differs from the run on the files");
      // Seeking: every 997th frame, backward, must equal a straight run to that frame.
      const straight = new S.VM(tape.program, tape.input, tape.lens.after);
      tape.lens.init(straight);
      const want = new Map();
      for (let f = 0; f <= tape.length; f++) {
        if (f % 997 === 0 || f === tape.length) want.set(f, stateText(straight));
        straight.step();
      }
      let seekBad = 0;
      for (const f of [...want.keys()].reverse()) if (stateText(tape.seek(f)) !== want.get(f)) seekBad++;
      ok(seekBad === 0, `${seekBad} seeks differ from a straight run`);
      console.log(`  tape: ${tape.length} frames, ${count("pass")} passes, ${tape.keys.length} snapshots, ${want.size} backward seeks equal a straight run`);
      if (bin && inp.id === "example") {
        const firstArray = (() => {
          const vm = new S.VM(program, input);
          while (vm.step()) if (vm.stack.some(Array.isArray)) return vm.frame - 1;
          return vm.frame;
        })();
        if (deep) await compareWithRust(bin, path.join(STONES_DIR, t.file), input, true, "commented program", firstArray);
        await compareWithRust(bin, path.join(STONES_DIR, t.file), input, false, "commented program");
        const n = (await compareWithRust(bin, path.join(STONES_DIR, t.plain), input, false, "plain program")).frames;
        ok(n === run.frames, `${t.plain} runs ${n} commands, ${t.file} runs ${run.frames}`);
      }
    }
    if (fs.existsSync(real)) {
      console.log(`${t.title} (${t.file}), puzzle input (Day-04/input):`);
      lensRun("puzzle input", sources[j], S.day4Parse(fileLines(real)), t.part);
    }
  }

  if (bin) {
    console.log("collision and array programs:");
    const tmp = path.join(require("os").tmpdir(), `stones-check-${process.pid}.stn`);
    for (const src of COLLISION_PROGRAMS.concat([ARRAY_PROGRAM])) {
      fs.writeFileSync(tmp, src + "\n");
      const r = await compareWithRust(bin, tmp, [], true, src);
      if (src !== ARRAY_PROGRAM) ok(r.collisions > 0, `"${src}" ran without a collision`);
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
else console.log(read(__filename).split("\n").slice(1, 15).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
