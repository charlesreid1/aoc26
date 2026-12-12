#!/usr/bin/env node
// Helper for the Day 1 glass-box viewer.
//
//   node tool.js embed            report whether data.js matches the files it embeds
//   node tool.js embed --write    rewrite data.js
//   node tool.js larger [--ids N] report the larger input list that N distinct IDs give (default 100)
//   node tool.js larger [--ids N] --write
//                                 write that list to Day-01/larger-input
//   node tool.js check            data.js is current, the port passes its own tests
//   node tool.js check --stones /path/to/stones [--deep]
//                                 also compare every frame with the Rust interpreter:
//                                 commands and field, and with --deep the whole stack
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process"), readline = require("readline");
const S = require("./stones.js");
require("./tape.js");
require("./lens.js");

const HERE = __dirname, DAY_DIR = path.join(HERE, "..", "..", "Day-01"), STONES_DIR = path.join(DAY_DIR, "Stones");
const TAPES = [
  { id: "part1", part: 1, file: "solution_comments.stn", plain: "solution.stn", title: "Part 1", sub: "three most common IDs" },
  { id: "part2", part: 2, file: "solution2_comments.stn", plain: "solution2.stn", title: "Part 2", sub: "three least common IDs" },
];
const INPUTS = [
  { id: "example", file: "example", title: "Example" },
  { id: "larger", file: "larger-input", title: "Larger input" },
];
const read = (p) => fs.readFileSync(p, "utf8");
const idLines = (text) => text.split("\n").filter((l) => l.trim() !== "");
const inputLines = (text) => idLines(text).concat(["-1"]);
const EMBEDS = INPUTS.map((i) => i.file).map((f) => "Day-01/" + f)
  .concat(TAPES.map((t) => "Day-01/Stones/" + t.file));

// ---- embed ----------------------------------------------------------------------------------

