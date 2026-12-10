"""Writes the Day 1 solution in stones (https://github.com/zphixon/stones):
solution.stn has the commands only, solution_comments.stn adds a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from stones_lib import (ADD, DIV, DROP, DUP, GT, IN, MUL, NOOP, OVER, P, PRINT, PRINTC, ROLL,
                        ROLL2, ROLL3, ROLL4, SUB, SWAP, TRUE, Program)

M = [P[8], P[5], MUL, P[5], MUL, P[5], MUL]  # 1000 counters, for IDs 0..999
BELOW_M = [DUP] + M + [GT]                   # [n] -> [n, 1000 > n]
MOD_M = [DUP] + M + SWAP + [DIV] + M + [MUL] + SWAP + [SUB]

prog = Program()
emit = prog.emit


def cswap():
    emit(OVER + OVER + [GT], "is the top bigger?")
    prog.if_else("then", lambda: emit(SWAP, "smaller on top"))


emit("", "Day 1 in stones. Input lines, then -1 as an end marker:")
emit("", "{ cat ../input; echo -1; } | stones solution.stn")
emit("", "")
emit([P[0], "green right", "green right", "green right"], "stone G to column 11; junk bool")
emit([P[1], P[0], "orange left two", P[1], "orange left two"], "stone O 4 columns west")
emit([NOOP, "orange left one"], "stone O to column 1; junk array")

emit([P[0], P[1]], "first counter, k = 1")
emit(TRUE)
prog.loop("build 1000 zero counters", lambda: (
    emit(SWAP + [DUP] + ROLL2 + SWAP, "new counter under k"),
    emit([P[1], ADD], "k += 1"),
), BELOW_M)
emit(DROP, "drop k")
emit([P[0]], "p = 0, label of the counter on top")


def spin():
    emit(ROLL2 + ROLL2, "counter to top")
    emit(M + [P[1], ADD, ROLL], "bury it under the ring")
    emit([P[1], ADD], "t += 1")


def each_input():
    emit([IN, DUP, P[0], GT], "read x; is x negative?")
    prog.if_else("end marker",
                 lambda: emit([P[0], MUL] + M + [ADD], "x = 1000: spin to label 0, count nothing"),
                 lambda: (emit(BELOW_M, "is x below 1000?"),
                          prog.if_else("fine", otherwise=lambda: (emit([PRINT], "print x"),
                                                                  prog.halt()))))
    emit([DUP] + ROLL2 + SWAP + [SUB], "t = p - x, keep x")
    emit([DUP, P[1], GT], "t below 1?")
    prog.if_else("then", lambda: emit(M + [ADD], "t += 1000"))
    emit([P[1]] + SWAP + [DIV], "t / 1 moves stone Y back east")
    emit(BELOW_M, "spin the ring while t < 1000")
    prog.loop("spin", spin, BELOW_M)
    emit([NOOP], "skipped when no spin was needed")
    emit(DROP, "drop t; x is now the label on top")
    emit(BELOW_M, "real x?")
    prog.if_else("then", lambda: emit(SWAP + [P[1], ADD] + SWAP, "count += 1"))


emit(TRUE)
prog.loop("each input line x", each_input, BELOW_M, nudge=False)  # the spin loop moves purple west


def each_counter():
    emit(ROLL4 * 4, "A B C v count")
    emit(M + [MUL] + OVER + [ADD], "y = count * 1000 + v")
    emit(SWAP + ROLL4, "v A B C y")
    cswap()
    emit(DROP, "drop the smaller")
    cswap()
    emit(ROLL2, "v C A B")
    cswap()
    emit(ROLL2 + ROLL2, "v A B C, sorted")
    emit(ROLL3 * 3, "A B C v")
    emit([P[1], ADD], "v += 1")


emit([P[0], MUL, P[0], P[0], P[0]], "v = 0; best 3 so far A = B = C = 0")
emit(TRUE)
prog.loop("each counter, labels v = 0..999", each_counter, BELOW_M)

emit(DROP, "drop v")
emit(MOD_M + SWAP + MOD_M + [MUL] + SWAP + MOD_M + [MUL], "product of the 3 labels")
emit([PRINT, P[0], "green left"], "print; stone G steps aside")
emit([P[9], P[1], ADD, PRINTC], "newline")

prog.write(HERE / "solution.stn", HERE / "solution_comments.stn")
