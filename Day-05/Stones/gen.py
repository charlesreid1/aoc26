"""Writes the Day 5 solutions in stones (https://github.com/zphixon/stones): solution.stn (part 1)
and solution2.stn (part 2) have the commands only; solution_comments.stn and
solution2_comments.stn add a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
sys.path.insert(0, str(HERE.parent / "Python"))
import solution_bare as bare  # the button kinds
from solution2_bare import SCREEN
from stones_lib import (ADD, APPEND, DIV, DROP_BOOL, EQ, FALSE, FINISH, GT, IN, KEYWORDS, LT, MUL, NTH, P,
                        PRINT, PRINTC, START, SUB, TRUE, Frame, Program, const)

NOT = "green right"
DUMMY_LT = [P[0], P[0], LT] + DROP_BOOL  # 0 < 0, dropped: stone O two columns west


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


class Day5Program(Program):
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


def nth(f, name, array):
    """The index on top becomes the element of the array; the array stays under the element."""
    assert f.names[-2] == array, f.names
    f.names[-1] = name
    return [NTH]


def drop_top(f):
    """Drops the top number into the number below it."""
    below = f.names[-2]
    return f.push("_0", [P[0]]) + f.op(MUL, "_z") + f.op(ADD, below)


def drop_any(f):
    """Drops the top value, a number or an array: 9 == leaves a bool for the bool drop."""
    return f.push("_9", [P[9]]) + f.op(EQ, "_b") + DROP_BOOL + f.pop()


def zero(f, name):
    """The top number becomes 0."""
    return f.push("_0", [P[0]]) + f.op(MUL, name)


def plus(f, k, name):
    return f.push("_k", list(const(k))) + f.op(ADD, name)


def below_zero(f, name):
    """[x] -> [x, x < 0] by the vertical test 0 > x."""
    return f.dup() + f.push("_0", [P[0]]) + f.op(GT, name)


def arrange(f, order):
    """Lifts the named values to the top, in order."""
    return [c for name in order for c in f.lift(name)]


def blocks(prog, f):
    """branch, loop and unroll for prog, each checking the names in f at the end of the block."""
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

    def loop(note, body, shift=True):
        """A loop whose body ends by leaving the continue bool on top. With shift, an east shift
        after the loop puts stone P back in its column."""
        start = list(f.names)

        def go():
            body()
            f.pop()
            assert f.names == start, f"the body of '{note}' ends with {f.names}, started with {start}"
        prog.emit(TRUE, "the loop runs at least once")
        prog.loop(note, go, [])
        if shift:
            prog.east_shift()

    def unroll(note, body, times):
        """The loop written out: each pass after the first runs inside an if on the bool of the pass
        before, and the bool of the last pass is false whenever the loop needs at most `times` passes."""
        start = list(f.names)

        def once(left):
            def go():
                body()
                f.pop()
                assert f.names == start, f"a pass of '{note}' ends with {f.names}, started with {start}"
                if left > 1:
                    branch(f"then {note}, again", once(left - 1), None)
                else:
                    prog.emit(DROP_BOOL, f"drop the last test: {note} takes at most {times} passes")
            return go
        once(times)()
    return branch, loop, unroll


def press_code(prog, f, branch, inner):
    """Returns dispatch, which turns [.. pb b a pa v kind] into [.. r], r the value after the press.
    inner(note, body, times) runs a loop whose body leaves the continue bool, in at most times passes."""
    emit = prog.emit

    def kind_is(kind):
        emit(f.dup() + f.push("_c", list(const(kind))) + f.op(EQ, "is"), f"kind == {kind}?")
        f.pop()

    def dispatch():
        # Fields that a kind leaves unused hold 0 or 1, so each branch folds them in with + 0, - 0,
        # * 1 or / 1 in place of a drop.
        kind_is(bare.APPEND)
        branch("then append A", do_append, after_append)

    def after_append():
        kind_is(bare.MULTIPLY)
        branch("then multiply by A", do_multiply, after_multiply)

    def after_multiply():
        kind_is(bare.DIVIDE)
        branch("then divide by A", do_divide, after_divide)

    def after_divide():
        kind_is(bare.BKSP)
        branch("then bksp", do_bksp, after_bksp)

    def after_bksp():
        kind_is(bare.OCT)
        branch("then oct", do_oct, do_replace)

    def do_append():
        emit(f.op(ADD, "v"), "drop kind, which is 0, into v")
        emit(f.op(MUL, "w") + f.op(ADD, "w") + f.op(SUB, "w") + f.op(DIV, "r"),
             "r = (v * pA + A - B) / pB, with B = 0 and pB = 1")

    def do_multiply():
        emit(f.op(MUL, "v"), "drop kind, which is 1, into v")
        emit(f.op(MUL, "w") + f.op(MUL, "w") + f.op(SUB, "w") + f.op(DIV, "r"),
             "r = (v * pA * A - B) / pB, with pA = 1, B = 0 and pB = 1")

    def do_divide():
        emit(drop_top(f) + f.op(MUL, "v"), "drop kind; v * pA, with pA = 1")
        emit(f.swap() + f.bury(2), "A goes under B")
        emit(f.op(SUB, "w") + f.op(DIV, "w") + f.op(MUL, "r"), "r = (v - B) / A * pB, with B = 0 and pB = 1")

    def do_bksp():
        emit(drop_top(f) + f.op(MUL, "v") + f.op(ADD, "v"), "drop kind; v * pA + A, with pA = 1 and A = 0")
        emit(f.op(SUB, "w") + f.push("_10", list(const(10))) + f.swap() + f.op(DIV, "w") + f.op(MUL, "r"),
             "r = (v - B) / 10 * pB, with B = 0 and pB = 1")

    def do_oct():
        emit(drop_top(f), "drop kind")
        f.names[-3:-1] = ["out", "place"]
        emit(f.push("_0", [P[0]]) + f.op(SUB, "nv"),
             "out = A = 0; place = pA = 1; nv = -v; stone Y to column 2, so the loop divides first")
        inner("each octal digit of v", oct_digit, 5)
        emit(f.op(ADD, "place") + drop_top(f), "drop nv, which is 0, and place")
        emit(f.op(ADD, "w") + f.op(DIV, "r"), "r = (out + B) / pB, with B = 0 and pB = 1; stone Y to column 3")

    def oct_digit():
        # [.. out place nv], nv = -v
        emit(f.dup() + f.push("_8", [P[8]]) + f.swap() + f.op(DIV, "nq"), "nq = nv / 8, which is -(v / 8)")
        emit(f.dup() + f.bury(2) + f.push("_8", [P[8]]) + f.op(MUL, "x") + f.op(SUB, "d"),
             "d = 8 * nq - nv, the last octal digit of v")
        emit(f.copy("place") + f.op(MUL, "dp") + f.lift("out") + f.op(ADD, "out") + f.bury(2), "out += d * place")
        emit(f.swap() + f.push("_10", list(const(10))) + f.op(MUL, "place") + f.swap(), "place *= 10")
        f.names[-1] = "nv"
        emit(f.dup() + f.push("_0", [P[0]]) + f.op(GT, "more"), "more digits? (0 > nv)")

    def do_replace():
        emit(drop_top(f), "drop kind")
        emit(f.dup() + f.dup() + f.op(SUB, "out"), "out = v - v = 0; stone Y to column 2, so the walk divides first")
        emit(f.push("p", [P[1]]), "p = 1")
        inner("p *= 10 until p > v", grow, 4)
        inner("each step of the walk over the digits of v", walk, 4)
        emit(f.swap() + f.op(DIV, "out"), "out / p, with p = 1; stone Y to column 3")
        emit(f.op(ADD, "r"), "drop v, which is 0, into r")
        emit(f.bury(4) + f.op(ADD, "_x") + f.op(ADD, "_x") + f.op(ADD, "_x") + drop_top(f), "drop A, pA, B and pB")

    def grow():
        emit(f.push("_10", list(const(10))) + f.op(MUL, "p"), "p *= 10")
        emit(f.dup() + f.copy("v") + plus(f, 1, "v1") + f.op(GT, "more"), "more? (v + 1 > p)")

    def walk():
        # [pb b a pa v out p]: p = 10^(digits of v not yet walked).
        emit(f.copy("p") + f.copy("pa") + f.op(GT, "short"), "fewer digits to walk than A has? (pA > p)")
        f.pop()
        branch("then hit = 0", lambda: emit(f.push("hit", [P[0]]), "hit = 0"), test_digits)
        emit(f.push("_1", [P[1]]) + f.op(EQ, "match"), "hit == 1?")
        f.pop()
        branch("then write B in place of A", write_b, write_digit)
        emit(f.push("_1", [P[1]]) + f.copy("p") + f.op(GT, "more"), "more digits? (p > 1)")

    def test_digits():
        emit(f.copy("pa") + f.copy("p") + f.op(DIV, "q"), "q = p / pA")
        emit(f.push("_0", [P[0]]) + f.op(SUB, "nq"), "nq = -q")
        emit(f.copy("v") + f.op(DIV, "nt"), "nt = v / nq, which is -(v / q)")
        emit(f.push("_0", [P[0]]) + f.op(SUB, "t"), "t = -nt, the next digits of v")
        emit(f.copy("a") + f.op(EQ, "same"), "do the next digits spell A? (t == A)")
        f.pop()
        branch("then hit = 1", lambda: emit(f.push("hit", [P[1]]), "hit = 1"),
               lambda: emit(f.push("hit", [P[0]]), "hit = 0"))

    def write_b():
        emit(f.copy("pa") + f.lift("p") + f.op(DIV, "p"), "p = p / pA")
        emit(f.copy("p") + f.copy("a") + f.op(MUL, "ap") + f.lift("v") + f.op(SUB, "v") + f.bury(2),
             "v -= A * p, which takes A off v")
        emit(f.lift("out") + f.copy("pb") + f.op(MUL, "out") + f.copy("b") + f.op(ADD, "out") + f.bury(1),
             "out = out * pB + B")

    def write_digit():
        emit(f.push("_10", list(const(10))) + f.swap() + f.op(DIV, "p"), "p = p / 10")
        emit(f.dup() + f.push("_0", [P[0]]) + f.op(SUB, "np"), "np = -p")
        emit(f.copy("v") + f.op(DIV, "nd"), "nd = v / np, which is -d for d the next digit of v")
        emit(f.dup() + f.copy("p") + f.op(MUL, "_x") + f.lift("v") + f.op(ADD, "v") + f.bury(3),
             "v += nd * p, which takes d off v")
        emit(f.lift("out") + f.push("_10", list(const(10))) + f.op(MUL, "out") + f.op(SUB, "out") + f.bury(1),
             "out = out * 10 - nd")

    return dispatch


def press_loop_body(prog, f, branch, dispatch, arr, count, keep, keep_reads=0):
    """One pass over value arr[i] and button k: reads the value and the five numbers of the button,
    presses, runs keep on r, then steps k and i. The pass starts and ends with [.. i k .. B arr].
    With keep_reads = 1, keep makes one read, which a dummy test and a dummy read balance."""
    emit = prog.emit

    def read_field(name, offset):
        """[.. j A B] -> [.. e j A B] with e = B[j + offset]."""
        emit(f.copy("j") + plus(f, offset, "_i") + nth(f, name, "B") + f.bury(3),
             f"{name} = B[j + {offset}], under j")

    def next_value():
        emit(zero(f, "k"), "k = 0")
        d = f.depth("i")
        emit(f.lift("i") + plus(f, 1, "i") + f.bury(d), "i += 1")

    def body():
        emit(f.swap(), "B goes on top")
        emit(f.copy("k") + f.push("_5", [P[5]]) + f.op(MUL, "j") + f.bury(2), "j = 5k, where button k starts in B")
        read_field("pb", 4)
        read_field("b", 3)
        emit(DUMMY_LT, "a dummy test brings stone O back to column 4")
        read_field("a", 1)
        read_field("pa", 2)
        emit(DUMMY_LT, "a dummy test brings stone O back to column 4")
        emit(f.swap() + f.copy("i") + nth(f, "v", arr) + f.bury(3), f"v = {arr}[i], under j")
        emit(f.swap() + f.lift("j") + nth(f, "kind", "B"), "kind = B[j]; stone O stays in column 6 until the loop test")
        emit(f.swap() + f.bury(f.depth("pb")), "B goes under the numbers of the button")
        emit(f.swap() + f.bury(f.depth("pb")), f"{arr} goes under the numbers of the button")
        if keep_reads:
            emit(DUMMY_LT, "a dummy test brings stone O back to column 4")
        dispatch()
        keep()
        d = f.depth("k")
        emit(f.lift("k") + plus(f, 1, "k"), "k += 1")
        emit(f.dup() + f.copy("m") + f.op(EQ, "wrap"), "past the last button? (k == m)")
        f.pop()
        branch(f"then the next value of {arr}", next_value, None)
        emit(f.bury(d), "k goes back")
        if keep_reads:
            emit(f.push("_0", [P[0]]) + nth(f, "e", arr) + drop_any(f), f"read {arr}[0] to keep stone O in step")
        emit(f.copy(count) + f.copy("i") + f.op(LT, "more"), f"more pairs? (i < {count}); stone O back to column 4")
    return body


def setup(emit):
    emit([P[0], NOT, NOT, NOT], "stone G to column 11; junk bool")
    emit(["red left one"], "stone R to column 1; junk 2")
    emit([P[0], SUB], "stone Y to column 3; junk number")


def read_buttons(prog, f, loop):
    """Reads n and the 5n numbers of the buttons into B, still in progress; leaves [n]."""
    emit = prog.emit
    emit(f.push("n", [IN]), "read n, the button count")
    emit(f.dup() + f.push("_5", [P[5]]) + f.op(MUL, "k") + f.push("_0", [P[0]]) + f.op(SUB, "k")
         + f.push("_1", [P[1]]) + f.swap() + f.op(DIV, "k"), "k = -5n counts the numbers of the buttons, to 0")
    emit([START], "B starts: 5 numbers per button")

    def read_number():
        emit([IN, APPEND], "read a number; append the number to B")
        emit(plus(f, 1, "k") + below_zero(f, "more"), "k += 1; more numbers? (0 > k)")
    loop("each number of the buttons", read_number)
    emit(f.op(ADD, "n"), "drop k, which is 0")


def build():
    prog = Day5Program()
    emit = prog.emit
    f = Frame([])
    branch, loop, _ = blocks(prog, f)
    dispatch = press_code(prog, f, branch, lambda note, body, times: loop(note, body))
    press_step = press_loop_body(prog, f, branch, dispatch, "S", "ns",
                                 lambda: emit([APPEND] + f.pop(), "append r to V"))

    def scan_step():
        # [m B nv tot cnt x V]: V[x] joins the new S when V[x] first appears at index x.
        emit(f.push("y", [P[0]]) + f.swap(), "y = 0, under V")
        loop("each V[y] until V[y] == V[x]", search)
        emit(f.copy("x") + nth(f, "vx", "V") + f.swap(), "vx = V[x], under V")
        emit(f.copy("x") + nth(f, "vx2", "V") + f.swap(), "vx2 = V[x], under V; stone O to column 6")
        emit(f.copy("x") + f.lift("y") + f.op(GT, "first"), "does V[x] first appear at x? (y > x)")
        f.pop()
        branch("then vx joins the new S", keep, toss)
        emit(f.lift("x") + plus(f, 1, "x") + f.swap(), "x += 1")
        emit(f.copy("nv") + f.copy("x") + f.op(LT, "more"), "more values? (x < nv); stone O back to column 4")

    def search():
        # [.. x y V]; the search stops at y = x at the latest, and y ends 1 past the stop.
        emit(f.copy("y") + nth(f, "vy", "V") + f.bury(3), "vy = V[y], under x")
        emit(f.copy("x") + nth(f, "vx", "V"), "vx = V[x]")
        emit(DUMMY_LT, "a dummy test brings stone O back to column 4")
        emit(f.lift("y") + plus(f, 1, "y") + f.bury(2), "y += 1")
        emit(f.lift("vy") + f.op(EQ, "same"), "same value? (vy == vx)")
        f.pop()
        branch("then the search stops", lambda: emit(f.push("more", FALSE), "more = false"),
               lambda: emit(f.push("more", TRUE), "more = true"))

    def keep():
        emit(f.lift("vx") + [APPEND] + f.pop(), "append vx to the new S")
        emit(f.lift("vx2") + f.lift("tot") + f.op(ADD, "tot") + f.bury(3), "tot += vx")
        emit(f.lift("cnt") + plus(f, 1, "cnt") + f.bury(2), "cnt += 1")

    def toss():
        emit(f.lift("vx") + drop_any(f) + f.lift("vx2") + drop_any(f), "drop vx and vx2")

    emit("", "Day 5 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py ../input | stones solution.stn")
    emit("", "")
    setup(emit)
    read_buttons(prog, f, loop)
    emit(plus(f, 1, "m"), "m = n + 1 buttons, with [*1] as button n")
    record = (bare.MULTIPLY, 1, 1, 0, 1)
    emit([c for x in record for c in list(const(x)) + [APPEND]], "append the record of [*1]: 1, 1, 1, 0, 1")
    emit([FINISH] + f.push("B", []), "B ends; stone O to column 5")
    emit([START, P[0], APPEND, FINISH] + f.push("S", []), "S = [0], the value before any press; stone O to column 4")
    emit(f.push("ns", [P[1]]) + f.push("i", [P[0]]) + f.push("k", [P[0]]), "ns = 1, the length of S; i = 0; k = 0")
    emit(f.lift("B") + f.lift("S"), "B and S go on top")

    for level in (1, 2, 3):
        assert f.names == ["m", "ns", "i", "k", "B", "S"], f.names
        emit("", "")
        emit([START], f"level {level}: V starts, the value of every button pressed on every value in S")
        loop("each value S[i] and button k", press_step)
        emit(f.push("_0", [P[0]]) + nth(f, "e", "S"), "read S[0] so the finish of V brings stone O back to column 4")
        emit([FINISH] + f.push("V", []), "V ends")
        for name in ("e", "S", "k", "i"):
            emit(f.lift(name) + drop_any(f), f"drop {name}")
        emit(f.lift("ns") + f.copy("m") + f.op(MUL, "nv"), "nv = ns * m, the length of V")
        emit(f.push("tot", [P[0]]) + f.push("cnt", [P[0]]) + f.push("x", [P[0]]) + f.lift("V"),
             "tot = 0, the sum of the new S; cnt = 0, the length of the new S; x = 0")
        emit([START], "the new S starts")
        # no east shift after the last loop, so column 10 is free for stone G at the end
        loop("each value V[x]", scan_step, shift=level < 3)
        emit(f.push("_0", [P[0]]) + nth(f, "e", "V"), "read V[0] so the finish of the new S brings stone O back")
        emit([FINISH] + f.push("S", []), "the new S ends")
        for name in ("e", "V", "x", "nv"):
            emit(f.lift(name) + drop_any(f), f"drop {name}")
        if level < 3:
            emit(f.lift("tot") + drop_any(f), "drop tot")
            f.names[f.names.index("cnt")] = "ns"
            emit(f.push("i", [P[0]]) + f.push("k", [P[0]]) + f.lift("B") + f.lift("S"),
                 "ns = cnt; i = 0; k = 0; B and S go on top")

    emit("", "")
    emit(f.lift("tot") + [PRINT, P[0], "green left"], "print tot; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


def build2():
    prog = Day5Program()
    emit = prog.emit
    f = Frame([])
    branch, loop, unroll = blocks(prog, f)
    # Values of F stay below 10000, so oct takes at most 5 digits and A->B at most 4 steps of each loop.
    dispatch = press_code(prog, f, branch, unroll)

    def keep_reached():
        # [.. nR T B F r]: r joins R when r fits the screen and T[r] == 0.
        emit(f.copy("r") + f.push("_s", list(const(SCREEN))) + f.op(GT, "fits"), "does r fit the screen? (10000 > r)")
        f.pop()
        branch("then find r in T", look_up_reached,
               lambda: emit(drop_any(f) + f.push("_0", [P[0]]) + nth(f, "e", "F") + drop_any(f),
                            "drop r; read F[0] to keep stone O in step"))

    def look_up_reached():
        emit(f.lift("T") + f.copy("r") + nth(f, "t", "T") + f.swap() + f.bury(4), "t = T[r]; T goes back")
        emit(f.push("_0", [P[0]]) + f.op(EQ, "unseen"), "unseen? (t == 0)")
        f.pop()
        branch("then r joins R", join_reached, lambda: emit(drop_any(f), "drop r"))

    def join_reached():
        emit([APPEND] + f.pop(), "append r to R")
        d = f.depth("nR")
        emit(f.lift("nR") + plus(f, 1, "nR") + f.bury(d), "nR += 1")

    press_step = press_loop_body(prog, f, branch, dispatch, "F", "nF", keep_reached, keep_reads=1)

    def cap(name):
        emit(f.copy("nR") + f.copy(name) + f.op(GT, "over"), f"{name} past the end of R? ({name} > nR)")
        f.pop()
        branch(f"then {name} = nR", lambda: emit(zero(f, name) + f.copy("nR") + f.op(ADD, name), f"{name} = nR"), None)

    def update(name, cmds_fn):
        """Lifts the named value, runs cmds_fn on top of the value, and puts the value back."""
        d = f.depth(name)
        emit(f.lift(name), f"{name} goes on top")
        cmds_fn()
        emit(f.bury(d), f"{name} goes back")

    def div_one():
        return f.push("_1", [P[1]]) + f.swap() + f.op(DIV, f.names[-1])

    def merge_sort():
        # [.. nR B F R] -> the same names, with R sorted. A pair of runs is R[i:mid] and R[mid:hi],
        # with na = i - mid and nb = j - hi counting each run to 0.
        emit(f.push("w", [P[1]]) + f.push("go", [P[1]]) + f.push("j", [P[0]]) + f.push("nb", [P[0]])
             + f.push("i", [P[0]]) + f.push("na", [P[0]]) + f.lift("R"),
             "w = 1, the width of the sorted runs; go = 1 while passes remain; j = nb = i = na = 0")
        emit([START], "the first merge pass starts")
        next_pair()
        loop("each value of each merge pass", merge_step)
        for name in ("w", "go", "j", "nb", "i", "na"):
            emit(f.lift(name) + drop_any(f), f"drop {name}")

    def next_pair():
        # Runs na and nb are both 0 here, and the next pair starts at j.
        update("i", lambda: emit(zero(f, "i") + f.copy("j") + f.op(ADD, "i"), "i = j"))
        emit(f.copy("i") + f.copy("w") + f.op(ADD, "mid"), "mid = i + w")
        cap("mid")
        emit(f.copy("mid") + f.copy("w") + f.op(ADD, "hi"), "hi = mid + w")
        cap("hi")
        update("na", lambda: emit(f.copy("mid") + f.copy("i") + f.op(SUB, "_d") + div_one() + f.op(ADD, "na"),
                                  "na = i - mid"))
        update("j", lambda: emit(zero(f, "j") + f.copy("mid") + f.op(ADD, "j"), "j = mid"))
        update("nb", lambda: emit(f.copy("hi") + f.copy("j") + f.op(SUB, "_d") + div_one() + f.op(ADD, "nb"),
                                  "nb = j - hi"))
        emit(drop_any(f) + drop_any(f), "drop hi and mid")

    def first_has():
        emit(f.swap() + plus(f, 1, "take") + f.swap(), "take = 1")
        emit(f.copy("nb") + f.push("_0", [P[0]]) + f.op(GT, "in_b"), "values to take from the second run? (0 > nb)")
        f.pop()
        branch("then compare the runs", compare_runs, None)

    def compare_runs():
        emit(f.copy("j") + nth(f, "vj", "R") + f.swap(), "vj = R[j], under R")
        emit(f.copy("i") + nth(f, "vi", "R") + f.lift("vj") + f.op(LT, "less"),
             "vi = R[i]; the second run first? (vj < vi); stone O back to column 4")
        f.pop()
        branch("then take = 0", lambda: emit(f.swap() + zero(f, "take") + f.swap(), "take = 0"), None)

    def take_from(index, count):
        emit(f.copy(index) + nth(f, "x", "R") + [APPEND] + f.pop(), f"append R[{index}]")
        update(index, lambda: emit(plus(f, 1, index), f"{index} += 1"))
        update(count, lambda: emit(plus(f, 1, count), f"{count} += 1"))

    def pair_end():
        emit(f.copy("j") + f.copy("nR") + f.op(EQ, "done"), "the pass done? (j == nR)")
        f.pop()
        branch("then the next pass", next_pass, None)
        next_pair()

    def next_pass():
        emit(f.push("_0", [P[0]]) + nth(f, "e", "R"), "read R[0] so the finish brings stone O back")
        emit([FINISH] + f.push("out", []), "the pass ends")
        emit(f.lift("e") + drop_any(f) + f.lift("R") + drop_any(f), "drop e and the old R")
        f.names[-1] = "R"
        emit([START], "the next pass starts")
        update("w", lambda: emit(f.dup() + f.op(ADD, "w"), "w *= 2"))
        update("j", lambda: emit(zero(f, "j"), "j = 0"))

        def go():
            emit(zero(f, "go") + f.copy("w") + f.copy("nR") + f.op(GT, "more"), "go = 0; passes remain? (nR > w)")
            f.pop()
            branch("then go = 1", lambda: emit(plus(f, 1, "go"), "go = 1"), None)
        update("go", go)

    def merge_step():
        # [.. w go j nb i na R]: one value of the merge of R[i:mid] and R[mid:hi].
        emit(f.push("take", [P[0]]) + f.swap(), "take = 0, under R; 1 takes R[i]")
        emit(f.copy("na") + f.push("_0", [P[0]]) + f.op(GT, "in_a"), "values to take from the first run? (0 > na)")
        f.pop()
        branch("then the first run has a value", first_has, None)
        emit(f.lift("take") + f.push("_1", [P[1]]) + f.op(EQ, "from_a"), "take == 1?")
        f.pop()
        branch("then take R[i]", lambda: take_from("i", "na"), lambda: take_from("j", "nb"))
        emit(f.copy("na") + f.copy("nb") + f.op(ADD, "_s") + f.push("_0", [P[0]]) + f.op(EQ, "used"),
             "both runs used? (na + nb == 0)")
        f.pop()
        branch("then the next pair of runs", pair_end, None)
        emit(f.push("_0", [P[0]]) + nth(f, "e", "R") + drop_any(f), "read R[0] to keep stone O in step")
        emit(f.copy("go") + f.push("_0", [P[0]]) + f.op(LT, "more"), "passes remain? (0 < go); stone O back to column 4")

    def frontier_step():
        # [.. nF2 lastp r R]: the first copy of each value of the sorted R joins the new F.
        emit(f.copy("r") + nth(f, "w", "R") + f.swap(), "w = R[r], under R")
        emit(f.push("_0", [P[0]]) + nth(f, "e", "R") + drop_any(f), "read R[0] to keep stone O in step")
        emit(f.copy("lastp") + f.copy("w") + plus(f, 1, "w1") + f.op(GT, "new"), "w past the last value? (w + 1 > lastp)")
        f.pop()
        branch("then w joins the new F", join_frontier, None)
        emit(f.lift("lastp") + zero(f, "lastp") + f.lift("w") + f.op(ADD, "lastp") + plus(f, 1, "lastp") + f.bury(2),
             "lastp = w + 1")
        emit(f.lift("r") + plus(f, 1, "r") + f.bury(1), "r += 1")
        emit(f.copy("nR") + f.copy("r") + f.op(LT, "more"), "more values in R? (r < nR); stone O back to column 4")

    def join_frontier():
        emit(f.copy("w") + [APPEND] + f.pop(), "append w to the new F")
        d = f.depth("total")
        emit(f.copy("w") + f.lift("total") + f.op(ADD, "total") + f.bury(d), "total += w")
        d = f.depth("nF2")
        emit(f.lift("nF2") + plus(f, 1, "nF2") + f.bury(d), "nF2 += 1")

    def grown_step():
        # [.. nF fi v F T]: the new T is T with a 1 at each value of F.
        emit(f.copy("fi") + f.copy("nF") + f.op(GT, "room"), "values of F to merge? (nF > fi)")
        f.pop()
        branch("then compare F[fi] with v", compare_frontier,
               lambda: emit(f.push("_0", [P[0]]) + nth(f, "hit", "T") + zero(f, "hit"),
                            "hit = 0 * T[0], a read that keeps stone O in step"))
        emit(f.bury(2) + f.copy("v") + nth(f, "t", "T"), "hit goes under F; t = T[v]")
        emit(f.copy("hit") + f.op(ADD, "t") + [APPEND] + f.pop(), "append t + hit to the new T")
        d = f.depth("fi")
        emit(f.lift("hit") + f.lift("fi") + f.op(ADD, "fi") + f.bury(d - 1), "fi += hit")
        emit(f.lift("v") + plus(f, 1, "v") + f.bury(2), "v += 1")
        emit(f.push("_s", list(const(SCREEN))) + f.copy("v") + f.op(LT, "more"),
             "more values? (v < 10000); stone O back to column 4")

    def compare_frontier():
        emit(f.swap() + f.copy("fi") + nth(f, "x", "F") + f.copy("v") + f.op(EQ, "same"), "F[fi] == v?")
        f.pop()
        branch("then hit = 1", lambda: emit(f.push("hit", [P[1]]), "hit = 1"),
               lambda: emit(f.push("hit", [P[0]]), "hit = 0"))
        emit(f.swap() + f.bury(2), "F goes under T")

    def level():
        # [m total B T nF F]: one level of the breadth-first search.
        emit([START], "R starts: each press of a button on a value of F that stays below 10000")
        emit(f.push("nR", [P[0]]) + f.push("i", [P[0]]) + f.push("k", [P[0]]) + arrange(f, ["nF", "i", "k", "nR", "T", "B", "F"]),
             "nR = 0, the length of R; i = 0; k = 0")
        loop("each value F[i] and button k", press_step)
        emit(f.push("_0", [P[0]]) + nth(f, "e", "F"), "read F[0] so the finish of R brings stone O back to column 4")
        emit([FINISH] + f.push("R", []), "R ends")
        for name in ("e", "i", "k"):
            emit(f.lift(name) + drop_any(f), f"drop {name}")
        emit(f.push("_1", [P[1]]) + f.copy("nR") + f.op(GT, "many"), "more than 1 value in R? (nR > 1)")
        f.pop()
        branch("then sort R", merge_sort, None)
        emit([START], "the new F starts")
        emit(f.push("nF2", [P[0]]) + f.push("lastp", [P[0]]) + f.push("r", [P[0]])
             + arrange(f, ["nF", "nR", "B", "F", "T", "nF2", "lastp", "r", "R"]),
             "nF2 = 0, the length of the new F; lastp = 0, 1 past the last value of R; r = 0")
        emit(f.push("_0", [P[0]]) + f.copy("nR") + f.op(GT, "any"), "any value in R? (nR > 0)")
        f.pop()
        branch("then walk R", lambda: loop("each value R[r]", frontier_step), None)
        emit(f.lift("T") + f.push("_0", [P[0]]) + nth(f, "e", "T"), "read T[0] so the finish of the new F brings stone O back")
        emit([FINISH] + f.push("F2", []), "the new F ends")
        for name in ("e", "R", "lastp", "r", "nR", "F", "nF"):
            emit(f.lift(name) + drop_any(f), f"drop {name}")
        emit([START], "the new T starts")
        emit(f.push("fi", [P[0]]) + f.push("v", [P[0]]) + arrange(f, ["nF2", "fi", "v", "F2", "T"]),
             "fi = 0, the next value of the new F to merge; v = 0")
        f.names[f.names.index("nF2")], f.names[f.names.index("F2")] = "nF", "F"
        loop("each value v of the screen", grown_step)
        emit(f.push("_0", [P[0]]) + nth(f, "e", "T"), "read T[0] so the finish of the new T brings stone O back")
        emit([FINISH] + f.push("T2", []), "the new T ends")
        for name in ("e", "T", "fi", "v"):
            emit(f.lift(name) + drop_any(f), f"drop {name}")
        f.names[f.names.index("T2")] = "T"
        emit(arrange(f, ["B", "T", "nF", "F"]), "B, T, nF and F go on top")
        emit(f.push("_0", [P[0]]) + f.copy("nF") + f.op(GT, "more"), "new values reached? (nF > 0)")

    emit("", "Day 5 part 2 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py ../input | stones solution2.stn")
    emit("", "")
    setup(emit)
    read_buttons(prog, f, loop)
    f.names[-1] = "m"
    emit([FINISH] + f.push("B", []), "m = n buttons; B ends; stone O to column 5")
    emit([START, P[1], APPEND] + f.push("c", [P[1]]), "T starts: T[v] is 1 once some presses reach v; T[0] = 1; c = 1")

    def zero_entry():
        emit([P[0], APPEND], "append 0 to T")
        emit(plus(f, 1, "c") + f.copy("c") + f.push("_s", list(const(SCREEN))) + f.op(GT, "more"),
             "c += 1; more? (10000 > c)")
    loop("each entry of T past T[0]", zero_entry)
    emit(drop_any(f), "drop c")
    emit([FINISH] + f.push("T", []), "T ends; stone O to column 4")
    emit(f.push("_0", [P[0]]) + nth(f, "e", "T"), "read T[0] so the finish of F brings stone O back to column 4")
    emit([START, P[0], APPEND, FINISH] + f.push("F", []), "F = [0], the values the last level reached first")
    emit(f.lift("e") + drop_any(f), "drop e")
    emit(f.push("total", [P[0]]) + f.push("nF", [P[1]]) + arrange(f, ["B", "T", "nF", "F"]),
         "total = 0; nF = 1, the length of F")
    assert f.names == ["m", "total", "B", "T", "nF", "F"], f.names
    emit("", "")
    # no east shift after the last loop, so column 10 is free for stone G at the end
    loop("each level of the search", level, shift=False)
    emit("", "")
    emit(f.lift("total") + [PRINT, P[0], "green left"], "print total; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


if __name__ == "__main__":
    build().write(HERE / "solution.stn", HERE / "solution_comments.stn")
    build2().write(HERE / "solution2.stn", HERE / "solution2_comments.stn")
