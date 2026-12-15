"""Writes the Day 4 solutions in stones (https://github.com/zphixon/stones): solution.stn (part 1)
and solution2.stn (part 2) have the commands only; solution_comments.stn and
solution2_comments.stn add a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
from stones_lib import (ADD, APPEND, DIV, DROP_BOOL, EQ, FINISH, GT, IN, KEYWORDS, LT, MUL, NOOP, NTH, P,
                        PRINT, PRINTC, START, SUB, TRUE, Frame, Program, const)

NOT = "green right"

# Each barcode's array A: A[0] = 1, the color table at A[1] to A[49], L cells from A[BASE], L cells of END.
# S = 7 * seen + 1, so A[S + c] is the S after cell c, or 0 when cell c clashes with seen.
BASE = 50
END = 8


def table():
    """A[1] to A[49], from the color test and the update of seen in solution_bare.py."""
    out = []
    for seen in range(7):
        for c in range(7):
            if c * seen * seen == seen * c * c:
                out.append(7 * (c if c > seen else seen) + 1)
            else:
                out.append(0)
    return out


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


class Day4Program(Program):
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


def nth(f, name, array="A"):
    """The index on top becomes the element of the array; the array stays under the element."""
    assert f.names[-2] == array, f.names
    f.names[-1] = name
    return [NTH]


def drop_top(f):
    """Drops the top number into the number below it."""
    below = f.names[-2]
    return f.push("_0", [P[0]]) + f.op(MUL, "_z") + f.op(ADD, below)


def below_zero(f, name):
    """[x] -> [x, x < 0] by the vertical test 0 > x."""
    return f.dup() + f.push("_0", [P[0]]) + f.op(GT, name)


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


def plus(f, k, name):
    return f.push("_k", list(const(k))) + f.op(ADD, name)


def negate(f, name):
    """The top number x becomes -x; stone Y steps west and back."""
    return f.push("_0", [P[0]]) + f.op(SUB, name) + div_one(f)


def drop_any(f):
    """Drops the top value, a number or an array: 9 == leaves a bool for the bool drop."""
    return f.push("_9", [P[9]]) + f.op(EQ, "_b") + DROP_BOOL + f.pop()


def append_table(emit):
    """A[0] = 1 and the color table, appended to the array in progress."""
    emit([P[1], APPEND], "A[0] = 1")
    rows = table()
    for seen in range(7):
        emit([cmd for v in rows[7 * seen:7 * seen + 7] for cmd in list(const(v)) + [APPEND]],
             f"A[{7 * seen + 1}] to A[{7 * seen + 7}], the table for seen = {seen}")


def pad_and_scan(prog, f):
    """From the cell count L on top, with A in progress: appends L padding cells, finishes A and runs
    the scan, which leaves n, start, I, S, A and c on the stack."""
    emit = prog.emit
    branch, loop = blocks(prog, f)
    emit(negate(f, "k"), "k = -L counts the cells past the end, to 0")
    emit(TRUE)

    def pad_cell():
        emit([P[END], APPEND], "append 8, a cell past the end")
        emit(plus(f, 1, "k") + below_zero(f, "more"), "k += 1; more? (0 > k)")
    loop("each cell past the end", pad_cell)
    prog.east_shift()
    emit(plus(f, 1, "n") + f.push("start", [P[0]]) + f.push("I", list(const(BASE))) + f.push("S", [P[1]]),
         "n = k + 1 = 1; start = 0; I = 50, the first cell; S = 1, no color yet")
    emit([FINISH] + f.push("A", []), "A ends; stone O to column 4")
    emit(f.push("i", list(const(BASE))) + nth(f, "c"), "c = A[I]; stone O to column 5")

    def each_step():
        emit(f.swap() + f.bury(2) + f.op(ADD, "x") + nth(f, "v"), "v = A[S + c], the S after cell c, or 0 for a clash")
        emit(f.dup() + f.push("_0", [P[0]]) + f.op(LT, "fits"), "no clash? (0 < v)")
        f.pop()
        branch("then cell c fits the class", fits, clash)

    def fits():
        emit(f.swap(), "S = v goes under A")
        f.names[-2] = "S"
        emit(f.lift("I") + f.copy("n") + f.op(ADD, "I") + f.dup() + f.bury(3) + nth(f, "c"),
             "I += n; c = A[I], the next cell of the class")
        emit(f.dup() + f.push("_8", [P[END]]) + f.op(EQ, "end"), "past the end? (c == 8)")
        f.pop()
        branch("then the class ends", next_class, lambda: emit(f.push("more", TRUE), "the scan goes on"))

    def next_class():
        emit(f.push("_0", [P[0]]) + f.op(MUL, "z") + nth(f, "S1"), "S1 = A[0] = 1, a read that keeps stone O in step")
        emit(f.swap() + f.bury(3), "A goes under I and S")
        emit(f.bury(2) + f.op(ADD, "x") + drop_top(f), "drop I and S")
        emit(f.lift("start") + plus(f, 1, "start"), "start += 1, the next class")
        emit(f.copy("n") + f.copy("start") + f.op(LT, "more"), "more classes? (start < n)")
        emit(f.swap() + f.dup() + f.bury(4) + plus(f, BASE, "I"), "I = 50 + start, the first cell of the class")
        emit(f.dup() + f.bury(4) + f.lift("A") + f.swap() + nth(f, "c"), "c = A[I]")
        emit(f.lift("more"), "more goes on top")
        f.names[f.names.index("S1")] = "S"

    def clash():
        emit(plus(f, BASE, "Inew") + f.dup() + f.bury(2) + nth(f, "c"), "v is 0, so I = v + 50, the first cell; c = A[I]")
        emit(f.lift("I") + f.push("_0", [P[0]]) + f.op(MUL, "S") + plus(f, 1, "S") + f.bury(2),
             "S = 1, no color yet, in place of the old I")
        f.names[f.names.index("Inew")] = "I"
        d = f.depth("start")
        emit(f.lift("start") + f.push("_0", [P[0]]) + f.op(MUL, "start") + f.bury(d), "start = 0")
        d = f.depth("n")
        emit(f.lift("n") + plus(f, 1, "n") + f.bury(d), "n += 1")
        emit(f.push("more", TRUE), "the scan goes on")

    emit(TRUE)
    loop("each step of the scan: cell c of class start, for n instructions", each_step)


def build():
    prog = Day4Program()
    emit = prog.emit
    f = Frame([])
    branch, loop = blocks(prog, f)

    emit("", "Day 4 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py ../input | stones solution.stn")
    emit("", "")
    setup(emit)
    emit(f.push("T", [P[0]]), "T = 0, the sum of the fewest instructions")
    emit(f.push("B", [IN]) + negate(f, "B"), "read the barcode count; B = -count")
    emit(below_zero(f, "go"), "any barcodes? (0 > B)")
    f.pop()

    def each_barcode():
        emit(f.push("L", [IN]) + [START], "read L, the length of the barcode; A starts")
        append_table(emit)
        emit(f.dup() + negate(f, "k"), "k = -L counts the cells, to 0")
        emit(TRUE)

        def copy_cell():
            emit([IN, APPEND], "read a cell; append the cell")
            emit(plus(f, 1, "k") + below_zero(f, "more"), "k += 1; more cells? (0 > k)")
        loop("each cell of the barcode", copy_cell)
        emit(f.op(ADD, "L"), "drop k, which is 0")
        prog.east_shift()
        pad_and_scan(prog, f)
        emit(drop_any(f) + drop_any(f), "drop c and A")
        emit(f.op(ADD, "x") + f.op(ADD, "x") + drop_top(f), "drop start, I and S")
        emit(f.lift("T") + f.op(ADD, "T") + f.swap(), "T += n")
        emit(plus(f, 1, "B") + below_zero(f, "more"), "B += 1; more barcodes? (0 > B)")

    loop("each barcode", each_barcode, nudge=False)
    emit([NOOP], "skipped when there are no barcodes")
    emit(f.lift("T") + [PRINT, P[0], "green left"], "print T; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


def build2():
    prog = Day4Program()
    emit = prog.emit
    f = Frame([])
    branch, loop = blocks(prog, f)

    emit("", "Day 4 part 2 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py ../input | stones solution2.stn")
    emit("", "")
    setup(emit)
    emit(f.push("L", [P[0]]), "L = 0, the cells of the whole document")
    emit(f.push("B", [IN]) + negate(f, "B"), "read the barcode count; B = -count")
    emit([START], "A starts")
    append_table(emit)
    emit(TRUE)

    def each_barcode():
        emit(f.push("m", [IN]) + f.dup() + f.lift("L") + f.op(ADD, "L") + f.bury(2),
             "read m, the length of the barcode; L += m")
        emit(negate(f, "k"), "k = -m counts the cells, to 0")
        emit(TRUE)

        def copy_cell():
            emit([IN, APPEND], "read a cell; append the cell")
            emit(plus(f, 1, "k") + below_zero(f, "more"), "k += 1; more cells? (0 > k)")
        loop("each cell of the barcode", copy_cell)
        emit(f.op(ADD, "B"), "drop k, which is 0")
        emit(plus(f, 1, "B") + below_zero(f, "more"), "B += 1; more barcodes? (0 > B)")
    loop("each barcode: append its cells to A", each_barcode, nudge=False)
    emit(f.op(ADD, "L"), "drop B, which is 0")
    prog.east_shift()
    prog.east_shift()
    pad_and_scan(prog, f)
    emit(f.lift("n") + [PRINT, P[0], "green left"], "print n; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


if __name__ == "__main__":
    build().write(HERE / "solution.stn", HERE / "solution_comments.stn")
    build2().write(HERE / "solution2.stn", HERE / "solution2_comments.stn")
