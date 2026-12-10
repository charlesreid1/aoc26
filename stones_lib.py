"""Helpers for generating stones programs (https://github.com/zphixon/stones).

stones_patterns.md explains the pattern behind each helper. A day's gen.py imports this module:

    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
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
    return list(const(d)) + [ROLL]


def dig(d):
    """Bring the value at depth d to the top (d rolls of depth d)."""
    return roll(d) * d


class Program:
    def __init__(self):
        self.lines = []  # (indented commands, comment)
        self.depth = 0

    def emit(self, cmds, note=""):
        assert not set(note.split()) & KEYWORDS, f"comment would run as code: {note}"
        text = cmds if isinstance(cmds, str) else " ".join(cmds)
        self.lines.append(("    " * self.depth + text, note))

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
        self.emit(["purple left", "purple up", "purple right", "purple right"], "stone P one column east")

    def write(self, plain_path, commented_path):
        with open(plain_path, "w") as f:
            f.write("".join(text + "\n" for text, _ in self.lines if text))
        with open(commented_path, "w") as f:
            f.write("".join((text.ljust(70) + "  " + note).rstrip() + "\n"
                            for text, note in self.lines))