function dataText() {
  const data = {
    inputs: Object.fromEntries(INPUTS.map((i) => [i.id, idLines(read(path.join(DAY_DIR, i.file)))])),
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

// A seeded list: n distinct IDs from 1 to 999, each in its own ring word (IDs 5w to 5w+4).
// Three IDs appear once and three appear 8, 7 and 6 times; every other ID appears 2 or 3 times,
// so neither part has a tie for third place. The lines come in shuffled order.
function largerLines(n) {
  let seed = 20261211;
  const rand = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const ids = shuffle([...Array(200).keys()]).slice(0, n).map((w) => 5 * w + (w === 0 ? 1 + rand(4) : rand(5)));
  const counts = ids.map((_, k) => (k < 3 ? 1 : k < 6 ? 11 - k :2 + (rand(5) < 2 ? 1 : 0)));
  return shuffle(ids.flatMap((id, k) => Array(counts[k]).fill(String(id))));
}

function larger(args) {
  const at = args.indexOf("--ids"), n = at >= 0 ? Number(args[at + 1]) : 100;
  if (!Number.isInteger(n) || n < 6 || n > 200) { console.log("--ids takes a whole number from 6 to 200, one ID per ring word."); process.exit(1); }
  const lines = largerLines(n), file = path.join(DAY_DIR, "larger-input");
  const [p1, p2] = [1, 2].map((part) => S.day01Expected(lines, part));
  console.log(`${lines.length} lines, ${n} distinct IDs in ${n} of the 200 ring words`);
  console.log(`part 1: ${p1.ids.join(" x ")} = ${p1.product} (counts ${p1.counts.join(", ")})`);
  console.log(`part 2: ${p2.ids.join(" x ")} = ${p2.product} (counts ${p2.counts.join(", ")})`);
  const text = lines.join("\n") + "\n";
  if (fs.existsSync(file) && read(file) === text) { console.log("Day-01/larger-input is current."); return; }
  if (!args.includes("--write")) { console.log("Day-01/larger-input differs. Run: node tool.js larger" + (at >= 0 ? ` --ids ${n}` : "") + " --write"); return; }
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

// The lens against a plain count, at every frame of a run.
function lensRun(label, t, source, input, everyFrame) {
  const program = S.compile(source), lens = S.day01Lens(program);
  const vm = new S.VM(program, input, lens.after);
  lens.init(vm);
  const tallies = [];
  for (let k = 0; k <= input.length; k++) tallies.push(S.day01Tally(input, k));
  const lineEnd = (note) => program.notes.map((n, k) => (n === note ? program.lineOps[k][1] : -1)).filter((k) => k >= 0);
  const pictures = new Map();   // op -> names the top of the stack must carry
  const expect = (note, names) => lineEnd(note).forEach((k) => pictures.set(k, names));
  expect("w = x / 5", ["p", "x", "w"]);
  expect("t = p - w, keep x", ["x", "t"]);
  expect("j = x % 5", ["x", "j"]);
  expect("drop j", ["x", "pow"]);
  expect("A B C id word", ["A", "B", "C", "id", "word"]);
  expect("id+1 rest A B C y, y = c * 1024 + id", ["id + 1", "rest", "A", "B", "C", "y"]);
  expect("A B C id+1 rest", ["A", "B", "C", "id", "rest"]);
  for (let j = 0; j < 5; j++) expect(`rest, count of slot ${j}`, ["A", "B", "C", "id", "rest", "c"]);
  let frames = 0, mismatches = 0, hand = 0, pictureFails = 0;
  const inputOps = new Set(program.ops.map((o, k) => (o.code === "input" ? k : -1)));
  for (;;) {
    const atPassStart = inputOps.has(vm.ip) && !vm.queue.length;
    if (everyFrame || atPassStart) {
      const rc = lens.recount(vm, tallies[vm.inPos], tallies[Math.max(0, vm.inPos - 1)]);
      if (rc.state === "mismatch" || (atPassStart && rc.state !== "lock")) mismatches++;
      if (rc.state === "hand") hand++;
      if (vm.stack.length < lens.BASE + rc.ring.n && vm.aux.n > 0) mismatches++;
    }
    const r = vm.step();
    if (!r) break;
    frames++;
    const names = pictures.get(r.op);
    if (names) {
      const got = vm.sym.slice(-names.length);
      if (got.join("|") !== names.join("|")) { if (pictureFails++ < 3) console.log(`  FAIL: ${label} frame ${frames}: stack names ${got.join(" ")}, expected ${names.join(" ")}`); }
      const top = (d) => vm.stack[vm.stack.length - 1 - d];
      const note = program.notes[program.ops[r.op].line];
      if (note === "w = x / 5" && top(0) !== top(1) / 5n) pictureFails++;
      if (note === "j = x % 5" && top(0) !== top(1) % 5n) pictureFails++;
      if (note === "drop j" && top(0) !== 4096n ** (top(1) % 5n)) pictureFails++;
      if (note.startsWith("rest, count of slot") && t.part === 1 && Number(top(0)) !== tallies[input.length][Number(top(2))]) pictureFails++;
      if (note.startsWith("A B C id+1 rest") && !(top(4) >= top(3) && top(3) >= top(2))) pictureFails++;
    }
  }
  const want = S.day01Expected(input, t.part);
  ok(mismatches === 0, `${label}: ${mismatches} frames where the ring disagrees with a plain count`);
  ok(pictureFails === 0, `${label}: ${pictureFails} stack pictures disagree with the lens names`);
  ok(vm.halt && vm.halt.code === 0, `${label}: exit ${vm.halt ? vm.halt.code + " (" + vm.halt.why + ")" : "none"}`);
  ok(want && vm.out === want.product + "\n", `${label}: printed ${JSON.stringify(vm.out)}, the plain rule gives ${want && want.product}`);
  ok(vm.collisions === 0, `${label}: ${vm.collisions} collisions`);
  console.log(`  ${label}: ${frames} frames, prints ${vm.out.trim()}, ring equals a plain count ${everyFrame ? "at every frame" : "at every pass start"}` +
    (everyFrame ? ` (${hand} frames with the newest line read and not yet added)` : ""));
  return frames;
}

async function check(args) {
  if (!dataCurrent()) {
    console.log("COMMIT BLOCKED: html/day1/data.js is out of date.");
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

  for (const t of TAPES) {
    const source = read(path.join(STONES_DIR, t.file));
    for (const inp of INPUTS) {
      console.log(`${t.title} (${t.file}), ${inp.title.toLowerCase()} (Day-01/${inp.file}):`);
      const input = inputLines(read(path.join(DAY_DIR, inp.file)));
      const frames = lensRun("lens", t, source, input, inp.id === "example");
      const data = S.DATA.tapes.find((d) => d.id === t.id);
      const tape = new S.Tape(S.compile(data.lines.join("\n")), S.DATA.inputs[inp.id].concat(["-1"]), S.day01Lens(S.compile(data.lines.join("\n"))));
      ok(tape.length === frames && tape.out === S.day01Expected(input, t.part).product + "\n", "tape from data.js differs from the run on the files");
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
      console.log(`  tape: ${tape.length} frames, ${tape.keys.length} snapshots, ${want.size} backward seeks equal a straight run`);
      if (bin && inp.id === "example") {
        await compareWithRust(bin, path.join(STONES_DIR, t.file), input, deep, "commented program");
        const n = (await compareWithRust(bin, path.join(STONES_DIR, t.plain), input, false, "plain program")).frames;
        ok(n === frames, `${t.plain} runs ${n} commands, ${t.file} runs ${frames}`);
      }
    }
    const real = path.join(DAY_DIR, "input");
    if (fs.existsSync(real)) lensRun("puzzle input", t, source, inputLines(read(real)), false);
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
else console.log(read(__filename).split("\n").slice(1, 12).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
