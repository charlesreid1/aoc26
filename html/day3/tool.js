#!/usr/bin/env node
// Helper for the Day 3 glass-box viewer.
//
//   node tool.js embed            report whether data.js matches the files it embeds
//   node tool.js embed --write    rewrite data.js
//   node tool.js larger [--maps N]
//                                 report the larger input that N seeded maps give (default 4)
//   node tool.js larger [--maps N] --write
//                                 write that input to Day-03/larger-input
//   node tool.js check            data.js is current, the port passes its own tests
//   node tool.js check --stones /path/to/stones [--deep]
//                                 also compare every frame with the Rust interpreter: commands
//                                 and field, and with --deep the whole stack for the frames
//                                 before an array (A in part 1, G in part 2) reaches the stack
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process"), readline = require("readline");
const S = require("./stones.js");
require("./tape.js");
require("./lens.js");

const HERE = __dirname, DAY_DIR = path.join(HERE, "..", "..", "Day-03"), STONES_DIR = path.join(DAY_DIR, "Stones");
const TAPES = [
  { id: "part1", part: 1, file: "solution_comments.stn", plain: "solution.stn", title: "Part 1", sub: "squares with a tree on every corner" },
  { id: "part2", part: 2, file: "solution2_comments.stn", plain: "solution2.stn", title: "Part 2", sub: "squares at any rotation" },
];
// Each tab plays part 1 on one file and part 2 on one file.
const INPUTS = [
  { id: "example", title: "Example", files: { part1: "example", part2: "example2" } },
  { id: "larger", title: "Larger input", files: { part1: "larger-input", part2: "larger-input" } },
];
const FILES = ["example", "example2", "larger-input"];
const read = (p) => fs.readFileSync(p, "utf8");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const fileLines = (p) => read(p).replace(/\n+$/, "").split("\n");
const EMBEDS = FILES.map((f) => "Day-03/" + f).concat(TAPES.map((t) => "Day-03/Stones/" + t.file));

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
// n seeded maps, each 8 to 13 rows by 8 to 13 columns, with a tree in about 3 cells of 5.
function largerText(n) {
  const next = rng(20261203), maps = [];
  for (let k = 0; k < n; k++) {
    const h = 8 + Math.floor(next() * 6), w = 8 + Math.floor(next() * 6), rows = [];
    for (let r = 0; r < h; r++) { let row = ""; for (let c = 0; c < w; c++) row += next() < 0.6 ? "#" : "."; rows.push(row); }
    maps.push(rows.join("\n"));
  }
  return maps.join("\n\n") + "\n";
}

