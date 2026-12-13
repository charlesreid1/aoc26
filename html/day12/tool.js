#!/usr/bin/env node
// Helper for the Day 12 glass-box viewer.
//
//   node tool.js embed            report whether data.js matches the files it embeds
//   node tool.js embed --write    rewrite data.js
//   node tool.js schematic        report the schematic that the room drawings in this file give
//   node tool.js schematic --write
//                                 write that schematic to Day-12/small-input
//   node tool.js larger           report the 12-room input that the seeded maze generator in this file gives
//   node tool.js larger --write   write that input to Day-12/larger-input
//   node tool.js check            data.js is current, the port passes its own tests
//   node tool.js check --stones /path/to/stones [--deep]
//                                 also compare every frame with the Rust interpreter: commands
//                                 and field, and with --deep the whole stack for the frames
//                                 before the first array reaches the stack
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process"), readline = require("readline");
const S = require("./stones.js");
require("./tape.js");
require("./lens.js");

const HERE = __dirname, DAY_DIR = path.join(HERE, "..", "..", "Day-12"), STONES_DIR = path.join(DAY_DIR, "Stones");
const TAPES = [
  { id: "solution", file: "solution_comments.stn", plain: "solution.stn", title: "Day 12", sub: "fewest steps from the left column to the right column" },
];
const INPUTS = [
  { id: "small", file: "small-input", title: "Small input" },
  { id: "larger", file: "larger-input", title: "Larger input" },
];
const read = (p) => fs.readFileSync(p, "utf8");
const fileLines = (p) => read(p).replace(/\n+$/, "").split("\n");
const EMBEDS = INPUTS.map((i) => "Day-12/" + i.file).concat(TAPES.map((t) => "Day-12/Stones/" + t.file));

// ---- embed ----------------------------------------------------------------------------------

