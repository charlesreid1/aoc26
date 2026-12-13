"""Writes the Day 3 solution in stones (https://github.com/zphixon/stones): solution.stn has the
commands only, and solution_comments.stn adds a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
from stones_lib import (ADD, APPEND, DIV, FINISH, GT, IN, KEYWORDS, LT, MUL, NOOP, NTH, P, PRINT, PRINTC, START,
                        SUB, TRUE, Frame, Program)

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


def nth(f, name):
    """The index on top becomes the element of A; A stays under the element."""
    assert f.names[-2] == "A", f.names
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


def build():
    prog = Day3Program()
    emit = prog.emit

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

    emit("", "Day 3 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py ../input | stones solution.stn")
    emit("", "")
    emit([P[0], NOT, NOT, NOT], "stone G to column 11; junk bool")
    emit(["red left one"], "stone R to column 1; junk 2")
    emit([P[0], SUB], "stone Y to column 3; junk number")
    emit([START, FINISH], "stone O to column 5; junk array")

    f = Frame([])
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


if __name__ == "__main__":
    build().write(HERE / "solution.stn", HERE / "solution_comments.stn")
