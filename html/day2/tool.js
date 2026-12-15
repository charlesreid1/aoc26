#!/usr/bin/env node
// Helper for the Day 2 glass-box viewer.
//
//   node tool.js embed            report whether data.js matches the files it embeds
//   node tool.js embed --write    rewrite data.js
//   node tool.js larger [--colors N]
//                                 report the larger program that N colors give (default 120)
//   node tool.js larger [--colors N] --write
//                                 write that program to Day-02/larger-input
//   node tool.js check            data.js is current, the port passes its own tests
//   node tool.js check --stones /path/to/stones [--deep]
//                                 also compare every frame with the Rust interpreter:
//                                 commands and field, and with --deep the whole stack
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process"), readline = require("readline");
const S = require("./stones.js");
require("./tape.js");
require("./lens.js");

const HERE = __dirname, DAY_DIR = path.join(HERE, "..", "..", "Day-02"), STONES_DIR = path.join(DAY_DIR, "Stones");
const TAPES = [
  { id: "part1", part: 1, file: "solution_comments.stn", plain: "solution.stn", title: "Part 1", sub: "distance the robot travels" },
  { id: "part2", part: 2, file: "solution2_comments.stn", plain: "solution2.stn", title: "Part 2", sub: "distance of the rearranged program" },
];
const INPUTS = [
  { id: "example", file: "example", title: "Example" },
  { id: "larger", file: "larger-input", title: "Larger input" },
];
const read = (p) => fs.readFileSync(p, "utf8");
const textLines = (text) => text.split("\n").filter((l) => l.trim() !== "");
const EMBEDS = INPUTS.map((i) => "Day-02/" + i.file).concat(TAPES.map((t) => "Day-02/Stones/" + t.file));
const plainOf = (colors, part) => (part === 1 ? S.day2Plain(colors) : S.day2Plain2(colors));

// ---- embed ----------------------------------------------------------------------------------

