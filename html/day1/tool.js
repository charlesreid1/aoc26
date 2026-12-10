#!/usr/bin/env node
// Helper for the Day 1 glass-box viewer.
//
//   node tool.js embed            report whether data.js matches the files it embeds
//   node tool.js embed --write    rewrite data.js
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
const read = (p) => fs.readFileSync(p, "utf8");
const inputLines = (text) => text.split("\n").filter((l) => l.trim() !== "").concat(["-1"]);

// ---- embed ----------------------------------------------------------------------------------

function dataText() {
  const data = {
    example: read(path.join(DAY_DIR, "example")).split("\n").filter((l) => l.trim() !== ""),
    tapes: TAPES.map((t) => ({ id: t.id, part: t.part, file: t.file, title: t.title, sub: t.sub,
      lines: read(path.join(STONES_DIR, t.file)).split("\n") })),
  };
  return "// Written by \"node tool.js embed --write\" from Day-01/Stones/solution_comments.stn,\n" +
    "// Day-01/Stones/solution2_comments.stn and Day-01/example. Edit those files, then run the command again.\n" +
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
    console.log("Why: data.js embeds solution_comments.stn, solution2_comments.stn and the example, and one of those files changed.");
    console.log(`Fix: cd ${HERE} && node tool.js embed --write`);
    console.log("Then: run \"node tool.js check\" again and commit data.js together with the changed file.");
    process.exit(1);
  }
  require("./data.js");
  console.log("data.js is current.");
  console.log(`field rules: ${fieldTests()} collision cases after src/field.rs`);
  const example = inputLines(read(path.join(DAY_DIR, "example")));
  const bin = args.includes("--stones") ? args[args.indexOf("--stones") + 1] : null;
  const deep = args.includes("--deep");

  for (const t of TAPES) {
    console.log(`${t.title} (${t.file}), example:`);
    const source = read(path.join(STONES_DIR, t.file));
    const frames = lensRun("lens", t, source, example, true);
    const data = S.DATA.tapes.find((d) => d.id === t.id);
    const tape = new S.Tape(S.compile(data.lines.join("\n")), S.DATA.example.concat(["-1"]), S.day01Lens(S.compile(data.lines.join("\n"))));
    ok(tape.length === frames && tape.out === S.day01Expected(example, t.part).product + "\n", "tape from data.js differs from the run on the files");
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
    if (bin) {
      await compareWithRust(bin, path.join(STONES_DIR, t.file), example, deep, "commented program");
      const n = (await compareWithRust(bin, path.join(STONES_DIR, t.plain), example, false, "plain program")).frames;
      ok(n === frames, `${t.plain} runs ${n} commands, ${t.file} runs ${frames}`);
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
else if (cmd === "check") check(rest);
else console.log(read(__filename).split("\n").slice(1, 10).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
