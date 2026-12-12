// A JavaScript port of the stones interpreter (https://github.com/zphixon/stones, commit 5bbcf39):
// scanner, compiler, field and virtual machine. VM.step runs one command. Each stack value also
// carries the stone that computed it (maker) and a name or expression (sym).
(function (root) {
  "use strict";
  const S = root.Stones || (root.Stones = {});

  const COLORS = ["", "red", "orange", "yellow", "green", "blue", "purple"];  // index = weight
  const DIRS = ["up", "down", "left", "right"];
  const NUMS = ["", "one", "two", "three"];
  const UP = 0, DOWN = 1, LEFT = 2, RIGHT = 3, PURPLE = 6;
  const W = 12, H = 6;
  const I64_MIN = -(2n ** 63n), I64_MAX = 2n ** 63n - 1n;
  const KEYWORDS = new Map();
  COLORS.forEach((w, i) => { if (i) KEYWORDS.set(w, ["c", i]); });
  DIRS.forEach((w, i) => KEYWORDS.set(w, ["d", i]));
  NUMS.forEach((w, i) => { if (i) KEYWORDS.set(w, ["n", i]); });

  // ---- scanner and compiler ------------------------------------------------------------

  // Whitespace-separated words; only the 13 keywords are code, every other word is skipped.
  function scan(lines) {
    const toks = [];
    lines.forEach((text, line) => {
      const re = /\S+/g;
      let m;
      while ((m = re.exec(text))) {
        const k = KEYWORDS.get(m[0]);
        if (k) toks.push({ kind: k[0], val: k[1], text: m[0], line, col: m.index, end: m.index + m[0].length });
      }
    });
    return toks;
  }

  function opcode(color, dir, num) {
    switch (color) {
      case 1:
        if (num === 3 && dir >= LEFT) return { code: "bool", arg: dir === LEFT };
        return { code: "num", arg: BigInt((num - 1) * 4 + dir) };
      case 2: return { code: (num === 1 ? ["arrStart", "arrAppend", "arrPush", "nth"] : ["eq", "gt", "lt", "quine"])[dir], arg: null };
      case 3: return { code: ["mul", "add", "sub", "div"][dir], arg: null };
      case 4: return { code: ["roll", "dup", "drop", "not"][dir], arg: null };
      case 5: return { code: ["print", "input", "printc", "swap"][dir], arg: null };
    }
    throw new Error("purple has no opcode of its own");
  }

  const LABELS = {
    arrStart: "start array", arrAppend: "append to array", arrPush: "push array", nth: "array element",
    eq: "top == below", gt: "top > below", lt: "top < below", quine: "print source", mul: "top * below",
    add: "top + below", sub: "top - below", div: "top / below", roll: "roll", dup: "copy top",
    drop: "drop top", not: "not", print: "print number", input: "read input", printc: "print character",
    swap: "swap", jmp: "else", jb: "loop end",
  };

  function commandText(c) {
    return COLORS[c.color] + " " + DIRS[c.dir] + (c.num ? " " + NUMS[c.num] : "");
  }

  // compile(source) -> { source, lines, notes, toks, ops, blocks, opBlock, lineOps }. Jumps follow src/lib.rs:
  // a false "jf" lands on arg + 1, and the purple right that closes an if compiles to nothing.
  function compile(source) {
    const lines = source.split("\n");
    const toks = scan(lines);
    const ops = [], blocks = [];
    let i = 0;
    const fail = (why, t) => { throw new Error(why + (t ? ` (line ${t.line + 1})` : "")); };

    function command() {
      const t0 = toks[i++];
      if (!t0) fail("the program ends in the middle of a block or command");
      if (t0.kind !== "c") fail(`expected a color, got "${t0.text}"`, t0);
      const t1 = toks[i++];
      if (!t1) fail("the program ends in the middle of a command", t0);
      if (t1.kind !== "d") fail(`expected a direction, got "${t1.text}"`, t1);
      let num = 0, ntok = 2;
      if (t0.val <= 2) {
        const t2 = toks[i++];
        if (!t2) fail("the program ends in the middle of a command", t0);
        if (t2.kind !== "n") fail(`expected one, two or three, got "${t2.text}"`, t2);
        if (t0.val === 2 && t2.val === 3) fail("orange takes one or two", t2);
        num = t2.val; ntok = 3;
      }
      return { color: t0.val, dir: t1.val, num, tok: i - ntok, ntok, line: t0.line };
    }

    // Returns null after a plain statement, or the purple right / purple down that ends a block.
    function statement(block) {
      const c = command();
      if (c.color === PURPLE && c.dir === UP) { parseIf(c, block); return null; }
      if (c.color === PURPLE && c.dir === LEFT) { parseLoop(c, block); return null; }
      if (c.color === PURPLE) {
        if (block < 0) fail(`purple ${DIRS[c.dir]} without a purple up or purple left`, toks[c.tok]);
        return c;
      }
      ops.push(Object.assign(c, opcode(c.color, c.dir, c.num)));
      return null;
    }

    function parseLoop(c, parent) {
      const b = blocks.length, begin = ops.length;
      blocks.push({ kind: "loop", begin, parent, line: c.line, elseOp: -1 });
      ops.push(null);
      let end;
      for (;;) {
        end = statement(b);
        if (!end) continue;
        if (end.dir === RIGHT) break;
        fail("purple down inside a loop body: the interpreter panics while compiling", toks[end.tok]);
      }
      ops.push(Object.assign(end, { code: "jb", arg: begin + 1 }));
      ops[begin] = Object.assign(c, { code: "jf", arg: ops.length });
      blocks[b].last = ops.length;      // one past the loop's own ops
      blocks[b].endTok = end.tok;
    }

    function parseIf(c, parent) {
      const b = blocks.length, begin = ops.length;
      blocks.push({ kind: "if", begin, parent, line: c.line, elseOp: -1 });
      ops.push(null);
      let end;
      for (;;) { end = statement(b); if (end) break; }
      ops[begin] = Object.assign(c, { code: "jf", arg: ops.length });
      if (end.dir === DOWN) {
        const e = ops.length, els = end;
        blocks[b].elseOp = e;
        ops.push(null);
        for (;;) {
          end = statement(b);
          if (!end) continue;
          if (end.dir === RIGHT) break;
          fail("a second purple down in one if: the interpreter panics while compiling", toks[end.tok]);
        }
        ops[e] = Object.assign(els, { code: "jmp", arg: ops.length });
      }
      blocks[b].last = ops.length;
      blocks[b].endTok = end.tok;
    }

    while (i < toks.length) statement(-1);

    const opBlock = new Int16Array(ops.length).fill(-1);
    blocks.forEach((b, k) => { for (let j = b.begin; j < b.last; j++) opBlock[j] = k; });  // inner blocks come later
    const loopOf = new Map();   // op index of a loop's begin or end -> block index
    blocks.forEach((b, k) => { if (b.kind === "loop") { loopOf.set(b.begin, k); loopOf.set(b.last - 1, k); } });
    ops.forEach((op, k) => {
      op.text = commandText(op);
      if (op.code === "num" || op.code === "bool") op.label = "push " + op.arg;
      else if (op.code === "jf") op.label = loopOf.has(k) ? "loop" : "if";
      else op.label = LABELS[op.code];
      op.loop = loopOf.has(k) ? loopOf.get(k) : -1;
    });

    // A line's note is the text after its last keyword; lineOps holds each line's first and last op.
    const lastEnd = new Int32Array(lines.length);
    toks.forEach((t) => { lastEnd[t.line] = t.end; });
    const notes = lines.map((text, k) => text.slice(lastEnd[k]).trim());
    const lineOps = lines.map(() => [-1, -1]);
    ops.forEach((op, k) => { const lo = lineOps[op.line]; if (lo[0] < 0) lo[0] = k; lo[1] = k; });
    return { source, lines, notes, toks, ops, blocks, opBlock, lineOps };
  }

  // ---- values ---------------------------------------------------------------------------

  const truthy = (v) => (typeof v === "boolean" ? v : true);
  const typeName = (v) => (typeof v === "bigint" ? "number" : typeof v === "boolean" ? "bool" : "array");
  function show(v) {
    if (typeof v === "bigint" || typeof v === "boolean") return String(v);
    return "[" + v.map(show).join(", ") + "]";
  }
  // show(v) for a line of text: an array longer than 8 values keeps its first 4 and its length.
  function brief(v) {
    if (!Array.isArray(v) || v.length <= 8) return show(v);
    return "[" + v.slice(0, 4).map(brief).join(", ") + ", ... " + v.length.toLocaleString("en-US") + " values]";
  }
  function debugText(v) {   // Rust's {:?} for a Value
    if (typeof v === "bigint") return `Num(${v})`;
    if (typeof v === "boolean") return `Bool(${v})`;
    return "Arr([" + v.map(debugText).join(", ") + "])";
  }
  function valEq(a, b) {
    if (typeof a === "bigint" && typeof b === "bigint") return a === b;
    if (typeof a === "boolean" && typeof b === "boolean") return a === b;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, k) => valEq(x, b[k]));
    return false;
  }
  // Value's PartialOrd: -1, 0, 1, or null when the two values have no order.
  function valCmp(a, b) {
    if (typeof a === "boolean" || typeof b === "boolean") {
      const ra = typeof a === "boolean" ? (a ? 2 : 1) : 0, rb = typeof b === "boolean" ? (b ? 2 : 1) : 0;
      return Math.sign(ra - rb);
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      for (let k = 0; k < Math.min(a.length, b.length); k++) {
        const c = valCmp(a[k], b[k]);
        if (c !== 0) return c;
      }
      return Math.sign(a.length - b.length);
    }
    if (typeof a === "bigint" && typeof b === "bigint") return a < b ? -1 : a > b ? 1 : 0;
    return null;
  }
  function charText(v) {
    if (typeof v === "bigint") return String.fromCharCode(Number(BigInt.asUintN(8, v)));
    if (typeof v === "boolean") return String(v);
    return v.map(charText).join("");
  }

  // sym: null = computed from constants alone; "" = a zero made by multiplying by 0;
  // any other string = a name or an expression over names.
  const named = (s) => (s === "" ? null : s);
  const isZero = (x) => x.v === 0n && (x.s === null || x.s === "");
  const isOne = (x) => x.v === 1n && x.s === null;
  function expr(a, op, b, commutes) {
    const sa = named(a.s), sb = named(b.s);
    if (sa === null && sb === null) return null;
    if (sa === "..." || sb === "...") return "...";
    let A = sa === null ? show(a.v) : sa, B = sb === null ? show(b.v) : sb;
    if (commutes && sa === null) { const t = A; A = B; B = t; }   // the named operand reads first
    if (A.includes(" ")) A = "(" + A + ")";
    if (B.includes(" ")) B = "(" + B + ")";
    const e = A + " " + op + " " + B;
    return e.length > 34 ? "..." : e;
  }

  class Crash extends Error {}

  // ---- virtual machine --------------------------------------------------------------------

  class VM {
    // input: array of lines. hook(vm, opIndex) runs after each command the program itself issued.
    constructor(program, input, hook) {
      this.p = program;
      this.input = input;
      this.hook = hook || null;
      this.reset();
    }

    reset() {
      const n = this.p.blocks.length;
      this.ip = 0; this.frame = 0; this.cur = -1;
      this.stack = []; this.maker = []; this.sym = [];
      this.aip = null;                    // array in progress: appends land in place, at index aipLen
      this.aipLen = 0;
      this.grid = new Uint8Array(W * H);  // stone in each cell, 0 = empty
      this.pos = new Uint8Array(14);      // row and column of stone c at [2c], [2c + 1]
      this.from = new Uint8Array(14);     // positions before the latest command moved the stones
      this.seen = new Uint8Array(W * H);  // bit c set where stone c has stood
      [[5, 0, 0], [2, 0, 6], [1, 2, 2], [4, 2, 8], [3, 4, 4], [6, 4, 10]].forEach(([c, r, k]) => {
        this.grid[r * W + k] = c; this.pos[2 * c] = r; this.pos[2 * c + 1] = k; this.seen[r * W + k] |= 1 << c;
      });
      this.from.set(this.pos);
      this.inPos = 0; this.out = "";
      this.queue = [];                    // commands one operation still owes (pushed stones first)
      this.halt = null;                   // { code, why } once the program has stopped
      this.last = null;                   // what the latest command did
      this.pass = new Int32Array(n);      // loop passes started, per block
      this.entry = new Int32Array(n);     // loop passes started since the loop was last entered
      this.collisions = 0;
      this.aux = {};                      // the lens's own state
    }

    snapshot() {
      return {
        ip: this.ip, frame: this.frame, cur: this.cur, stack: this.stack.slice(), maker: this.maker.slice(),
        sym: this.sym.slice(), aip: this.aip, aipLen: this.aipLen, grid: this.grid.slice(), pos: this.pos.slice(),
        from: this.from.slice(), seen: this.seen.slice(), inPos: this.inPos, out: this.out,
        queue: this.queue.slice(), halt: this.halt, pass: this.pass.slice(), entry: this.entry.slice(),
        collisions: this.collisions, aux: Object.assign({}, this.aux),
      };
    }

    restore(s) {
      this.ip = s.ip; this.frame = s.frame; this.cur = s.cur;
      this.stack = s.stack.slice(); this.maker = s.maker.slice(); this.sym = s.sym.slice();
      this.aip = s.aip; this.aipLen = s.aipLen; this.grid.set(s.grid); this.pos.set(s.pos); this.from.set(s.from); this.seen.set(s.seen);
      this.inPos = s.inPos; this.out = s.out; this.queue = s.queue.slice(); this.halt = s.halt;
      this.pass.set(s.pass); this.entry.set(s.entry); this.collisions = s.collisions;
      this.aux = Object.assign({}, s.aux); this.last = null;
    }

    // Field::step_rec. Moves the stone, pushing lighter stones ahead of it, and lists the
    // commands that result. Returns true when the stone could not move at all.
    move(cmds, cmd) {
      const c = cmd.color, mag = cmd.num || 1;
      let r = this.pos[2 * c], k = this.pos[2 * c + 1], steps = 0;
      for (let n = 0; n < mag; n++) {
        let nr = r, nk = k;
        if (cmd.dir === UP) nr = r === 0 ? H - 1 : r - 1;
        else if (cmd.dir === DOWN) nr = r === H - 1 ? 0 : r + 1;
        else if (cmd.dir === LEFT) nk = k === 0 ? W - 1 : k - 1;
        else nk = k === W - 1 ? 0 : k + 1;
        const next = this.grid[nr * W + nk];
        if (next > c) break;                               // a heavier stone: stop here
        if (next !== 0) {                                  // a lighter stone moves first
          if (this.move(cmds, { color: next, dir: cmd.dir, num: next <= 2 ? 1 : 0, side: true })) break;
          this.collisions++;
        }
        this.grid[r * W + k] = 0; this.grid[nr * W + nk] = c;
        this.seen[nr * W + nk] |= 1 << c;
        r = nr; k = nk; steps++;
      }
      this.pos[2 * c] = r; this.pos[2 * c + 1] = k;
      if (steps < mag) this.collisions++;                  // blocked, fully or partway
      if (steps === 0) return true;
      cmds.push(steps === mag ? cmd : Object.assign({}, cmd, { num: steps, partial: true }));
      return false;
    }

    // Runs one command and returns what it did, or null once the program has stopped.
    step() {
      if (this.halt) return null;
      const ops = this.p.ops;
      if (!this.queue.length) {
        if (this.ip >= ops.length) { this.halt = { code: 0, why: "ran past the last command" }; return null; }
        this.cur = this.ip++;
        const op = ops[this.cur], cmds = [];
        this.from.set(this.pos);
        this.move(cmds, { color: op.color, dir: op.dir, num: op.num, side: false });
        this.queue = cmds;
        if (!cmds.length) {
          this.frame++;
          this.last = { op: this.cur, color: op.color, dir: op.dir, num: op.num, code: "blocked", blocked: true,
            text: "blocked by a heavier stone: nothing runs" };
          return this.last;
        }
      }
      const cmd = this.queue.shift(), own = ops[this.cur];
      const oc = cmd.color === PURPLE ? own : opcode(cmd.color, cmd.dir, cmd.num);
      const last = { op: this.cur, color: cmd.color, dir: cmd.dir, num: cmd.num, code: oc.code,
        side: !!cmd.side, partial: !!cmd.partial, jumped: false, text: "" };
      try {
        last.text = this.exec(oc, cmd, last);
      } catch (e) {
        if (!(e instanceof Crash)) throw e;
        last.crash = e.message; last.text = "crash: " + e.message;
        this.halt = { code: 101, why: e.message };
        this.queue.length = 0;
      }
      this.frame++;
      this.last = last;
      if (this.hook && !last.crash && !cmd.side && !this.queue.length) this.hook(this, this.cur);
      return last;
    }

    exec(oc, cmd, last) {
      const st = this.stack, mk = this.maker, sy = this.sym, c = cmd.color;
      const pop = () => {
        if (!st.length) throw new Crash("stack underflow");
        return { v: st.pop(), m: mk.pop(), s: sy.pop() };
      };
      const push = (v, m, s) => { st.push(v); mk.push(m); sy.push(s); };
      const num = (x) => {
        if (typeof x.v !== "bigint") throw new Crash(`type mismatch: wanted a number, got a ${typeName(x.v)}`);
        return x.v;
      };
      switch (oc.code) {
        case "num": case "bool": push(oc.arg, c, null); return "push " + oc.arg;
        case "arrStart": this.aip = []; this.aipLen = 0; return "start an array";
        case "arrAppend": {
          if (!this.aip) throw new Crash("no array in progress");
          const x = pop();
          // A run from a snapshot appends the values the first run appended, so the write in
          // place leaves every snapshot's array as it was.
          this.aip[this.aipLen++] = x.v;
          return `append ${brief(x.v)} to the array in progress`;
        }
        case "arrPush": {
          if (!this.aip) throw new Crash("no array in progress");
          push(this.aip.length === this.aipLen ? this.aip : this.aip.slice(0, this.aipLen), c, null); this.aip = null;
          return "push the finished array " + brief(st[st.length - 1]);
        }
        case "nth": {
          const k = num(pop());
          if (!st.length) throw new Crash("stack underflow");
          const arr = st[st.length - 1];
          if (!Array.isArray(arr)) throw new Crash(`type mismatch: wanted an array, got a ${typeName(arr)}`);
          if (k < 0n || k >= BigInt(arr.length)) throw new Crash("array index out of bounds");
          push(arr[Number(k)], c, null);
          return `element ${k} is ${brief(arr[Number(k)])}`;
        }
        case "eq": case "gt": case "lt": {
          const a = pop(), b = pop(), same = valEq(a.v, b.v), ord = valCmp(a.v, b.v);
          const res = oc.code === "eq" ? same : oc.code === "gt" ? ord === 1 && !same : ord === -1 && !same;
          const sign = oc.code === "eq" ? "==" : oc.code === "gt" ? ">" : "<";
          push(res, c, expr(a, sign, b, false));
          return `${brief(a.v)} ${sign} ${brief(b.v)} is ${res}`;
        }
        case "quine": this.out += this.p.source; this.queue.length = 0; return "print the source";
        case "mul": case "add": case "sub": case "div": {
          const a = pop(), A = num(a), b = pop(), B = num(b);
          let v, m = c, s, sign;
          if (oc.code === "mul") {
            sign = "*"; v = A * B;
            s = isZero(a) || isZero(b) ? "" : expr(a, "*", b, true);
          } else if (oc.code === "add") {
            sign = "+"; v = A + B;
            if (a.s === "" && b.s !== "") { m = b.m; s = b.s; }          // a dropped value: the other stays as it was
            else if (b.s === "" && a.s !== "") { m = a.m; s = a.s; }
            else s = a.s === "" ? "" : expr(a, "+", b, true);
          } else if (oc.code === "sub") {
            sign = "-"; v = A - B;
            if (isZero(b)) { m = a.m; s = a.s; } else s = expr(a, "-", b, false);
          } else {
            sign = "/";
            if (B === 0n) throw new Crash("division by zero");
            if (A === I64_MIN && B === -1n) throw new Crash("division overflow");
            v = A / B;
            if (isOne(b)) { m = a.m; s = a.s; } else s = expr(a, "/", b, false);
          }
          v = BigInt.asIntN(64, v);
          push(v, m, s);
          return `${A} ${sign} ${B} = ${v}`;
        }
        case "roll": {
          const d = num(pop());
          if (d <= 0n) return `depth ${d}: nothing moves`;
          if (d + 1n > BigInt(st.length)) throw new Crash("stack underflow");
          const n = Number(d), top = st.length - 1;
          const v = st[top], m = mk[top], s = sy[top];
          for (let k = top; k > top - n; k--) { st[k] = st[k - 1]; mk[k] = mk[k - 1]; sy[k] = sy[k - 1]; }
          st[top - n] = v; mk[top - n] = m; sy[top - n] = s;
          last.depth = n;
          return `the top value goes ${n} deep`;
        }
        case "dup": { const x = pop(); push(x.v, x.m, x.s); push(x.v, x.m, x.s); return "copy " + brief(x.v); }
        case "drop": return "drop " + brief(pop().v);
        case "not": {
          const x = pop(), s = named(x.s);
          push(!truthy(x.v), c, s === null ? null : s === "..." ? s : "not " + (s.includes(" ") ? "(" + s + ")" : s));
          return `not ${brief(x.v)} is ${!truthy(x.v)}`;
        }
        case "print": {
          const x = pop(), t = Array.isArray(x.v) ? "[" + x.v.map(debugText).join(", ") + "]" : String(x.v);
          this.out += t;
          return "print " + t;
        }
        case "input": {
          if (this.inPos >= this.input.length) throw new Crash("read past the last input line");
          const line = this.input[this.inPos++].trim();
          let v;
          if (/^[+-]?\d+$/.test(line)) {
            v = BigInt(line.replace(/^\+/, ""));
            if (v < I64_MIN || v > I64_MAX) throw new Crash("input line is not a 64-bit integer");
          } else if (line === "true" || line === "false") v = line === "true";
          else throw new Crash("input line is not an integer or a bool");
          push(v, c, "in");
          return `read input line ${this.inPos}: ${line}`;
        }
        case "printc": {
          const x = pop(), t = charText(x.v);
          this.out += t;
          return typeof x.v === "bigint" ? `print character ${BigInt.asUintN(8, x.v)}` : "print " + t;
        }
        case "swap": { const a = pop(), b = pop(); push(a.v, a.m, a.s); push(b.v, b.m, b.s); return "swap the top two values"; }
        case "jf": {
          const x = pop(), go = truthy(x.v), b = oc.loop;
          if (!go) { this.ip = oc.arg + 1; last.jumped = true; }
          if (b >= 0) {
            if (go) { this.pass[b]++; this.entry[b] = 1; }
            return go ? `${brief(x.v)}: enter the loop` : "false: skip the loop and one more command";
          }
          if (go) return `${brief(x.v)}: take the branch`;
          return this.p.blocks[this.p.opBlock[this.cur]].elseOp >= 0 ? "false: go to the else branch" : "false: skip the if and one more command";
        }
        case "jmp": this.ip = oc.arg; last.jumped = true; return "skip the else branch";
        case "jb": {
          this.ip = oc.arg; last.jumped = true;
          this.pass[oc.loop]++; this.entry[oc.loop]++;
          return "back to the top of the loop";
        }
      }
      throw new Error("unknown opcode " + oc.code);
    }
  }

  Object.assign(S, { COLORS, DIRS, NUMS, FIELD_W: W, FIELD_H: H, compile, commandText, opcode, show, brief, truthy, VM });
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
