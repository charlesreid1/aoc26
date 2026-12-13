"""Writes the Day 3 solution in stones (https://github.com/zphixon/stones): solution.stn has the
commands only, and solution_comments.stn adds a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
from stones_lib import (ADD, APPEND, DIV, DROP_BOOL, DUP, EQ, FINISH, GT, IN, KEYWORDS, LT, MUL, NOOP, NTH, P,
                        PRINT, PRINTC, START, SUB, SWAP, TRUE, Frame, Program, const, roll)
from stones_lib import commands as stones_commands

NOT = "green right"
TWO = [P[1], P[1], ADD]


def commands(text):
    """(color, direction, steps) for each command in a line of stones source."""
    words = [w for w in text.split() if w in KEYWORDS]
    out, i = [], 0
    while i < len(words):
        color, direction = words[i], words[i + 1]
        steps = 1
        if color in ("red", "orange"):
            steps = {"one": 1, "two": 2, "three": 3}[words[i + 2]]
            i += 3
        else:
            i += 2
        out.append((color, direction, steps))
    return out


class Day3Program(Program):
    def check_lanes(self):
        """Inside any if or loop, red, green and blue move only vertically, stone Y stays in columns
        2 and 3, stone O stays in columns 4 to 6, and every branch and loop body leaves stones Y and O
        in the columns where the block started. Purple moves are tracked by the loop helpers."""
        col = {"yellow": 4, "orange": 6, "red": 2, "green": 8, "blue": 0}
        lanes = {"yellow": {2, 3}, "orange": {4, 5, 6}}
        frames = []  # frame: [kind, columns at start, then-branch end or False]
        for text, _, _ in self.lines:
            for color, direction, steps in commands(text):
                here = (col["yellow"], col["orange"])
                if (color, direction) in (("purple", "up"), ("purple", "left")):
                    frames.append(["if" if direction == "up" else "loop", here, False])
                elif (color, direction) == ("purple", "down"):
                    frames[-1][2] = here
                    col["yellow"], col["orange"] = frames[-1][1]
                elif (color, direction) == ("purple", "right"):
                    kind, start, then_end = frames.pop()
                    if kind == "if" and then_end is not False:
                        assert then_end == here, f"branches leave stones Y and O at {then_end} and {here}: {text}"
                    else:
                        assert here == start, f"a body moves stones Y and O {start} -> {here}: {text}"
                elif direction in ("left", "right") and color != "purple":
                    col[color] += steps if direction == "right" else -steps
                    if frames:
                        assert color in lanes, f"{color} moves sideways inside a block: {text}"
                        assert col[color] in lanes[color], f"{color} reaches column {col[color]}: {text}"
        assert not frames


def div_one(f):
    """x / 1 brings stone Y back east after a yellow left."""
    name = f.names[-1]
    return f.push("_1", [P[1]]) + f.swap() + f.op(DIV, name)


def one_minus(f, name):
    """x becomes 1 - x; stone Y steps west and back."""
    return f.push("_1", [P[1]]) + f.op(SUB, name) + div_one(f)


def nth(f, name, array="A"):
    """The index on top becomes the element of the array; the array stays under the element."""
    assert f.names[-2] == array, f.names
    f.names[-1] = name
    return [NTH]


def drop_top(f):
    """Drops the top number into the number below it."""
    below = f.names[-2]
    return f.push("_0", [P[0]]) + f.op(MUL, "_z") + f.op(ADD, below)


# The stack names in the cell loop, bottom to top, above the setup leftovers.
CELLS = ["M", "more", "p", "C0", "R", "C", "w", "T", "a", "A"]


def arrange(f, target):
    """Lifts the names into the order of target, bottom to top, keeping the prefix already in place."""
    assert sorted(f.names) == sorted(target), (f.names, target)
    keep = 0
    while f.names[keep] == target[keep]:
        keep += 1
        if keep == len(target):
            return []
    out = []
    for name in target[keep:]:
        out += f.lift(name)
    assert f.names == target, f.names
    return out


def below_zero(f, name, test):
    """[x] -> [x, x < 0] by test GT (0 > x, vertical) or LT (x < 0, stone O two columns west)."""
    if test == GT:
        return f.dup() + f.push("_0", [P[0]]) + f.op(GT, name)
    return f.dup() + f.push("_0", [P[0]]) + f.swap() + f.op(LT, name)


def blocks(prog, f):
    """branch and loop for prog, each checking the names in f at the end of the block."""
    def branch(note, then, otherwise):
        """An if on the bool the caller already popped from f; both branches end with the same names."""
        start, ends = list(f.names), []

        def run(fn):
            def go():
                f.names[:] = start
                if fn:
                    fn()
                ends.append(list(f.names))
            return go
        prog.if_else(note, run(then), run(otherwise))
        assert ends[0] == ends[1], f"branches of '{note}' end with {ends}"

    def loop(note, body, nudge=True):
        """A loop whose body ends by leaving the continue bool on top."""
        start = list(f.names)

        def go():
            body()
            f.pop()
            assert f.names == start, f"the body of '{note}' ends with {f.names}, started with {start}"
        prog.loop(note, go, [], nudge)
    return branch, loop


def setup(emit):
    emit([P[0], NOT, NOT, NOT], "stone G to column 11; junk bool")
    emit(["red left one"], "stone R to column 1; junk 2")
    emit([P[0], SUB], "stone Y to column 3; junk number")
    emit([START, FINISH], "stone O to column 5; junk array")


def build():
    prog = Day3Program()
    emit = prog.emit
    f = Frame([])
    branch, loop = blocks(prog, f)

    emit("", "Day 3 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py ../input | stones solution.stn")
    emit("", "")
    setup(emit)
    emit(f.push("T", [P[0]]), "T = 0, the squares counted so far")
    emit(f.push("M", [IN]) + f.push("_0", [P[0]]) + f.op(SUB, "M") + div_one(f), "read the map count; M = -maps")
    emit(f.dup(), "m = M, the map counter for the copy")
    f.names[-1] = "m"

    # Copy: A holds every number after the map count, so each map is h, w and h * w cells.
    emit([START], "A starts")
    emit(TRUE)

    def copy_map():
        emit(f.push("h", [IN]) + f.dup() + [APPEND], "read h; append h")
        f.pop()
        emit(f.push("w", [IN]) + f.dup() + [APPEND], "read w; append w")
        f.pop()
        emit(f.op(MUL, "n") + f.push("_0", [P[0]]) + f.op(SUB, "n") + div_one(f), "n = -h * w, the cells to copy")
        emit(TRUE)

        def copy_cell():
            emit([IN, APPEND], "read a cell; append the cell")
            emit(f.push("_1", [P[1]]) + f.op(ADD, "n") + below_zero(f, "more", GT), "n += 1; more cells?")
        loop("each cell of the map", copy_cell)
        emit([ADD], "drop n, which is 0")
        f.pop()
        emit(f.push("_1", [P[1]]) + f.op(ADD, "m") + below_zero(f, "more", GT), "m += 1; more maps?")
    loop("each map: copy h, w and the cells into A", copy_map, nudge=False)
    emit([ADD], "drop m, which is 0")
    f.pop()
    emit([FINISH], "A ends; stone O to column 4")
    f.push("A", [])
    prog.east_shift()
    prog.east_shift()

    # Count: for each map, each cell a and each side d that fits, the four corners of the square.
    emit(f.lift("M") + f.bury(2) + f.push("p", [P[0]]) + f.bury(1), "p = 0, the index of h in A")
    assert f.names == ["M", "T", "p", "A"], f.names
    emit(TRUE)

    def each_map():
        emit(f.copy("p") + nth(f, "h") + f.swap(), "h = A[p]")
        emit(f.copy("p") + f.push("_1", [P[1]]) + f.op(ADD, "p1") + nth(f, "w"), "w = A[p + 1]")
        emit(f.lift("M") + f.push("_1", [P[1]]) + f.op(ADD, "M") + below_zero(f, "more", LT),
             "M += 1; more maps after this map? (M < 0)")
        emit(f.sink() + f.sink(), "M and more go under the map's values")
        emit(f.dup() + one_minus(f, "C0"), "C0 = 1 - w, the column counter at column 0")
        emit(f.lift("h") + f.dup() + one_minus(f, "R") + f.swap(), "R = 1 - h, the row counter at row 0")
        emit(f.copy("w") + f.op(MUL, "hw"), "hw = h * w, the map's cells")
        emit(f.lift("p") + f.push("_2", TWO) + f.op(ADD, "a") + f.dup() + f.bury(2) + f.op(ADD, "p"),
             "a = p + 2, the first cell; p = a + hw, the next map's h")
        emit(f.copy("C0"), "C = C0 for column 0")
        f.names[-1] = "C"
        emit(arrange(f, CELLS), "lay out the cell values")
        prog.east_shift()
        emit(TRUE)
        loop("each cell a", each_cell, nudge=False)
        emit(arrange(f, ["M", "more", "A", "T", "p", "C0", "R", "C", "w", "a"]), "gather the map's values")
        emit(f.op(ADD, "s") + f.op(ADD, "s") + f.op(ADD, "s") + f.op(ADD, "s") + drop_top(f), "drop w, C, R, C0 and a")
        emit(arrange(f, ["M", "T", "p", "A", "more"]), "more maps?")

    def each_cell():
        emit(f.copy("C") + f.copy("R") + f.copy("C") + f.copy("R") + f.op(GT, "RC"), "is R > C?")
        f.pop()

        def keep_r():
            emit(f.swap() + drop_top(f), "k = R")
            f.names[-1] = "k"

        def keep_c():
            emit(drop_top(f), "k = C")
            f.names[-1] = "k"
        branch("then k = R", keep_r, keep_c)
        emit(f.push("d", [P[1]]) + f.lift("A"), "d = 1; k = max(R, C), minus the sides that fit")
        emit(f.copy("k") + f.push("_0", [P[0]]) + f.op(GT, "go"), "any side fits? (0 > k)")
        f.pop()
        loop("each side d", each_side)
        emit([NOOP], "skipped when no side fits")
        emit(f.bury(3) + f.op(ADD, "k") + drop_top(f) + f.push("_1", [P[1]]) + f.op(ADD, "a") + f.swap(),
             "drop k and d; a += 1, the next cell")
        emit(f.lift("C") + f.push("_1", [P[1]]) + f.op(ADD, "C") + f.dup() + f.push("_1", [P[1]]) + f.op(GT, "in"),
             "C += 1; is the cell in the row? (1 > C)")
        f.pop()

        def next_row():
            emit(f.push("_0", [P[0]]) + f.op(MUL, "C") + f.copy("C0") + f.op(ADD, "C"), "C = C0, back to column 0")
            emit(f.lift("R") + f.push("_1", [P[1]]) + f.op(ADD, "R") + f.bury(5), "R += 1, the next row")
        branch("then the row goes on", None, next_row)
        emit(f.bury(4), "C goes back under w, T and a")
        emit(f.copy("R") + f.push("_1", [P[1]]) + f.op(GT, "more"), "more rows? (1 > R)")

    def each_side():
        emit(f.copy("d") + f.copy("a") + f.op(ADD, "tr") + nth(f, "TR") + f.swap(), "TR = A[a + d], the top-right corner")
        emit(f.copy("a") + nth(f, "TL"), "TL = A[a], the top-left corner")
        emit(f.lift("k") + f.push("_1", [P[1]]) + f.op(ADD, "k") + f.copy("TL") + f.op(MUL, "k"),
             "k = (k + 1) * TL, so ground at TL leaves no sides")
        emit(below_zero(f, "go", LT), "more sides? (k < 0)")
        emit(f.bury(f.depth("w")) + f.bury(f.depth("d")), "go waits under w; k goes back under d")
        emit(f.lift("TR") + f.op(MUL, "Q") + f.swap(), "Q = TL * TR")
        emit(f.copy("d") + f.copy("w") + f.op(MUL, "dw") + f.copy("a") + f.op(ADD, "bl") + f.dup() + f.bury(2)
             + nth(f, "BL"), "BL = A[bl], bl = a + d * w, the bottom-left corner")
        emit(f.swap() + f.lift("bl") + f.copy("d") + f.op(ADD, "br") + nth(f, "BR"),
             "BR = A[bl + d], the bottom-right corner")
        emit(f.lift("BL") + f.op(MUL, "BB") + f.lift("Q") + f.op(MUL, "Q"), "Q = TL * TR * BL * BR")
        emit(f.push("_0", [P[0]]) + f.op(LT, "sq"), "four trees? (0 < Q)")
        f.pop()
        branch("then count the square",
               lambda: emit(f.lift("T") + f.push("_1", [P[1]]) + f.op(ADD, "T") + f.bury(f.depth("a")), "T += 1"),
               None)
        emit(f.lift("d") + f.push("_1", [P[1]]) + f.op(ADD, "d") + f.bury(1), "d += 1")
        emit(f.lift("go"), "more sides?")

    loop("each map", each_map, nudge=False)
    emit(f.lift("T") + [PRINT, P[0], "green left"], "print T; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


# G holds 5 values per cell, w * w ground cells above the map first: the slot of the nearest tree west
# of the cell in its row (0 for none), f, the cell (1 for a tree), the slot of the previous tree in
# reading order (0 for none), and lim. A cell's slot is the index of its first value.
SLOT = 5

# The values of the pair loop, bottom to top, under G.
PAIRS = ["lim", "cs", "B", "P", "Q"]


def build2(order=PAIRS, opts=(0, 0, 0, 0), costs=None):
    prog = Day3Program()
    emit = prog.emit
    f = Frame([])
    branch, loop = blocks(prog, f)

    def plus(k, name):
        return f.push("_k", list(const(k))) + f.op(ADD, name)

    def times(k, name):
        return f.push("_k", list(const(k))) + f.op(MUL, name)

    def measure(key, fn):
        def go():
            start = len(prog.lines)
            fn()
            if costs is not None:
                costs[key] = sum(len(stones_commands(text)) for text, _, _ in prog.lines[start:])
        return go

    emit("", "Day 3 part 2 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py ../input | stones solution2.stn")
    emit("", "")
    setup(emit)
    emit(f.push("T", [P[0]]), "T = 0, the squares counted so far")
    emit(f.push("M", [IN]) + f.push("_0", [P[0]]) + f.op(SUB, "M") + div_one(f), "read the map count; M = -maps")
    emit(TRUE)

    def each_map():
        emit(f.push("h", [IN]) + f.push("w", [IN]), "read h and w")
        emit([START], "G starts")
        emit(f.copy("w") + f.dup() + f.op(MUL, "ww"), "ww = w * w, the ground cells above the map")
        emit(f.copy("w") + times(SLOT, "F"), "F = 5 * w, the slots in a row")
        emit([P[0], APPEND] + f.copy("F") + f.push("_0", [P[0]]) + f.op(SUB, "x") + div_one(f) + [APPEND] + f.pop()
             + [P[0], APPEND] * 3, "cell 0 holds 0, -F, 0, 0 and 0: G[1] = -F steps a slot to the row above")
        emit(f.copy("ww") + f.push("_0", [P[0]]) + f.op(SUB, "z") + div_one(f), "z = -ww counts the ground cells, to 0")
        emit(TRUE)

        def pad():
            emit([P[0], APPEND] * SLOT, "append a ground cell, 5 zeros")
            emit(plus(1, "z") + below_zero(f, "more", GT), "z += 1; more ground? (0 > z)")
        loop("each ground cell above the map", pad)
        emit(f.op(ADD, "F"), "drop z, which is 0")
        prog.east_shift()

        emit(f.lift("h") + f.copy("w") + f.op(MUL, "HW"), "HW = h * w, the cells of the map")
        emit(f.lift("ww") + plus(1, "K") + times(SLOT, "K"), "K = 5 * (ww + 1), the slot of the first cell of the map")
        emit(f.copy("w") + f.push("_0", [P[0]]) + f.op(SUB, "NW") + div_one(f), "NW = -w")
        emit(f.copy("NW") + f.push("lastRow", [P[0]]) + f.push("lastAll", [P[0]]),
             "C = NW, the column minus w; no trees yet")
        f.names[-3] = "C"
        emit(f.copy("HW") + f.push("_0", [P[0]]) + f.op(SUB, "n") + div_one(f), "n = -HW counts the cells, to 0")
        emit(TRUE)

        def tree():
            emit(f.copy("n") + f.copy("HW") + f.op(ADD, "e") + f.copy("C") + f.copy("w") + f.op(ADD, "c"),
                 "e = n + HW, the place of the cell in the map; c = C + w, the column")
            emit(f.copy("c") + f.copy("e") + f.op(SUB, "r") + f.copy("w") + f.swap() + f.op(DIV, "r"),
                 "r = (e - c) / w, the row")
            emit(f.copy("r") + f.copy("c") + f.copy("w") + f.op(MUL, "cw") + f.op(SUB, "fT") + div_one(f)
                 + times(SLOT, "fT"), "f = 5 * (c * w - r)")
            emit(f.lift("e") + times(SLOT, "g") + f.copy("K") + f.op(ADD, "g"), "g = 5 * e + K, the slot of the tree")
            emit(f.lift("c") + plus(1, "c1") + f.copy("w") + f.op(SUB, "m2") + div_one(f),
                 "m2 = w - (c + 1), the columns east of the tree")
            emit(f.copy("r") + f.copy("m2") + f.op(GT, "lt"), "is m2 > r?")
            f.pop()

            def keep(a, b):
                return lambda: emit(f.lift(b) + f.push("_0", [P[0]]) + f.op(MUL, "z") + f.lift(a) + f.op(ADD, "m"),
                                    f"m = {a}")
            keep_r, keep_m2 = keep("r", "m2"), keep("m2", "r")
            branch("then m = r, else m = m2", keep_r, keep_m2)
            emit(f.copy("F") + f.op(MUL, "Fm") + plus(1, "Fm") + f.copy("g") + f.op(SUB, "lim") + div_one(f),
                 "lim = g - (F * m + 1), 1 under the slot of the last row the window reaches")
            emit(f.lift("fT") + [APPEND] + f.pop() + f.lift("x") + [APPEND] + f.pop() + f.copy("lastAll") + [APPEND]
                 + f.pop() + f.lift("lim") + [APPEND] + f.pop(), "append f, x, lastAll and lim")
            d = f.depth("lastRow")
            emit(f.lift("lastRow") + f.push("_0", [P[0]]) + f.op(MUL, "z") + f.copy("g") + f.op(ADD, "lastRow")
                 + f.bury(d), "lastRow = g")
            d = f.depth("lastAll") - 1
            emit(f.lift("lastAll") + f.push("_0", [P[0]]) + f.op(MUL, "z") + f.lift("g") + f.op(ADD, "lastAll")
                 + f.bury(d), "lastAll = g")

        def ground():
            emit(f.push("_0", [P[0]]) + [APPEND] + f.pop() + [APPEND] + f.pop() + f.copy("lastAll") + [APPEND] + f.pop()
                 + f.push("_0", [P[0]]) + [APPEND] + f.pop(), "append 0, x, lastAll and 0")

        def new_row():
            emit(f.copy("NW") + f.op(ADD, "C"), "C = NW")
            d = f.depth("lastRow")
            emit(f.lift("lastRow") + f.push("_0", [P[0]]) + f.op(MUL, "lastRow") + f.bury(d), "lastRow = 0")

        def cell():
            emit(f.push("x", [IN]) + f.copy("lastRow") + [APPEND] + f.pop() + f.dup() + f.push("_1", [P[1]])
                 + f.op(EQ, "tree"), "read cell x; append lastRow; a tree? (x == 1)")
            f.pop()
            branch("then append the record of the tree", tree, ground)
            d = f.depth("C")
            emit(f.lift("C") + plus(1, "C") + f.dup() + f.push("_0", [P[0]]) + f.op(EQ, "end"),
                 "C += 1; the row ends? (C == 0)")
            f.pop()
            branch("then a new row", new_row, None)
            emit(f.bury(d) + plus(1, "n") + below_zero(f, "more", GT), "n += 1; more cells? (0 > n)")
        loop("each cell of the map", cell)
        emit(arrange(f, ["T", "M", "lastAll", "w", "F", "HW", "K", "NW", "C", "lastRow", "n"])
             + [c for _ in range(7) for c in f.op(ADD, "s")] + drop_top(f), "drop w, F, HW, K, NW, C, lastRow and n")
        f.names[-1] = "P"
        emit([FINISH] + f.push("G", []), "G ends; stone O to column 4")
        prog.east_shift()
        prog.east_shift()
        emit(f.copy("P") + f.push("_0", [P[0]]) + f.swap() + f.op(GT, "go"), "any trees? (P > 0)")
        f.pop()
        loop("each tree P, last tree first", each_P, nudge=False)
        emit([NOOP], "skipped when the map has no trees")
        emit(f.push("_0", [P[0]]) + nth(f, "x", "G") + f.push("_9", [P[9]]) + f.op(EQ, "b") + DROP_BOOL,
             "read G[0] and drop the read; stone O back to column 5")
        f.pop()
        emit(f.bury(3) + drop_top(f), "G goes under T and M; drop P")
        del f.names[0]
        emit(plus(1, "M") + below_zero(f, "more", GT), "M += 1; more maps? (0 > M)")

    def each_P():
        emit(f.copy("P") + nth(f, "Q", "G") + f.swap(), "Q = G[P], the nearest tree west of P")
        emit(f.copy("P") + plus(3, "x") + nth(f, "Pn", "G"), "Pn = G[P + 3], the tree before P")
        emit(f.dup() + f.push("_0", [P[0]]) + f.op(LT, "more"), "more trees? (0 < Pn)")
        emit(f.lift("G") + f.copy("P") + plus(4, "x") + nth(f, "lim", "G") + f.swap(), "lim = G[P + 4]")
        emit(f.copy("P") + plus(1, "x") + nth(f, "fP", "G"), "fP = G[P + 1], f of tree P")
        emit(f.copy("Q") + f.push("_0", [P[0]]) + f.op(LT, "flag"), "is Q a tree? (0 < Q)")
        emit(f.lift("fP") + f.push("_2", TWO) + f.op(SUB, "B") + div_one(f), "B = 2 - fP")
        emit(f.copy("P"), "cs = P, the slot in the column of P")
        f.names[-1] = "cs"
        emit(arrange(f, ["T", "M", "more", "Pn"] + order + ["G", "flag"]), "lay out the pair values")
        emit(TRUE)
        loop("each step of the walk west and north of P", each_step)
        emit(DROP_BOOL + f.pop(), "drop the flag")
        emit(f.lift("lim") + f.lift("P") + f.op(ADD, "s") + f.lift("B") + f.op(ADD, "s") + f.lift("cs")
             + f.op(ADD, "s") + f.lift("Q") + f.op(ADD, "s") + f.push("_0", [P[0]]) + f.op(MUL, "s") + f.lift("Pn")
             + f.op(ADD, "P"), "drop the pair values; P = Pn")
        emit(arrange(f, ["T", "M", "P", "G", "more"]), "more trees?")

    final = order + ["G", "flag", "cont"]

    def each_step():
        f.pop()
        branch("then Q is a tree: test the square", measure("process", process), measure("nextrow", nextrow))

    def process():
        emit(f.lift("Q") + f.dup() + f.bury(2) + plus(1, "x") + nth(f, "fQ", "G"), "fQ = G[Q + 1], f of tree Q")
        emit(f.copy("B") + f.op(ADD, "a"), "a = fQ + B")
        emit(f.dup() + f.bury(2) + f.copy("P") + f.op(ADD, "X") + nth(f, "cX", "G"), "cX = G[P + a], the corner beside P")
        emit(f.push("_0", [P[0]]) + f.op(LT, "hit"), "a tree there? (0 < cX)")
        f.pop()

        def corner():
            emit(f.swap() + f.lift("Q") + f.dup() + f.bury(3) + f.op(ADD, "Y") + nth(f, "cY", "G"),
                 "cY = G[Q + a], the corner beside Q")
            emit(f.push("_1", [P[1]]) + f.op(EQ, "sq"), "4 trees? (cY == 1)")
            f.pop()
            dT = f.depth("T")
            branch("then count the square",
                   measure("count", lambda: emit(f.lift("T") + plus(1, "T") + f.bury(dT), "T += 1")), None)
            emit(f.swap() + nth(f, "Qn", "G"), "Qn = G[Q], the next tree west")

        def no_corner():
            emit(f.swap() + f.push("_0", [P[0]]) + f.op(MUL, "z") + nth(f, "z", "G"),
                 "drop a; G[0] = 0, a read to keep stone O in step")
            emit(f.lift("Q") + f.op(ADD, "Q") + nth(f, "Qn", "G"), "Qn = G[Q], the next tree west")
        branch("then test the corner beside Q", corner, no_corner)
        emit(f.dup() + f.push("_0", [P[0]]) + f.op(LT, "flag") + f.swap() + f.bury(2), "is Qn a tree? (0 < Qn)")
        f.names[f.names.index("Qn")] = "Q"
        emit(arrange(f, f.names[:len(f.names) - len(final) + 1] + final[:-1]) + TRUE + f.push("cont", []),
             "the walk goes on")

    def nextrow():
        assert order == PAIRS
        emit(f.swap() + plus(1, "x") + nth(f, "M5W", "G"), "M5W = G[Q + 1] = G[1], minus the slots in a row")
        emit(f.lift("cs") + f.op(ADD, "cs"), "cs += M5W, the row above")
        emit(f.dup() + f.copy("lim") + f.swap() + f.op(GT, "cont"), "more rows? (cs > lim)")
        emit(f.bury(2) + f.dup() + f.bury(5) + nth(f, "Q", "G"), "Q = G[cs], the nearest tree west of cs")
        emit(f.dup() + f.push("_0", [P[0]]) + f.op(LT, "flag") + f.swap() + f.bury(3) + f.lift("cont"),
             "is Q a tree? (0 < Q)")
        assert f.names[-len(final):] == final, f.names

    loop("each map", each_map, nudge=False)
    emit(f.lift("T") + [PRINT, P[0], "green left"], "print T; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


if __name__ == "__main__":
    build().write(HERE / "solution.stn", HERE / "solution_comments.stn")
    build2().write(HERE / "solution2.stn", HERE / "solution2_comments.stn")