function larger(args) {
  const at = args.indexOf("--maps"), n = at >= 0 ? Number(args[at + 1]) : 4;
  if (!Number.isInteger(n) || n < 1 || n > 12) { console.log("--maps takes a whole number from 1 to 12."); process.exit(1); }
  const text = largerText(n), maps = S.day3Parse(text.split("\n")), pl = S.day3Plain(maps), file = path.join(DAY_DIR, "larger-input");
  console.log(`${maps.length} maps, ${pl.cells} cells: ${pl.maps.map((m) => `${m.h} x ${m.w}`).join(", ")}`);
  console.log(`part 1: ${pl.total} squares (${pl.maps.map((m) => m.squares).join(" + ")})`);
  const pl2 = S.day3Plain2(maps);
  console.log(`part 2: ${pl2.total} squares (${pl2.maps.map((m) => m.squares).join(" + ")})`);
  if (fs.existsSync(file) && read(file) === text) { console.log("Day-03/larger-input is current."); return; }
  if (!args.includes("--write")) { console.log("Day-03/larger-input differs. Run: node tool.js larger" + (at >= 0 ? ` --maps ${n}` : "") + " --write"); return; }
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

// shape.py and the parser in lens.js print the same numbers, and the rules in solution.py and
// solution_bare.py give the same count. Returns that count.
function pythonCheck(file) {
  const name = path.relative(STONES_DIR, file), maps = S.day3Parse(fileLines(file));
  const got = S.day3Shape(maps).join("\n") + "\n";
  const want = cp.execFileSync("python3", ["shape.py", name], { cwd: STONES_DIR, encoding: "utf8", maxBuffer: 1 << 28 });
  ok(got === want, `${path.basename(file)}: lens.js shapes the maps differently from shape.py`);
  const pl = S.day3Plain(maps), pairs = maps.reduce((s, m) => s + S.day3CountSquares(m), 0);
  ok(pl.total === pairs, `${path.basename(file)}: the rule of solution_bare.py gives ${pl.total}, the rule of solution.py gives ${pairs}`);
  const theirs = cp.execFileSync("python3", ["-c", `from solution_bare import shape, solve\nprint(solve(shape(${JSON.stringify(file)})))`],
    { cwd: path.join(DAY_DIR, "Python"), encoding: "utf8" }).trim();
  ok(String(pl.total) === theirs, `${path.basename(file)}: lens.js counts ${pl.total}, solution_bare.py counts ${theirs}`);
  return pl.total;
}

// Part 2: the rules in solution2.py, solution2_bare.py and lens.js give the same count. Returns that count.
function pythonCheck2(file) {
  const base = path.basename(file), maps = S.day3Parse(fileLines(file));
  const pl = S.day3Plain2(maps), pairs = maps.reduce((s, m) => s + S.day3CountSquares2(m), 0);
  ok(pl.total === pairs, `${base}: the rule of solution2_bare.py in lens.js gives ${pl.total}, the rule of solution2.py gives ${pairs}`);
  const py = (code) => cp.execFileSync("python3", ["-c", code], { cwd: path.join(DAY_DIR, "Python"), encoding: "utf8" }).trim();
  const bare = py(`from solution_bare import shape\nfrom solution2_bare import solve\nprint(solve(shape(${JSON.stringify(file)})))`);
  const pairsPy = py(`from solution import read_maps\nfrom solution2 import count_squares\nprint(sum(count_squares(m) for m in read_maps(${JSON.stringify(file)})))`);
  ok(String(pl.total) === bare, `${base}: lens.js counts ${pl.total}, solution2_bare.py counts ${bare}`);
  ok(String(pl.total) === pairsPy, `${base}: lens.js counts ${pl.total}, solution2.py counts ${pairsPy}`);
  return pl.total;
}

// A short text for one machine state; an array counts as its length and its two ends.
function stateText(vm) {
  const val = (v) => (Array.isArray(v) ? `A${v.length}:${v[0]}:${v[v.length - 1]}` : String(v));
  return JSON.stringify([vm.stack.map(val), vm.sym, vm.maker, [...vm.pos], vm.ip, vm.out, vm.aipLen, vm.aux], (k, v) => (typeof v === "bigint" ? String(v) : v));
}

// The lens against the rule in Day-03/Python/solution_bare.py, at every frame.
function lensRun(label, source, lines) {
  const program = S.compile(source), lens = S.day3Lens(program), maps = S.day3Parse(lines), input = S.day3Shape(maps);
  const pl = S.day3Plain(maps);
  const vm = new S.VM(program, input, lens.after);
  lens.init(vm);
  const lineEnd = (note) => program.notes.map((n, k) => (n === note ? program.lineOps[k][1] : -1)).filter((k) => k >= 0);
  const pictures = new Map();   // op -> names the top of the stack must carry
  const expect = (note, names) => lineEnd(note).forEach((k) => pictures.set(k, names));
  expect("lay out the cell values", ["M", "more", "p", "C0", "R", "C", "w", "T", "a", "A"]);
  expect("d = 1; k = max(R, C), minus the sides that fit", ["T", "a", "k", "d", "A"]);
  expect("TL = A[a], the top-left corner", ["a", "k", "d", "TR", "A", "TL"]);
  expect("BR = A[bl + d], the bottom-right corner", ["Q", "BL", "A", "BR"]);
  expect("d += 1", ["w", "T", "a", "k", "d", "A"]);
  expect("C goes back under w, T and a", ["M", "more", "p", "C0", "R", "C", "w", "T", "a", "A"]);
  expect("more maps?", ["M", "T", "p", "A", "more"]);
  let frames = 0, tBad = 0, pictureFails = 0, cornerBad = 0, cells = 0, passes = 0;
  const miss = (what) => { if (tBad++ < 3) console.log(`  FAIL: ${label} frame ${frames}: ${what}`); };
  for (;;) {
    const st = lens.state(vm);
    if (st.phase === 2 && st.tIdx >= 0 && st.cell >= 0) {
      const want = S.day3Before(pl, st.cell, st.d) + st.sq, got = Number(vm.stack[st.tIdx]);
      if (got !== want) miss(`T is ${got}, the rule gives ${want} at cell ${st.cell}, side ${st.d}`);
    }
    const res = vm.step();
    if (!res) break;
    frames++;
    if (res.side) continue;
    const names = pictures.get(res.op);
    if (names) {
      const got = vm.sym.slice(-names.length);
      if (got.join("|") !== names.join("|") && pictureFails++ < 3) console.log(`  FAIL: ${label} frame ${frames}: stack names ${got.join(" ")}, expected ${names.join(" ")}`);
    }
    const note = program.notes[program.ops[res.op].line];
    if (res.op === program.lineOps[program.ops[res.op].line][1]) {
      if (note === "Q = TL * TR * BL * BR") {
        passes++;
        const a = vm.aux, m = pl.maps[a.mi], g = m.g, i = a.cell - m.base, w = m.w, d = a.d;
        const corners = [g[i], g[i + d], g[i + d * w], g[i + d * w + d]];
        if ([a.tl, a.tr, a.bl, a.br].join() !== corners.join() || a.q !== corners.reduce((x, y) => x * y, 1)) cornerBad++;
      }
      if (note === "drop k and d; a += 1, the next cell") cells++;
    }
  }
  ok(tBad === 0, `${label}: ${tBad} frames where T disagrees with the rule in solution_bare.py`);
  ok(pictureFails === 0, `${label}: ${pictureFails} stack pictures disagree with the lens names`);
  ok(cornerBad === 0, `${label}: ${cornerBad} passes where the corners differ from the map`);
  ok(cells === pl.cells && vm.aux.mi === pl.maps.length - 1 && vm.aux.cm === pl.maps.length - 1 && vm.aux.fin === 1,
    `${label}: the lens counted ${cells} of ${pl.cells} cells, ${vm.aux.mi + 1} and ${vm.aux.cm + 1} of ${pl.maps.length} maps`);
  ok(vm.halt && vm.halt.code === 0, `${label}: exit ${vm.halt ? vm.halt.code + " (" + vm.halt.why + ")" : "none"}`);
  ok(vm.out === pl.total + "\n", `${label}: printed ${JSON.stringify(vm.out)}, the rule in solution_bare.py gives ${pl.total}`);
  ok(vm.collisions === 0, `${label}: ${vm.collisions} collisions`);
  console.log(`  ${label}: ${frames} frames, ${passes} side passes over ${cells} cells, prints ${vm.out.trim()}, T equals the rule in solution_bare.py at every frame`);
  return { frames, cells, passes };
}

// The part 2 lens against the rule in Day-03/Python/solution2_bare.py, at every frame: T, the pair P, Q
// each pass tests, and the two corners each pass reads.
function lensRun2(label, source, lines) {
  const program = S.compile(source), lens = S.day3Lens(program), maps = S.day3Parse(lines), input = S.day3Shape(maps);
  const pl = S.day3Plain2(maps);
  const vm = new S.VM(program, input, lens.after);
  lens.init(vm);
  const lineEnd = (note) => program.notes.map((n, k) => (n === note ? program.lineOps[k][1] : -1)).filter((k) => k >= 0);
  const pictures = new Map();   // op -> names the top of the stack must carry
  const expect = (note, names, j) => lineEnd(note).forEach((k, i) => { if (j === undefined || i === j) pictures.set(k, names); });
  expect("C = NW, the column minus w; no trees yet", ["T", "M", "w", "F", "HW", "K", "NW", "C", "lastRow", "lastAll"]);
  expect("lim = g - (F * m + 1), 1 under the slot of the last row the window reaches", ["lastAll", "n", "x", "f", "g", "lim"]);
  expect("lastRow = g", ["C", "lastRow", "lastAll", "n", "g"]);
  expect("n += 1; more cells? (0 > n)", ["NW", "C", "lastRow", "lastAll", "n", "more"]);
  expect("G ends; stone O to column 4", ["T", "M", "P", "G"]);
  expect("is Q a tree? (0 < Q)", ["Q", "Pn", "more", "lim", "G", "fP", "flag"], 0);
  expect("lay out the pair values", ["T", "M", "more", "Pn", "lim", "cs", "B", "P", "Q", "G", "flag"]);
  expect("cX = G[P + a], the corner beside P", ["lim", "cs", "B", "P", "Q", "a", "G", "cX"]);
  expect("T += 1", ["T", "M", "more", "Pn", "lim", "cs", "B", "P", "Q", "G"]);
  expect("the walk goes on", ["T", "M", "more", "Pn", "lim", "cs", "B", "P", "Q", "G", "flag", "cont"]);
  expect("is Q a tree? (0 < Q)", ["T", "M", "more", "Pn", "lim", "cs", "B", "P", "Q", "G", "flag", "cont"], 1);
  expect("more trees?", ["T", "M", "P", "G", "more"]);
  expect("G goes under T and M; drop P", ["G", "T", "M"]);
  let frames = 0, tBad = 0, pictureFails = 0, pairBad = 0, cornerBad = 0, trees = 0;
  const miss = (what) => { if (tBad++ < 3) console.log(`  FAIL: ${label} frame ${frames}: ${what}`); };
  for (;;) {
    const st = lens.state(vm);
    if (st.tIdx >= 0 && st.pass >= 0) {
      const want = pl.cum[st.pass] + st.sq, got = Number(vm.stack[st.tIdx]);
      if (got !== want) miss(`T is ${got}, the rule gives ${want} at pass ${st.pass}`);
    }
    const res = vm.step();
    if (!res) break;
    frames++;
    if (res.side) continue;
    const names = pictures.get(res.op);
    if (names) {
      const got = vm.sym.slice(-names.length);
      if (got.join("|") !== names.join("|") && pictureFails++ < 3) console.log(`  FAIL: ${label} frame ${frames}: stack names ${got.join(" ")}, expected ${names.join(" ")}`);
    }
    const note = program.notes[program.ops[res.op].line];
    if (res.op === program.lineOps[program.ops[res.op].line][1]) {
      const a = vm.aux, p = pl.passes[a.pass];
      if (note === "Q = G[P], the nearest tree west of P") {
        const t = pl.trees[a.tree];
        if (!t || t.slot !== a.P || t.mi !== a.mi) pairBad++;
        trees++;
      }
      if (note === "fQ = G[Q + 1], f of tree Q" && (!p || p.P !== a.P || p.Q !== a.Q || p.mi !== a.mi)) pairBad++;
      if (note === "cX = G[P + a], the corner beside P" && a.cx !== p.cx) cornerBad++;
      if (note === "cY = G[Q + a], the corner beside Q" && a.cy !== p.cy) cornerBad++;
    }
  }
  ok(tBad === 0, `${label}: ${tBad} frames where T disagrees with the rule in solution2_bare.py`);
  ok(pictureFails === 0, `${label}: ${pictureFails} stack pictures disagree with the lens names`);
  ok(pairBad === 0, `${label}: ${pairBad} trees or passes where P or Q differ from the rule in solution2_bare.py`);
  ok(cornerBad === 0, `${label}: ${cornerBad} corner reads that differ from the rule in solution2_bare.py`);
  ok(trees === pl.trees.length && vm.aux.pass + 1 === pl.passes.length && vm.aux.step === pl.steps && vm.aux.mi === pl.maps.length - 1 && vm.aux.fin === 1,
    `${label}: the lens counted ${trees} of ${pl.trees.length} trees, ${vm.aux.pass + 1} of ${pl.passes.length} passes, ${vm.aux.step} of ${pl.steps} steps, ${vm.aux.mi + 1} of ${pl.maps.length} maps`);
  ok(vm.halt && vm.halt.code === 0, `${label}: exit ${vm.halt ? vm.halt.code + " (" + vm.halt.why + ")" : "none"}`);
  ok(vm.out === pl.total + "\n", `${label}: printed ${JSON.stringify(vm.out)}, the rule in solution2_bare.py gives ${pl.total}`);
  ok(vm.collisions === 0, `${label}: ${vm.collisions} collisions`);
  console.log(`  ${label}: ${frames} frames, ${pl.passes.length} passes and ${pl.steps} steps over ${trees} trees, prints ${vm.out.trim()}, T equals the rule in solution2_bare.py at every frame`);
  return { frames, trees };
}

async function check(args) {
  if (!dataCurrent()) {
    console.log("COMMIT BLOCKED: html/day3/data.js is out of date.");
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
  ok(largerNow === largerText(S.day3Parse(largerNow.split("\n")).length), "Day-03/larger-input differs from the input that \"node tool.js larger\" gives for its map count");

  // The puzzle's example counts, one map at a time and in all.
  const exampleMaps = S.day3Parse(fileLines(path.join(DAY_DIR, "example")));
  const counts = S.day3Plain(exampleMaps).maps.map((m) => m.squares).join(",");
  ok(counts === "1,1,1,1,2,2,2,2,5,30", `Day-03/example: the maps count ${counts}, the puzzle says 1,1,1,1,2,2,2,2,5,30`);
  const example2Maps = S.day3Parse(fileLines(path.join(DAY_DIR, "example2")));
  const counts2 = S.day3Plain2(example2Maps).maps.map((m) => m.squares).join(",");
  ok(counts2 === "1,1,1,1,6,6,5,196", `Day-03/example2: the maps count ${counts2} in part 2, the puzzle says 1,1,1,1,6,6,5,196`);
  const files = FILES.map((f) => path.join(DAY_DIR, f)).concat(fs.existsSync(real) ? [real] : []);
  for (const file of files) {
    console.log(`${path.basename(file)}: shape.py and lens.js print the same numbers; solution.py, solution_bare.py and lens.js all count ${pythonCheck(file)}`);
    console.log(`${path.basename(file)}: solution2.py, solution2_bare.py and lens.js all count ${pythonCheck2(file)} in part 2`);
  }

  const sources = TAPES.map((t) => read(path.join(STONES_DIR, t.file)));
  const rule = (part, maps) => (part === 1 ? S.day3Plain(maps) : S.day3Plain2(maps)).total;
  // Random inputs run straight through both programs: the printed count against the rule.
  const next = rng(2026);
  const randomBad = [0, 0];
  for (let k = 0; k < 60; k++) {
    const maps = [];
    for (let m = 1 + Math.floor(next() * 3); m > 0; m--) {
      const h = 1 + Math.floor(next() * 8), w = 1 + Math.floor(next() * 8), p = next(), rows = [];
      for (let r = 0; r < h; r++) { let row = ""; for (let c = 0; c < w; c++) row += next() < p ? "#" : "."; rows.push(row); }
      maps.push(rows);
    }
    TAPES.forEach((t, j) => {
      const vm = new S.VM(S.compile(sources[j]), S.day3Shape(maps));
      while (vm.step());
      if (vm.out !== rule(t.part, maps) + "\n" || vm.halt.code !== 0 || vm.collisions) randomBad[j]++;
    });
  }
  TAPES.forEach((t, j) => ok(randomBad[j] === 0, `${t.title}: ${randomBad[j]} of 60 random inputs print a count other than the rule's`));
  console.log("random inputs: 60 inputs of 1 to 3 maps, 1 to 8 rows by 1 to 8 columns; both programs print the count their rule gives.");

  for (const [j, t] of TAPES.entries()) {
    const source = sources[j];
    for (const inp of INPUTS) {
      const file = inp.files[t.id];
      console.log(`${t.title} (${t.file}), ${inp.title.toLowerCase()} (Day-03/${file}):`);
      const lines = fileLines(path.join(DAY_DIR, file));
      const run = t.part === 1 ? lensRun("lens", source, lines) : lensRun2("lens", source, lines);
      const data = S.DATA.tapes.find((d) => d.id === t.id), program = S.compile(data.lines.join("\n"));
      const input = S.day3Shape(S.day3Parse(S.DATA.files[file]));
      const tape = new S.Tape(program, input, S.day3Lens(program));
      const segs = tape.lens.segments(tape), count = (kind) => segs.filter((g) => g.kind === kind).length;
      const nMaps = S.day3Parse(lines).length;
      const shapeOk = t.part === 1 ? count("cell") === run.cells && count("copy") === nMaps && count("map") === nMaps
        : count("tree") === run.trees && count("build") === nMaps && count("walk") === nMaps;
      ok(tape.length === run.frames && shapeOk && count("print") === 1, "tape from data.js differs from the run on the files");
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
      const unit = t.part === 1 ? plural(count("cell"), "cell") : plural(count("tree"), "tree");
      console.log(`  tape: ${tape.length} frames, ${unit}, ${tape.keys.length} snapshots, ${want.size} backward seeks equal a straight run`);
      if (bin && inp.id === "example") {
        const firstArray = (() => {
          const vm = new S.VM(program, input);
          while (vm.step()) if (vm.stack.slice(3).some(Array.isArray)) return vm.frame - 1;
          return vm.frame;
        })();
        if (deep) await compareWithRust(bin, path.join(STONES_DIR, t.file), input, true, "commented program", firstArray);
        await compareWithRust(bin, path.join(STONES_DIR, t.file), input, false, "commented program");
        const n = (await compareWithRust(bin, path.join(STONES_DIR, t.plain), input, false, "plain program")).frames;
        ok(n === run.frames, `${t.plain} runs ${n} commands, ${t.file} runs ${run.frames}`);
      }
    }
    if (fs.existsSync(real)) {
      console.log(`${t.title} (${t.file}), puzzle input (Day-03/input):`);
      (t.part === 1 ? lensRun : lensRun2)("puzzle input", source, fileLines(real));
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
else console.log(read(__filename).split("\n").slice(1, 14).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
