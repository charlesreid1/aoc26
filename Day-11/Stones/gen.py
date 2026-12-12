"""Writes the Day 11 solutions in stones (https://github.com/zphixon/stones): solution.stn (part 1)
and solution2.stn (part 2) have the commands only; solution_comments.stn and
solution2_comments.stn add a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
from stones_lib import (ADD, DIV, DROP, DUP, EQ, GT, IN, MUL, NOOP, OVER, P, PRINT, PRINTC, ROLL,
                        SUB, SWAP, TRUE, Frame, Program, const)

ITEM = 2026  # item number of the official North Pole hard copy of pi

# Part 2 keeps a ring of pairs d p: d more starting values reach acc = p than reach acc = p - 1.
# In a turn the pair in hand is on top, these scalars sit under the pair, then the next pair.
SCALARS = ["k", "D", "bal", "sign", "u", "limit", "side"]  # bottom to top
PAIRS = 2  # the ring starts with pairs of zeros, so a pair always has a next pair


def start(prog, part):
    prog.emit("", f"Day 11 part {part} in stones. The numbers come from shape.awk:")
    prog.emit("", f"awk -f shape.awk ../input | stones {NAMES[part]}.stn")
    prog.emit("", "")
    prog.emit([P[0], "green right", "green right", "green right"], "stone G to column 11; junk bool")
    prog.emit([P[1], P[0], "orange left two", P[1], "orange left two"], "stone O 4 columns west")
    prog.emit([NOOP, "orange left one"], "stone O to column 1; junk array")


def finish(prog):
    prog.emit([PRINT, P[0], "green left"], "print; stone G steps aside")
    prog.emit([P[9], P[1], ADD, PRINTC], "newline")


def build1():
    prog = Program()
    emit = prog.emit
    start(prog, 1)
    emit(list(const(ITEM)), f"acc = {ITEM}, the item number")


    def instruction():
        emit(OVER + [MUL, IN, ADD], "acc, new = sign * acc + add")
        emit(SWAP + [DUP, IN, MUL, IN, GT], "new, acc, is limit above side * acc?")
        prog.if_else("the instruction runs",
                     lambda: emit(DROP, "keep new"),
                     lambda: emit(SWAP + DROP, "keep acc"))
        emit([P[1]], "flag 1: more to read")


    def each_instruction():
        emit([IN, DUP, P[0], EQ], "read sign; is sign 0, the end marker?")
        prog.if_else("end of the list; the 0 stays as the flag", otherwise=instruction)


    emit(TRUE)
    prog.loop("each instruction", each_instruction, [P[1], EQ])
    finish(prog)
    return prog


def build2():
    prog = Program()
    emit = prog.emit
    start(prog, 2)
    emit([P[0]] * (2 * PAIRS) + list(const(2 * PAIRS + 6)), f"ring of {PAIRS} pairs d p of zeros; D = {2 * PAIRS + 6}")


    def each_pair():
        f = Frame(["dn", "pn"] + SCALARS + ["d", "p"])
        emit(f.swap() + f.bury(5), "d waits under sign")
        emit(f.dup() + f.bury(4), "a copy of p waits under u")
        emit(f.swap() + f.dup() + f.sink() + f.op(MUL, "t"), "t = side * p; side sinks under the next pair")
        emit(f.swap() + f.dup() + f.sink() + f.op(GT, "runs"), "limit sinks; is limit above t?")
        f.pop()
        fork, ends = list(f.names), []


        def moves():
            emit(f.dup() + f.sink() + f.op(ADD, "q"), "u sinks; q = p + u")
            emit(f.swap() + f.dup() + f.sink(), "sign sinks")
            emit(f.dup() + f.bury(2) + f.op(MUL, "p"), "p = sign * q")
            emit(f.bury(3) + f.copy("d") + f.op(MUL, "d"), "p waits under bal; new d = sign * d")
            emit(f.bury(2) + f.op(ADD, "bal"), "bal += d")
            emit(f.sink() + f.swap(), "bal sinks; d p")


        def stays():
            emit(f.sink() + f.swap() + f.sink(), "u and sign sink")
            emit(f.bury(2) + f.dup() + f.bury(2) + f.swap() + f.op(SUB, "bal"), "p waits under bal; bal -= d")
            emit(f.push("1", [P[1]]) + f.swap() + f.op(DIV, "bal"), "bal / 1 moves stone Y back")
            emit(f.sink() + f.swap(), "bal sinks; d p")


        def branch(body):
            def run():
                f.names = list(fork)
                body()
                ends.append(list(f.names))
            return run


        prog.if_else("then p is on the side that moves", branch(moves), branch(stays))
        assert ends[0] == ends[1] == SCALARS[2:] + ["dn", "pn", "k", "D", "d", "p"], ends
        emit(f.lift("D") + f.dup() + f.bury(2) + f.dup() + f.bury(4), "k D d D p D")
        emit(f.push("1", [P[1]]) + f.op(ADD, "D") + [ROLL] + f.pop(2) + [ROLL] + f.pop(2),
             "p goes under the ring, D + 1 deep, then d, D deep")
        emit(f.swap() + f.push("1", [P[1]]) + f.op(ADD, "k") + f.swap() + f.sink(), "k += 1; D sinks")
        emit(f.dup() + f.sink(), "k sinks; a copy stays for the test")
        assert f.names == SCALARS + ["dn", "pn", "k"], f.names


    def add_pairs(f):
        emit(f.bury(2), "dA waits under limit")
        emit(f.dup() + f.bury(2) + f.op(MUL, "sl") + f.swap(), "side * limit, side")
        emit(f.push("1", [P[1]]) + f.op(SUB, "h") + f.push("2", const(2)) + f.swap() + f.op(DIV, "h")
             + f.op(ADD, "cut"), "cut = side * limit + (1 - side) / 2, the lowest acc above the cut")
        emit(f.dup() + f.lift("u") + f.op(ADD, "cu"), "dA cut, cut + u")
        emit(f.lift("sign") + f.dup() + f.bury(2) + f.op(MUL, "pB"), "pB = sign * (cut + u)")
        emit(f.copy("dA") + f.bury(2) + f.bury(2) + f.op(MUL, "sd"), "dA cut pB, sign * dA")
        emit(f.push("0", [P[0]]) + f.op(SUB, "dB") + f.push("1", [P[1]]) + f.swap() + f.op(DIV, "dB") + f.swap(),
             "dB = 0 - sign * dA; the ring gains dA cut dB pB")
        emit(f.lift("D") + f.push("4", [P[4]]) + f.op(ADD, "D") + f.lift("k") + f.op(ADD, "D"),
             "D += 4; k is 0, so D + k = D")
        assert f.names == ["d", "p", "dA", "cut", "dB", "pB", "D"], f.names


    def more(f):
        emit(f.copy("side") + f.op(MUL, "dA"), "dA = side * c")
        emit(f.dup() + f.push("0", [P[0]]) + f.op(EQ, "zero"), "is dA 0?")
        f.pop()
        prog.if_else("no new pairs",
                     lambda: emit([ADD] * 4 + [P[0], MUL, ADD, ADD], "drop the scalars; k is 0, so D + k = D"),
                     lambda: add_pairs(f))
        emit([P[1]], "flag 1: more to read")


    def each_instruction():
        f = Frame(["d", "p", "D"])
        emit(f.dup() + f.push("6", const(6)) + f.op(SUB, "e") + f.push("2", const(2)) + f.swap() + f.op(DIV, "k"),
             "k = (6 - D) / 2, minus the number of pairs")
        emit(f.bury(3) + f.bury(2), "k and D go under the top pair")
        emit(f.push("bal", [P[0]]) + f.bury(2), "bal = 0")
        emit(f.push("sign", [IN]) + f.dup() + f.push("0", [P[0]]) + f.op(EQ, "end"), "read sign; is sign 0, the end marker?")
        f.pop()
        prog.if_else(f"end of the list: count the starting values that reach {ITEM}",
                     lambda: emit([P[0], P[1]] + list(const(ITEM + 1)), f"add = 0, side = 1, limit = {ITEM + 1}"),
                     lambda: emit([IN, IN, IN], "read add, side, limit"))
        f.names += ["add", "side", "limit"]
        emit(f.bury(5) + f.bury(4), "limit and side go under the pair")
        emit(f.swap() + f.dup() + f.bury(6), "a copy of sign goes under limit")
        emit(f.dup() + f.push("1", [P[1]]) + f.op(SUB, "h") + f.push("2", const(2)) + f.swap() + f.op(DIV, "h"),
             "h = (1 - sign) / 2")
        emit(f.swap() + f.bury(2) + f.op(ADD, "s") + f.op(MUL, "u") + f.bury(4), "u = sign * (add + h) goes under limit")
        assert f.names == SCALARS + ["d", "p"], f.names
        emit(TRUE)
        prog.loop("each pair", each_pair, [P[0], GT])
        emit(f.bury(8) + f.bury(8), "the top pair goes under the scalars")
        emit(f.lift("bal") + f.copy("side") + f.op(MUL, "sb"), "side * bal")
        emit(f.push("0", [P[0]]) + f.swap() + f.op(SUB, "sb") + f.push("2", const(2)) + f.swap() + f.op(DIV, "half")
             + f.push("1", [P[1]]) + f.op(ADD, "c"), "c = 1 + side * bal / 2 starting values reach the acc below the cut")
        emit(f.copy("sign") + f.push("0", [P[0]]) + f.op(EQ, "end"), "was sign the end marker?")
        f.pop()
        prog.if_else("then c is the answer", lambda: emit([P[0]], "flag 0: stop"), lambda: more(f))


    emit(TRUE)
    prog.loop("each instruction", each_instruction, [P[1], EQ], nudge=False)  # the pair loop moves purple
    finish(prog)
    return prog


NAMES = {1: "solution", 2: "solution2"}
for part, build in ((1, build1), (2, build2)):
    build().write(HERE / f"{NAMES[part]}.stn", HERE / f"{NAMES[part]}_comments.stn")
