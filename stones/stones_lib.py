"""Helpers for generating stones programs (https://github.com/zphixon/stones).

stones_patterns.md explains the pattern behind each helper. A day's gen.py imports this module:

    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "stones"))
    from stones_lib import ...
"""
from collections import deque
from functools import lru_cache

KEYWORDS = set("red orange yellow green blue purple up down left right one two three".split())

# Single commands. On a stack `a b` (b on top), math and comparisons compute `b op a`.
P = {0: "red up one", 1: "red down one", 4: "red up two",
     5: "red down two", 8: "red up three", 9: "red down three"}
ADD, MUL, SUB, DIV = "yellow down", "yellow up", "yellow left", "yellow right"
EQ, GT, LT = "orange up two", "orange down two", "orange left two"  # GT: b > a, LT: b < a
START, APPEND, FINISH, NTH = "orange up one", "orange down one", "orange left one", "orange right one"
ROLL, DUP, DROP_ANY, NOT = "green up", "green down", "green left", "green right"
IN, PRINT, PRINTC = "blue down", "blue up", "blue left"
NOOP = START  # leaves the stack alone

# Stack macros, all vertical-only unless noted.
SWAP = [P[1], ROLL]
ROLL2 = [P[1], DUP, ADD, ROLL]
ROLL3 = [P[1], DUP, DUP, ADD, ADD, ROLL]
ROLL4 = [P[4], ROLL]
OVER = SWAP + [DUP] + ROLL2
DROP = [P[0], MUL, ADD]                      # numbers only
DROP_BOOL = ["purple up", "purple down", "purple right"]
TRUE, FALSE = [P[0], DUP, EQ], [P[0], P[1], EQ]
NUDGE = FALSE + ["purple left", "purple right", NOOP]  # purple one column west; NOOP never runs


@lru_cache(maxsize=None)
def const(n):
    """Shortest chain of vertical pushes, dup, + and * that leaves n >= 0 on the stack."""
    assert n >= 0, "negative constants need a yellow left, paired with a yellow right"
    if n in P:
        return (P[n],)
    limit = max(16, 2 * n)
    prev = {d: None for d in P}
    queue = deque(P)
    while n not in prev:
        x = queue.popleft()
        steps = [(x + d, (P[d], ADD)) for d in P if d] + [(x * d, (P[d], MUL)) for d in P if d > 1]
        for y, cmds in steps + [(x + x, (DUP, ADD)), (x * x, (DUP, MUL))]:
            if y <= limit and y not in prev:
                prev[y] = (x, cmds)
                queue.append(y)
    out = []
    while prev[n]:
        n, cmds = prev[n]
        out[:0] = cmds
    return (P[n],) + tuple(out)


def roll(d):
    """Bury the top value at depth d."""
    return list(const(d)) + [ROLL]


def dig(d):
    """Bring the value at depth d to the top (d rolls of depth d)."""
    return roll(d) * d


def lift(d):
    """Bring the value at depth d to the top by the shorter of two routes: d rolls of depth d, or
    d rolls of depth d + 1, a swap and one more roll. The second route needs a value below."""
    direct = roll(d) * d
    detour = roll(d + 1) * d + SWAP + roll(d + 1)
    return direct if len(direct) <= len(detour) else detour


class Frame:
    """Names for the values on top of the stack, bottom to top. Each method returns commands and
    updates the names, so every roll depth comes from the names."""

    def __init__(self, names):
        self.names = list(names)

    def depth(self, name):
        return self.names[::-1].index(name)

    def push(self, name, cmds):
        """Commands that leave a new value on top."""
        self.names.append(name)
        return list(cmds)

    def pop(self, count=1):
        """A command already in the line took values off the top."""
        del self.names[-count:]
        return []

    def op(self, cmd, name):
        """A command that takes the top two values and leaves a new value."""
        self.names[-2:] = [name]
        return [cmd]

    def dup(self):
        self.names.append(self.names[-1])
        return [DUP]

    def bury(self, d):
        """The top value goes d deep."""
        top = self.names.pop()
        self.names.insert(len(self.names) - d, top)
        return roll(d) if d else []

    def swap(self):
        return self.bury(1)

    def sink(self):
        """The top value goes under every other name."""
        return self.bury(len(self.names) - 1)

    def lift(self, name):
        """The named value comes to the top."""
        d = self.depth(name)
        self.names.append(self.names.pop(len(self.names) - 1 - d))
        return lift(d)

    def copy(self, name):
        """A copy of the named value lands on top."""
        d = self.depth(name)
        return self.lift(name) + self.dup() + self.bury(d + 1)


