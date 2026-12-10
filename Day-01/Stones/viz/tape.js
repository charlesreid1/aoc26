// A tape is one whole run of a stones program: frame f is the machine after f commands.
// The constructor runs the program once and keeps a full snapshot every KEY frames;
// seek(f) rebuilds any frame from the nearest snapshot before it.
(function (root) {
  "use strict";
  const S = root.Stones || (root.Stones = typeof require !== "undefined" ? require("./stones.js") : {});
  const KEY = 64;
  const MAX_FRAMES = 4000000;

  class Tape {
    constructor(program, input, lens) {
      this.program = program; this.input = input; this.lens = lens || null;
      const vm = new S.VM(program, input, lens ? lens.after : null);
      if (lens) lens.init(vm);
      let cap = 1 << 16;
      let op = new Uint16Array(cap), cmd = new Uint8Array(cap), flag = new Uint8Array(cap), depth = new Uint16Array(cap);
      const keys = [vm.snapshot()];
      for (;;) {
        const r = vm.step();
        if (!r) break;
        const f = vm.frame;
        if (f >= cap) {
          cap *= 2;
          const grow = (a) => { const b = new a.constructor(cap); b.set(a); return b; };
          op = grow(op); cmd = grow(cmd); flag = grow(flag); depth = grow(depth);
        }
        op[f] = r.op;
        cmd[f] = (r.color << 4) | (r.dir << 2) | r.num;
        flag[f] = (r.side ? 1 : 0) | (r.blocked ? 2 : 0) | (r.partial ? 4 : 0) | (r.jumped ? 8 : 0) | (r.crash ? 16 : 0);
        depth[f] = vm.stack.length;
        if (f % KEY === 0) keys.push(vm.snapshot());
        if (f > MAX_FRAMES) throw new Error(`the program is still running after ${MAX_FRAMES} commands`);
      }
      this.length = vm.frame;             // frames run from 0 to length
      this.op = op; this.cmd = cmd; this.flag = flag; this.depth = depth;   // index f: the command that made frame f
      this.keys = keys;
      this.halt = vm.halt;
      this.out = vm.out;
      this.passTotal = vm.pass.slice();
      this.collisions = vm.collisions;
      this.vm = vm;

      // Times each op and each source line ran.
      this.opHits = new Uint32Array(program.ops.length);
      for (let f = 1; f <= this.length; f++) if (!(flag[f] & 1)) this.opHits[op[f]]++;
      this.lineHits = new Uint32Array(program.lines.length);
      program.ops.forEach((o, k) => { this.lineHits[o.line] += this.opHits[k]; });

      // Marks: frames where a unit starts, for stepping by more than one command.
      const ops = program.ops, n = this.length;
      const nextOp = (f) => (f < n ? op[f + 1] : ops.length);
      const bodyStart = new Set(program.blocks.filter((b) => b.kind === "loop").map((b) => b.begin + 1));
      const marks = { line: [0], pass: [0], input: [0], phase: [0] };
      for (let f = 1; f < n; f++) {
        if (flag[f + 1] & 1) continue;                        // a pushed stone's command starts nothing
        const a = op[f], b = nextOp(f);
        if (ops[b].line !== ops[a].line || b <= a) marks.line.push(f);
        if (bodyStart.has(b) && (ops[a].code === "jf" || ops[a].code === "jb")) marks.pass.push(f);
        if (ops[b].code === "input") marks.input.push(f);
        if (lens && lens.phaseOfOp[b] !== lens.phaseOfOp[a]) marks.phase.push(f);
      }
      this.marks = {};
      for (const k in marks) { marks[k].push(n); this.marks[k] = Int32Array.from(marks[k]); }
    }

    // The machine at frame f. vm.last describes the command that made the frame (null at 0).
    seek(f) {
      f = Math.max(0, Math.min(this.length, Math.round(f)));
      const vm = this.vm;
      if (f === vm.frame && (f === 0 || vm.last)) return vm;
      if (f < vm.frame || f - vm.frame > 4 * KEY || f === 0) {
        vm.restore(this.keys[f === 0 ? 0 : Math.floor((f - 1) / KEY)]);
      }
      while (vm.frame < f) vm.step();
      return vm;
    }

    // The nearest mark after (dir > 0) or before (dir < 0) frame f.
    jump(unit, f, dir) {
      if (unit === "op") return Math.max(0, Math.min(this.length, f + dir));
      const m = this.marks[unit];
      let lo = 0, hi = m.length - 1;
      if (dir > 0) {
        while (lo < hi) { const mid = (lo + hi) >> 1; if (m[mid] > f) hi = mid; else lo = mid + 1; }
        return m[lo] > f ? m[lo] : this.length;
      }
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (m[mid] < f) lo = mid; else hi = mid - 1; }
      return m[lo] < f ? m[lo] : 0;
    }

    // The command that made frame f, without seeking: { color, dir, num, op, flags }.
    command(f) {
      const c = this.cmd[f];
      return { color: c >> 4, dir: (c >> 2) & 3, num: c & 3, op: this.op[f], flag: this.flag[f] };
    }
  }

  S.KEY = KEY;
  S.Tape = Tape;
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