function dataText() {
  const data = {
    inputs: Object.fromEntries(INPUTS.map((i) => [i.id, fileLines(path.join(DAY_DIR, i.file))])),
    tapes: TAPES.map((t) => ({ id: t.id, file: t.file, title: t.title, sub: t.sub,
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

// ---- small schematic ----------------------------------------------------------------------------

// Each grid is drawn as lines between points of a 9 by 9 lattice: point [i, j] is cell (2i + 1, 2j + 1), a letter is a doorway cell.
// A mundane grid opens the cells on its lines. A diagram has room T where a line passes left to right, room 4 on a line's other cells, room 0 elsewhere.
const SIZE = 19;
const DOOR = { L: [9, 0], R: [9, 18], U: [0, 9], D: [18, 9] };
const ROOMS = [
  { name: "T",
    diagram: [["L", [4, 0], [4, 2], [2, 2], [2, 5], [6, 5], [6, 7], [4, 7], [4, 8], "R"]],
    mundane: [["L", [4, 0], [4, 3], [6, 3], [6, 6], [4, 6], [4, 8], "R"], ["U", [0, 4], [0, 2]], ["D", [8, 4], [8, 6]]] },
  { name: "4",
    diagram: [["L", [4, 0], [4, 8], "R"], ["U", [0, 4], [2, 4], [2, 2], [4, 2]], ["D", [8, 4], [6, 4], [6, 6], [4, 6]]],
    mundane: [["U", [0, 4], [8, 4], "D"], ["L", [4, 0], [4, 2], [2, 2], [2, 4]], ["R", [4, 8], [4, 6], [6, 6], [6, 4]]] },
  { name: "0",
    diagram: [["L", [4, 0], [4, 1]], ["R", [4, 8], [4, 7]], ["U", [0, 4], [1, 4]], ["D", [8, 4], [7, 4]]],
    mundane: [["L", [4, 0], [4, 1]], ["R", [4, 8], [4, 7]], ["U", [0, 4], [1, 4]], ["D", [8, 4], [7, 4]]] },
];

// The cells of the lines, as a set of cell indices.
function cellsOf(lines) {
  const on = new Set();
  for (const line of lines) {
    let prev = null;
    for (const pt of line) {
      if (typeof pt === "string") { on.add(DOOR[pt][0] * SIZE + DOOR[pt][1]); continue; }
      const cur = [2 * pt[0] + 1, 2 * pt[1] + 1];
      if (prev && prev[0] !== cur[0] && prev[1] !== cur[1]) throw new Error(`a line turns between ${JSON.stringify(pt)} and the point before`);
      const n = prev ? Math.abs(cur[0] - prev[0]) + Math.abs(cur[1] - prev[1]) : 0;
      for (let k = prev ? 1 : 0; k <= n; k++) {
        const from = prev || cur;
        on.add((from[0] + Math.sign(cur[0] - from[0]) * k) * SIZE + from[1] + Math.sign(cur[1] - from[1]) * k);
      }
      prev = cur;
    }
  }
  return on;
}
function rows(cell) {
  const out = [];
  for (let i = 0; i < SIZE; i++) { let r = ""; for (let j = 0; j < SIZE; j++) r += cell(i, j); out.push(r); }
  return out;
}
function schematicLines() {
  const text = [];
  for (const room of ROOMS) {
    const dg = cellsOf(room.diagram), open = cellsOf(room.mundane);
    const on = (i, j) => i >= 0 && j >= 0 && i < SIZE && j < SIZE && dg.has(i * SIZE + j);
    const upDown = (i, j) => on(i - 1, j) || on(i + 1, j) || ((i === 0 || i === SIZE - 1) && j === SIZE >> 1);
    text.push(`Room "${room.name}":`, "", ...rows((i, j) => (!on(i, j) ? "0" : upDown(i, j) ? "4" : "T")), "",
      ...rows((i, j) => (open.has(i * SIZE + j) ? "." : "#")), "", "");
  }
  return text.slice(0, -2);
}

function schematic(args) {
  const lines = schematicLines(), file = path.join(DAY_DIR, "small-input");
  const sch = S.day12Parse(lines), { pattern } = S.day12Check(sch), tabs = S.day12Tables(sch, 10), t = sch.names.indexOf("T");
  sch.names.forEach((name, r) => {
    const joined = S.DAY12_PAIRS.filter(([a, b]) => pattern[r][a][b]).map(([a, b]) => S.DAY12_SIDES[a] + S.DAY12_SIDES[b]);
    console.log(`room ${name}: ${joined.length ? "joins " + joined.join(" ") : "joins no doorways"}`);
  });
  console.log(`steps from the left doorway of room T to its right doorway, level 0 to 9: ${tabs.slice(1).map((tab) => tab[16 * t + 1] - 1n).join(" ")}`);
  const text = lines.join("\n") + "\n";
  if (fs.existsSync(file) && read(file) === text) { console.log("Day-12/small-input is current."); return; }
  if (!args.includes("--write")) { console.log("Day-12/small-input differs. Run: node tool.js schematic --write"); return; }
  fs.writeFileSync(file, text);
  console.log(`wrote ${file}. Then run: node tool.js embed --write`);
}

// ---- larger input -------------------------------------------------------------------------------

// The puzzle input has 36 rooms, three for each set of doorways a room can join: none, one of six
// pairs, one of four triples, or all four. The larger input keeps one room per set, named by its shape.
// Every mundane grid and every diagram is a random spanning forest, as in the puzzle input: a mundane
// grid's forest joins the 9 x 9 lattice of open cells, a diagram's forest joins its 19 x 19 tiles, and
// each tile names the room that joins the sides its forest edges leave through.
const LARGER_ROOMS = [
  ["T", "LR"], ["I", "UD"], ["L", "RU"], ["J", "LU"], ["r", "RD"], ["7", "LD"],
  ["A", "LRU"], ["Y", "LRD"], ["E", "RUD"], ["3", "LUD"], ["4", "LRUD"], ["0", ""],
];

function rng(seed) {
  return (k) => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * k);
  };
}

// A random spanning forest of a k x k grid of nodes by Kruskal's algorithm. The middle nodes of the
// sides in `joined` share one tree, and the middle node of each other side has a tree of its own.
// Returns, per node, the sides its forest edges leave through, as a string in LRUD order. Kruskal's
// passages cross a diagram in about as many tiles as the puzzle input's passages, so every walk frame
// of the larger input fits in 64 bits.
function forest(k, joined, rand) {
  const N = k * k, c = k >> 1, mid = { L: c * k, R: c * k + k - 1, U: c, D: (k - 1) * k + c };
  for (;;) {
    const up = Array.from({ length: N }, (_, v) => v), label = new Int8Array(N).fill(-1), sides = Array.from({ length: N }, () => new Set());
    const find = (x) => { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; };
    [..."LRUD"].forEach((s, q) => { label[mid[s]] = joined.includes(s) ? 0 : q + 1; });
    const edges = [];
    for (let v = 0; v < N; v++) { if (v % k < k - 1) edges.push([v, v + 1]); if (v + k < N) edges.push([v, v + k]); }
    for (let q = edges.length - 1; q > 0; q--) { const z = rand(q + 1); [edges[q], edges[z]] = [edges[z], edges[q]]; }
    for (const [u, v] of edges) {
      const a = find(u), b = find(v);
      if (a === b || (label[a] >= 0 && label[b] >= 0 && label[a] !== label[b])) continue;
      up[a] = b; if (label[b] < 0) label[b] = label[a];
      const across = v - u === 1 ? ["R", "L"] : ["D", "U"];
      sides[u].add(across[0]); sides[v].add(across[1]);
    }
    // Trees of other sides can cut the joined middles apart; then draw the forest again.
    const shared = [...joined].map((s) => find(mid[s]));
    if (shared.every((x) => x === shared[0])) return sides.map((set) => [..."LRUD"].filter((s) => set.has(s)).join(""));
  }
}

function largerLines() {
  const rand = rng(20261212), byJoin = new Map(LARGER_ROOMS.map(([name, join]) => [join, name])), text = [];
  for (const [name, join] of LARGER_ROOMS) {
    const tiles = forest(SIZE, join, rand), lattice = forest(9, join, rand), mid = SIZE >> 1;
    const outer = { [mid * SIZE]: "L", [mid * SIZE + SIZE - 1]: "R", [mid]: "U", [(SIZE - 1) * SIZE + mid]: "D" };
    const diagram = rows((i, j) => {
      const at = i * SIZE + j, s = new Set(tiles[at] + (outer[at] || ""));
      const key = [..."LRUD"].filter((x) => s.has(x)).join("");
      return key.length < 2 ? "0" : byJoin.get(key);
    });
    const open = new Set(Object.values(DOOR).map(([i, j]) => i * SIZE + j));
    lattice.forEach((s, v) => {
      const i = 2 * Math.floor(v / 9) + 1, j = 2 * (v % 9) + 1;
      open.add(i * SIZE + j);
      if (s.includes("R")) open.add(i * SIZE + j + 1);
      if (s.includes("D")) open.add((i + 1) * SIZE + j);
    });
    text.push(`Room "${name}":`, "", ...diagram, "", ...rows((i, j) => (open.has(i * SIZE + j) ? "." : "#")), "", "");
  }
  return text.slice(0, -2);
}

function larger(args) {
  const lines = largerLines(), file = path.join(DAY_DIR, "larger-input");
  const sch = S.day12Parse(lines), tabs = S.day12Tables(sch, 10), t = sch.names.indexOf("T");
  console.log(`${sch.names.length} rooms: ${LARGER_ROOMS.map(([name, join]) => `${name} ${join || "none"}`).join(", ")}`);
  console.log(`steps from the left doorway of room T to its right doorway, level 0 to 9: ${tabs.slice(1).map((tab) => tab[16 * t + 1] - 1n).join(" ")}`);
  const text = lines.join("\n") + "\n";
  if (fs.existsSync(file) && read(file) === text) { console.log("Day-12/larger-input is current."); return; }
  if (!args.includes("--write")) { console.log("Day-12/larger-input differs. Run: node tool.js larger --write"); return; }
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

// shape.py and the parser in lens.js must print the same numbers, and the table rule in lens.js
// must give the answer that solve() in solution_stones.py gives.
function pythonCheck(file) {
  const name = path.basename(file), sch = S.day12Parse(fileLines(file));
  const got = S.day12Shape(sch).join("\n") + "\n";
  const want = cp.execFileSync("python3", ["shape.py", name], { cwd: STONES_DIR, encoding: "utf8", maxBuffer: 1 << 28 });
  ok(got === want, `${name}: lens.js shapes the schematic differently from shape.py`);
  const levels = S.day12Lens(S.compile(read(path.join(STONES_DIR, TAPES[0].file)))).levels;
  const mine = S.day12Tables(sch, levels)[levels][16 * sch.names.indexOf("T") + 1] - 1n;
  const theirs = cp.execFileSync("python3", ["-c", `from solution_stones import shape, solve\nprint(solve(shape(${JSON.stringify(name)})))`],
    { cwd: path.join(DAY_DIR, "Python"), encoding: "utf8" }).trim();
  ok(String(mine) === theirs, `${name}: the table rule in lens.js gives ${mine}, solution_stones.py gives ${theirs}`);
  return mine;
}

// A short text for one machine state; an array counts as its length and its two ends.
function stateText(vm) {
  const val = (v) => (Array.isArray(v) ? `A${v.length}:${v[0]}:${v[v.length - 1]}` : String(v));
  return JSON.stringify([vm.stack.map(val), vm.sym, vm.maker, [...vm.pos], vm.ip, vm.out, vm.aipLen, vm.aux], (k, v) => (typeof v === "bigint" ? String(v) : v));
}

// The lens against the rule in Day-12/Python/solution_stones.py, at every frame.
function lensRun(label, source, lines) {
  const program = S.compile(source), lens = S.day12Lens(program), sch = S.day12Parse(lines), input = S.day12Shape(sch);
  const { diags, cells } = S.day12Check(sch), want = S.day12Tables(sch, lens.levels), N = sch.names.length, T = sch.names.indexOf("T");
  const vm = new S.VM(program, input, lens.after);
  lens.init(vm);
  const lineEnd = (note) => program.notes.map((n, k) => (n === note ? program.lineOps[k][1] : -1)).filter((k) => k >= 0);
  const pictures = new Map();   // op -> names the top of the stack must carry, null for any name
  const expect = (note, names) => lineEnd(note).forEach((k) => pictures.set(k, names));
  expect("fd TAB INFO fn", ["fd", "TAB", "INFO", "fn"]);
  expect("rb = INFO[fn], the row offset", ["fd", "TAB", "strip", "INFO", "rb"]);
  expect("INFO fd strip TAB rb", ["INFO", "fd", "strip", "TAB", "rb"]);
  expect("INFO TAB fd strip and the four steps", ["INFO", "TAB", "fd", "strip", null, null, null, null]);
  expect("flag 1", ["INFO", "TAB", "flag"]);
  expect("drop a frame distance", ["INFO", "TAB", "res"]);
  expect("INFO and TAB back on top", ["k", "RB", "R16", "INFO", "TAB"]);
  expect("the table ends; the old table goes under ROOMS", ["old", "ROOMS", "T16", "INFO", "TAB"]);
  const stepNames = new Set(["wL", "wR", "wU", "wD"]);
  const area = lens.padSize * lens.padSize;
  // reach[walk]: the distance of every doorway the rule in solution_stones.py reaches from the
  // walk's first doorway, keyed by cell * 4 + side in the grid without its border ring.
  const reach = [];
  const rule = (w) => {
    if (reach[w]) return reach[w];
    const walk = lens.rec.walks[w], size = walk.level ? sch.n : sch.m, types = walk.level ? diags[walk.room] : cells[walk.room], mid = size >> 1;
    const first = [mid * size, mid * size + size - 1, mid, (size - 1) * size + mid][walk.s];
    const m = new Map(), stack = [[0n, first * 4 + walk.s]];
    while (stack.length) {
      const [d, node] = stack.pop(), cell = node >> 2, e = node & 3, i = Math.floor(cell / size), j = cell % size;
      m.set(node, d);
      for (let y = 0; y < 4; y++) {
        const step = want[walk.level][types[cell] * 16 + e * 4 + y];
        if (y === e || step === 0n) continue;
        const ni = i + (y === 3) - (y === 2), nj = j + (y === 1) - (y === 0);
        if (ni < 0 || nj < 0 || ni >= size || nj >= size) m.set(`out${y}:${ni}:${nj}`, d + step);
        else stack.push([d + step, (ni * size + nj) * 4 + [1, 0, 3, 2][y]]);
      }
    }
    return (reach[w] = m);
  };
  let frames = 0, bad = 0, pictureFails = 0, looked = 0, visits = 0, events = 0;
  const miss = (what) => { if (bad++ < 5) console.log(`  FAIL: ${label} frame ${frames}: ${what}`); };
  // A frame of walk w with a cell must lie in the walk's room and grid, at the distance the rule gives.
  const seen = (w, ev, what) => {
    const walk = lens.rec.walks[w], size = walk.level ? sch.n : sch.m, c = lens.node(ev.n);
    if (!c) { if (ev.d !== 0n || (ev.n !== 2 * walk.t && ev.n !== 9 ** 8)) miss(`${what} has node ${ev.n} and distance ${ev.d}`); return; }
    if (c.room !== walk.room || c.grid !== (walk.level ? 0 : 1)) { miss(`${what} is in room ${c.room} grid ${c.grid}, the walk is in room ${walk.room}`); return; }
    const inside = c.i >= 1 && c.j >= 1 && c.i <= size && c.j <= size;
    const key = inside ? ((c.i - 1) * size + c.j - 1) * 4 + c.side : `out${[1, 0, 3, 2][c.side]}:${c.i - 1}:${c.j - 1}`;
    if (rule(w).get(key) !== ev.d) miss(`${what} at row ${c.i} column ${c.j} side ${c.side} has distance ${ev.d}, the rule gives ${rule(w).get(key)}`);
  };
  for (;;) {
    const res = vm.step();
    if (!res) break;
    frames++;
    const a = vm.aux, names = pictures.get(res.op);
    if (names) {
      const got = vm.sym.slice(-names.length);
      const same = got.length === names.length && names.every((s, k) => (s === null ? stepNames.has(got[k]) : got[k] === s));
      if (!same && pictureFails++ < 3) console.log(`  FAIL: ${label} frame ${frames}: stack names ${got.join(" ")}, expected ${names.map((s) => s || "step").join(" ")}`);
    }
    // The stack is at rest after the last command of a program line.
    if (res.side || vm.queue.length || res.op !== program.lineOps[program.ops[res.op].line][1]) continue;
    looked++;
    const z = lens.zones(vm);
    for (let k = 0; k < a.done; k++) if (vm.stack[z.tables[0] + k] !== lens.rec.tables[k]) miss(`stack index ${z.tables[0] + k} does not hold the table before level ${k}`);
    if (a.nf > 0) {
      const { waiting } = lens.frames(a.w, vm.frame);
      if (waiting.length !== a.nf || z.frames[1] - z.frames[0] !== 2 * a.nf) miss(`the record has ${waiting.length} frames, the lens counts ${a.nf}`);
      waiting.forEach((ev, k) => {
        if (vm.stack[z.frames[0] + 2 * k] !== ev.d || vm.stack[z.frames[0] + 2 * k + 1] !== BigInt(ev.n)) miss(`frame ${k} of the walk is ${vm.stack[z.frames[0] + 2 * k]} ${vm.stack[z.frames[0] + 2 * k + 1]} on the stack, ${ev.d} ${ev.n} in the record`);
      });
    }
    if (a.nf > 0 && (vm.sym[z.room[0]] !== "k" || vm.sym[z.room[0] + 1] !== "RB" || vm.sym[z.room[0] + 2] !== "R16")) miss(`the room values start with ${vm.sym.slice(z.room[0], z.room[0] + 3).join(" ")}`);
    if (a.inRoom && (vm.sym[z.counts[0]] !== "ROOMS" || vm.sym[z.counts[0] + 1] !== "T16")) miss(`the counts are named ${vm.sym.slice(z.counts[0], z.counts[1]).join(" ")}`);
  }
  lens.rec.walks.forEach((walk, w) => {
    walk.events.forEach((ev) => { events++; if (ev.k < 2) seen(w, ev, ev.k ? "a frame a pass took" : "a frame that went on the stack"); });
    const left = lens.frames(w, walk.f1);
    if (left.waiting.length || left.hand) miss(`walk ${w} ends with ${left.waiting.length} frames in its record`);
  });
  const rec = lens.rec;
  let tableBad = 0, resultBad = 0, results = 0;
  for (let k = 0; k <= lens.levels; k++) {
    const t = rec.tables[k];
    if (!t || t.length !== want[k].length || t.some((v, i) => v !== want[k][i])) tableBad++;
  }
  for (let level = 0; level < lens.levels; level++) for (let r = 0; r < N; r++) S.DAY12_PAIRS.forEach(([s, t], i) => {
    const got = rec.results[level] && rec.results[level][r] && rec.results[level][r][i];
    results++;
    if (!got || got.v !== want[level + 1][16 * r + 4 * s + t]) resultBad++;
  });
  rec.walks.forEach((w) => { visits += w.visits.length; if (w.res !== want[w.level + 1][16 * w.room + 4 * w.s + w.t]) resultBad++; });
  const answer = want[lens.levels][16 * T + 1] - 1n;
  ok(bad === 0, `${label}: ${bad} frames where the stack disagrees with the rule in solution_stones.py`);
  ok(pictureFails === 0, `${label}: ${pictureFails} stack pictures disagree with the lens names`);
  ok(tableBad === 0, `${label}: ${tableBad} tables the lens kept differ from the rule in solution_stones.py`);
  ok(resultBad === 0, `${label}: ${resultBad} walk results the lens kept differ from the rule in solution_stones.py`);
  ok(vm.aux.done === lens.levels, `${label}: the lens counted ${vm.aux.done} of ${lens.levels} levels`);
  ok(vm.halt && vm.halt.code === 0, `${label}: exit ${vm.halt ? vm.halt.code + " (" + vm.halt.why + ")" : "none"}`);
  ok(vm.out === answer + "\n", `${label}: printed ${JSON.stringify(vm.out)}, the rule in solution_stones.py gives ${answer}`);
  ok(vm.collisions === 0, `${label}: ${vm.collisions} collisions`);
  console.log(`  ${label}: ${frames} frames, prints ${vm.out.trim()}; ${lens.levels + 1} tables, ${results} walk results and the distance of ` +
    `every walk frame (${visits} frames taken in ${rec.walks.length} walks) equal the rule in solution_stones.py`);
  console.log(`  ${label}: the frames in the walk records equal the frames on the stack after each of ${looked} program lines`);
  return { frames, walks: rec.walks.length };
}

async function check(args) {
  if (!dataCurrent()) {
    console.log("COMMIT BLOCKED: html/day12/data.js is out of date.");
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
  ok(read(path.join(DAY_DIR, "small-input")) === schematicLines().join("\n") + "\n", "Day-12/small-input differs from the schematic that \"node tool.js schematic\" gives");
  ok(read(path.join(DAY_DIR, "larger-input")) === largerLines().join("\n") + "\n", "Day-12/larger-input differs from the rooms that \"node tool.js larger\" gives");
  for (const file of INPUTS.map((i) => path.join(DAY_DIR, i.file)).concat(fs.existsSync(real) ? [real] : [])) {
    console.log(`${path.basename(file)}: shape.py and lens.js print the same numbers; solution_stones.py and the table rule in lens.js both give ${pythonCheck(file)}`);
  }
  let example = "";
  try { S.day12Check(S.day12Parse(fileLines(path.join(DAY_DIR, "example")))); } catch (e) { example = e.message; }
  ok(example === "the table method does not apply to this input", `Day-12/example: lens.js says "${example}", shape.py says "the table method does not apply to this input"`);

  for (const t of TAPES) {
    const source = read(path.join(STONES_DIR, t.file));
    for (const inp of INPUTS) {
      console.log(`${t.title} (${t.file}), ${inp.title.toLowerCase()} (Day-12/${inp.file}):`);
      const lines = fileLines(path.join(DAY_DIR, inp.file));
      const run = lensRun("lens", source, lines);
      const data = S.DATA.tapes.find((d) => d.id === t.id), program = S.compile(data.lines.join("\n"));
      const input = S.day12Shape(S.day12Parse(S.DATA.inputs[inp.id]));
      const tape = new S.Tape(program, input, S.day12Lens(program));
      const segs = tape.lens.segments(tape), count = (kind) => segs.filter((g) => g.kind === kind).length;
      ok(tape.length === run.frames && count("walk") === run.walks, "tape from data.js differs from the run on the files");
      ok(count("level") === tape.lens.levels && count("store") === tape.lens.levels * S.day12Parse(lines).names.length && count("print") === 1,
        `segments: ${count("level")} levels, ${count("store")} table rows, ${count("print")} print`);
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
      console.log(`  tape: ${tape.length} frames, ${count("walk")} walks, ${tape.keys.length} snapshots, ${want.size} backward seeks equal a straight run`);
      if (bin) {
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
else if (cmd === "schematic") schematic(rest);
else if (cmd === "larger") larger(rest);
else if (cmd === "check") check(rest);
else console.log(read(__filename).split("\n").slice(1, 15).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