def commands(text):
    """Split stones source into (color, direction) pairs."""
    tokens = [t for t in text.split() if t in KEYWORDS]
    out, i = [], 0
    while i < len(tokens):
        color, direction = tokens[i], tokens[i + 1]
        i += 3 if color in ("red", "orange") else 2
        out.append((color, direction))
    return out


class Program:
    def __init__(self):
        self.lines = []  # (indented commands, comment, halts)
        self.depth = 0

    def emit(self, cmds, note="", halts=False):
        assert not set(note.split()) & KEYWORDS, f"comment would run as code: {note}"
        text = cmds if isinstance(cmds, str) else " ".join(cmds)
        self.lines.append(("    " * self.depth + text, note, halts))

    def halt(self, note="halt on divide by zero"):
        self.emit([P[0], P[1], DIV], note, halts=True)

    def _body(self, fn):
        self.depth += 1
        if fn:
            fn()
        self.depth -= 1

    def if_else(self, note, then=None, otherwise=None):
        self.emit("purple up", note)
        self._body(then)
        self.emit("purple down", "else")
        self._body(otherwise)
        self.emit("purple right", "end if")

    def loop(self, note, body, cond, nudge=True):
        """Loop body; cond leaves the continue bool. The caller pushes the entry bool first.

        With nudge, a whole loop moves purple one column west. Without nudge, each pass that
        goes around again moves purple one column east, so the body must move it back.
        """
        self.emit("purple left", note)
        self.depth += 1
        body()
        self.emit(cond, "continue?")
        self.emit("purple up")
        if nudge:
            self.emit(NUDGE, "nudge stone P west; NOOP never runs")
        self.emit("purple right")
        self.depth -= 1
        self.emit("purple right", "end loop")

    def east_shift(self):
        """Move purple one column east: a loop that goes around twice with no nudge."""
        self.emit(FALSE + TRUE * 3, "exit bools for the shift east")
        self.emit(["purple left", "purple up", "purple right", "purple right"], "stone P 1 column east")

    def check_lanes(self, yellow=(-1, 1)):
        """Inside any if or loop, only purple and yellow move horizontally, and every branch and
        loop body returns yellow to the column it started in, staying within `yellow` of home."""
        frames, x, halted = [], 0, False  # frame: [kind, start x, then-branch end x or None]
        for text, _, halts in self.lines:
            for cmd in commands(text):
                if cmd in (("purple", "up"), ("purple", "left")):
                    frames.append(["if" if cmd[1] == "up" else "loop", x, False])
                elif cmd == ("purple", "down"):
                    frames[-1][2] = None if halted else x
                    x, halted = frames[-1][1], False
                elif cmd == ("purple", "right"):
                    kind, start, then_end = frames.pop()
                    if kind == "if" and then_end is not False:  # if with an else branch
                        ends = [e for e in (then_end, None if halted else x) if e is not None]
                        assert len(set(ends)) <= 1, f"branches leave yellow at {ends}: {text}"
                        x, halted = (ends[0], False) if ends else (start, True)
                    else:
                        assert halted or x == start, f"yellow moved {x - start} in a body: {text}"
                elif cmd[0] == "yellow" and cmd[1] in ("left", "right"):
                    x += 1 if cmd[1] == "right" else -1
                    assert yellow[0] <= x <= yellow[1], f"yellow {x} columns from home: {text}"
                elif cmd[1] in ("left", "right") and cmd[0] != "purple":
                    assert not frames, f"{cmd[0]} moves horizontally inside a block: {text}"
            halted = halted or halts
        assert not frames

    def write(self, plain_path, commented_path):
        self.check_lanes()
        with open(plain_path, "w") as f:
            f.write("".join(text + "\n" for text, _, _ in self.lines if text))
        with open(commented_path, "w") as f:
            f.write("".join((text.ljust(70) + "  " + note).rstrip() + "\n"
                            for text, note, _ in self.lines))