function dataText() {
  const data = {
    inputs: Object.fromEntries(INPUTS.map((i) => [i.id, textLines(read(path.join(DAY_DIR, i.file)))])),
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
// A seeded program of n colors on one line, each color drawn evenly from roygbv.
function largerText(n) {
  const next = rng(20261202);
  let s = "";
  for (let k = 0; k < n; k++) s += S.DAY2_LETTERS[Math.floor(next() * 6)];
  return s + "\n";
}

function larger(args) {
  const at = args.indexOf("--colors"), n = at >= 0 ? Number(args[at + 1]) : 120;
  if (!Number.isInteger(n) || n < 6 || n > 600) { console.log("--colors takes a whole number from 6 to 600."); process.exit(1); }
  const text = largerText(n), colors = S.day2Parse([text]), pl = S.day2Plain(colors), file = path.join(DAY_DIR, "larger-input");
  const hops = [0, 0, 0, 0, 0, 0, 0];
  pl.ps.slice(1).forEach((p, k) => { hops[p - pl.ps[k]]++; });
  console.log(`${colors.length} colors; hops of 1 to 6 steps: ${hops.slice(1).join(", ")}`);
  console.log(`part 1: the robot travels ${pl.distance} steps`);
  console.log(`part 2: the rearranged program travels ${S.day2Plain2(colors).distance} steps`);
  if (fs.existsSync(file) && read(file) === text) { console.log("Day-02/larger-input is current."); return; }
  if (!args.includes("--write")) { console.log("Day-02/larger-input differs. Run: node tool.js larger" + (at >= 0 ? ` --colors ${n}` : "") + " --write"); return; }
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
  const got = S.day2Shape(S.day2Parse(textLines(read(file)))).join("\n") + "\n";
  const want = cp.execFileSync("awk", ["-f", path.join(STONES_DIR, "shape.awk"), file], { encoding: "utf8" });
  ok(got === want, `${path.basename(file)}: lens.js shapes the colors differently from shape.awk`);
}

// The lens against the rule in Day-02/Python/solution_stones.py (part 1) or solution_bare.py
// (part 2), at every frame.
function lensRun(label, source, colors, part) {
  const program = S.compile(source), lens = S.day2Lens(program), input = S.day2Shape(colors);
  const pl = plainOf(colors, part), N = colors.length, rule = part === 1 ? "solution_stones.py" : "solution_bare.py";
  ok(lens.part === part, `${label}: the lens reads part ${lens.part}`);
  const vm = new S.VM(program, input, lens.after);
  lens.init(vm);
  const lineEnd = (note) => program.notes.map((n, k) => (n === note ? program.lineOps[k][1] : -1)).filter((k) => k >= 0);
  const pictures = new Map();   // op -> names the top of the stack must carry
  const expect = (note, names) => lineEnd(note).forEach((k) => pictures.set(k, names));
  if (part === 1) {
    expect("read c; is c at least 0?", ["p", "c", "more"]);
    expect("c, x = p + 6 - c", ["c", "x"]);
    expect("p = c + 6 * (x / 6), the next waypoint of color c", ["p"]);
    expect("continue?", ["p", "c", "more"]);
    expect("drop the end marker", ["p"]);
  } else {
    expect("read c; is c at least 0?", ["n", "k", "c", "more"]);
    expect("is c above 0?", ["n", "k", "c", "c > 0"]);
    expect("is c above k?", ["n", "k", "c", "c > k"]);
    expect("drop c", ["n", "k"]);
    expect("k = c", ["n", "k"]);
    expect("n += 1", ["n", "k"]);
    expect("continue?", ["n", "k", "c", "more"]);
    expect("drop the end marker", ["n", "k"]);
    expect("minus 6, the distance", ["dist"]);
  }
  const top = (d) => vm.stack[vm.stack.length - 1 - d];
  let frames = 0, mismatches = 0, building = 0, pictureFails = 0;
  const miss = (what) => { if (mismatches++ < 3) console.log(`  FAIL: ${label} frame ${frames}: ${what}`); };
  for (;;) {
    const st = lens.state(vm);
    if (part === 1) {
      if (st.pIdx >= 0) { if (Number(vm.stack[st.pIdx]) !== pl.ps[st.done]) miss(`p is ${vm.stack[st.pIdx]}, the rule gives ${pl.ps[st.done]} after ${st.done} colors`); }
      else if (vm.frame > 12 && !vm.halt) building++;
    } else if (st.nIdx >= 0 && st.kIdx >= 0) {
      const n = Number(vm.stack[st.nIdx]), k = Number(vm.stack[st.kIdx]), want = pl.ks[st.kd ? st.done + 1 : st.done];
      if (n !== st.done || k !== want) miss(`n = ${n} and k = ${k}, the rule gives n = ${st.done} and k = ${want}`);
    } else if (vm.frame > 12 && !st.fin) building++;
    const res = vm.step();
    if (!res) break;
    frames++;
    const names = pictures.get(res.op);
    if (names && !res.side) {
      const got = vm.sym.slice(-names.length);
      if (got.join("|") !== names.join("|") && pictureFails++ < 3) console.log(`  FAIL: ${label} frame ${frames}: stack names ${got.join(" ")}, expected ${names.join(" ")}`);
      const note = program.notes[program.ops[res.op].line];
      if (note === "c, x = p + 6 - c") {
        const p = pl.ps[vm.aux.done], c = colors[vm.aux.done];
        if (Number(top(1)) !== c || Number(top(0)) !== p + 6 - c || vm.aux.x !== p + 6 - c) pictureFails++;
      }
    }
  }
  const kept = part === 1 ? lens.rec.ps : lens.rec.ks, want = part === 1 ? pl.ps : pl.ks;
  ok(mismatches === 0, `${label}: ${mismatches} frames where the stack disagrees with the rule in ${rule}`);
  ok(pictureFails === 0, `${label}: ${pictureFails} stack pictures disagree with the lens names`);
  ok(kept.length === N + 1 && kept.every((v, k) => v === want[k]), `${label}: the values the lens kept after each color differ from the rule in ${rule}`);
  ok(vm.aux.done === N && vm.aux.fin === 1, `${label}: the lens counted ${vm.aux.done} of ${N} colors`);
  ok(vm.halt && vm.halt.code === 0, `${label}: exit ${vm.halt ? vm.halt.code + " (" + vm.halt.why + ")" : "none"}`);
  ok(vm.out === pl.distance + "\n", `${label}: printed ${JSON.stringify(vm.out)}, the rule in ${rule} gives ${pl.distance}`);
  ok(vm.collisions === 0, `${label}: ${vm.collisions} collisions`);
  console.log(`  ${label}: ${frames} frames, prints ${vm.out.trim()}, ${part === 1 ? "p equals" : "n and k equal"} the rule in ${rule} at every frame ` +
    `(${building} frames ${part === 1 ? "building the new p" : "updating n or k"})`);
  return frames;
}

async function check(args) {
  if (!dataCurrent()) {
    console.log("COMMIT BLOCKED: html/day2/data.js is out of date.");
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
  const files = INPUTS.map((i) => path.join(DAY_DIR, i.file)).concat(fs.existsSync(real) ? [real] : []);
  files.forEach(shapeCheck);
  console.log("shape.awk and lens.js print the same numbers for every input.");
  const largerNow = read(path.join(DAY_DIR, "larger-input"));
  ok(largerNow === largerText(S.day2Parse([largerNow]).length), "Day-02/larger-input differs from the program that \"node tool.js larger\" gives for its color count");

  // The rule in solution_stones.py against the sum of steps in solution.py, and the puzzle's examples.
  const examples = [["roygbv", 11], ["vbgyor", 30], ["vvvvvv", 35], ["obbvb", 16], ["", 0]];
  examples.forEach(([s, want]) => {
    const colors = S.day2Parse([s]);
    ok(S.day2Plain(colors).distance === want && S.day2Distance(colors) === want, `"${s}" should travel ${want}`);
  });
  files.forEach((f) => {
    const colors = S.day2Parse(textLines(read(f)));
    ok(S.day2Plain(colors).distance === S.day2Distance(colors), `${path.basename(f)}: the two rules in Day-02/Python disagree`);
  });
  console.log("the rules in solution.py and solution_stones.py give the puzzle's example distances and agree on every input.");

  // Part 2: the rule in solution_bare.py against solution2.py's sum of steps over the rearranged
  // program, and the puzzle's examples.
  [["rybryb", "rrbbyy"], ["vrvbvg", "rvvvbg"]].forEach(([s, want]) => {
    const got = S.day2Rearrange(S.day2Parse([s])).map((c) => S.DAY2_LETTERS[c]).join("");
    ok(got === want, `"${s}" should rearrange into ${want}, got ${got}`);
  });
  const examples2 = [["rybryb", 32], ["vrvbvg", 33], ["groovyyoyo", 55], ["roygbvroygbvroygbv", 103], ["obbvb", 25], ["rrr", 18], ["", 0]];
  examples2.forEach(([s, want]) => {
    const colors = S.day2Parse([s]);
    ok(S.day2Plain2(colors).distance === want && S.day2Distance2(colors) === want, `"${s}" rearranged should travel ${want}`);
  });
  files.forEach((f) => {
    const colors = S.day2Parse(textLines(read(f))), pl = S.day2Plain2(colors);
    ok(pl.distance === S.day2Distance2(colors), `${path.basename(f)}: the part 2 rules in Day-02/Python disagree`);
    // The chart draws the rearranged first i colors; that program ends where the rule puts the robot.
    const off = pl.ps.findIndex((p, i) => { const ps = S.day2Path2(colors.slice(0, i)); return ps[ps.length - 1] !== p; });
    ok(off < 0, `${path.basename(f)}: the rearranged first ${off} colors end off 6 * n - 6 + k`);
  });
  console.log("the rules in solution2.py and solution_bare.py give the puzzle's part 2 example distances and agree on every input,");
  console.log("and the rearranged first n colors of every input end at waypoint 6 * n - 6 + k.");

  const sources = TAPES.map((t) => read(path.join(STONES_DIR, t.file)));
  // Random programs, some empty, run straight through: the printed distance against the rule.
  TAPES.forEach((t, j) => {
    const next = rng(2026);
    let randomBad = 0;
    for (let k = 0; k < 60; k++) {
      const n = k < 3 ? k : Math.floor(next() * 200), colors = [];
      for (let i = 0; i < n; i++) colors.push(Math.floor(next() * 6));
      const vm = new S.VM(S.compile(sources[j]), S.day2Shape(colors));
      while (vm.step());
      if (vm.out !== plainOf(colors, t.part).distance + "\n" || vm.halt.code !== 0 || vm.collisions) randomBad++;
    }
    ok(randomBad === 0, `${t.title}: ${randomBad} of 60 random programs print a distance other than the rule's`);
    console.log(`random programs, ${t.title.toLowerCase()}: 60 programs of 0 to 199 colors print the distance the rule gives.`);
  });

  for (const [j, t] of TAPES.entries()) for (const inp of INPUTS) {
    console.log(`${t.title} (${t.file}), ${inp.title.toLowerCase()} (Day-02/${inp.file}):`);
    const colors = S.day2Parse(textLines(read(path.join(DAY_DIR, inp.file))));
    const frames = lensRun("lens", sources[j], colors, t.part);
    const data = S.DATA.tapes.find((d) => d.id === t.id), program = S.compile(data.lines.join("\n"));
    const tape = new S.Tape(program, S.day2Shape(S.day2Parse(S.DATA.inputs[inp.id])), S.day2Lens(program));
    const segs = tape.lens.segments(tape);
    ok(tape.length === frames && segs.length === colors.length + 2, "tape from data.js differs from the run on the files");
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
    console.log(`  tape: ${tape.length} frames, ${segs.length - 2} color passes, ${tape.keys.length} snapshots, ${want.size} backward seeks equal a straight run`);
    if (bin && inp.id === "example") {
      const input = S.day2Shape(colors);
      await compareWithRust(bin, path.join(STONES_DIR, t.file), input, deep, "commented program");
      const n = (await compareWithRust(bin, path.join(STONES_DIR, t.plain), input, false, "plain program")).frames;
      ok(n === frames, `${t.plain} runs ${n} commands, ${t.file} runs ${frames}`);
    }
  }
  if (fs.existsSync(real)) TAPES.forEach((t, j) => {
    console.log(`${t.title} (${t.file}), puzzle input (Day-02/input):`);
    lensRun("puzzle input", sources[j], S.day2Parse(textLines(read(real))), t.part);
  });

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
