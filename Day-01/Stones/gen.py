"""Writes the Day 1 solutions in stones (https://github.com/zphixon/stones): solution.stn (part 1)
and solution2.stn (part 2) have the commands only; solution_comments.stn and
solution2_comments.stn add a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
from stones_lib import (ADD, DIV, DROP, DUP, GT, IN, MUL, NOOP, OVER, P, PRINT, PRINTC, ROLL2,
                        ROLL4, SUB, SWAP, TRUE, Program, const, roll)

# IDs 0..999 live in a ring of 200 words, 5 counters of 12 bits per word: ID x is slot x % 5 of
# word x / 5. A spin's roll copies the whole ring, so fewer, fuller words make spins cheap.
WORDS, SLOTS, IDS = 200, 5, 1000
C_WORDS, C_IDS = list(const(WORDS)), list(const(IDS))
C_SLOT = list(const(4096))   # one slot's place value
C_K = list(const(1024))      # count * 1024 + ID packs a counter for sorting
DIVMOD_SLOT = [DUP] + C_SLOT + SWAP + [DIV, DUP] + C_SLOT + [MUL] + ROLL2 + ROLL2 + [SUB]
MOD_K = [DUP] + C_K + SWAP + [DIV] + C_K + [MUL] + SWAP + [SUB]


def below(c):
    return [DUP] + c + [GT]  # [n] -> [n, c > n]


def build(part):
    prog = Program()
    emit = prog.emit


    def cswap():
        emit(OVER + OVER + [GT], "is the top bigger?")
        prog.if_else("then", lambda: emit(SWAP, "smaller on top"))


    def insert():
        """Insert y into sorted A B C: [A B C y] -> [A B C]."""
        cswap()
        emit(DROP, "drop the smaller")
        cswap()
        emit(ROLL2, "C A B")
        cswap()
        emit(ROLL2 + ROLL2, "A B C, sorted")


    emit("", f"Day 1 part {part} in stones. Input lines, then -1 as an end marker:")
    emit("", f"{{ cat ../input; echo -1; }} | stones {NAMES[part]}.stn")
    emit("", "")
    emit([P[0], "green right", "green right", "green right"], "stone G to column 11; junk bool")
    emit([P[1], P[0], "orange left two", P[1], "orange left two"], "stone O 4 columns west")
    emit([NOOP, "orange left one"], "stone O to column 1; junk array")

    emit([P[0], P[1]], "first word, k = 1")
    emit(TRUE)
    prog.loop("build 200 zero words", lambda: (
        emit(SWAP + [DUP] + ROLL2 + SWAP, "new word under k"),
        emit([P[1], ADD], "k += 1"),
    ), below(C_WORDS))
    emit(DROP, "drop k")
    prog.east_shift()
    emit([P[0]], "p = 0, label of the word on top")


    def spin():
        emit(ROLL2 + ROLL2, "word to top")
        emit(list(const(WORDS + 1)) + ["green up"], "bury it under the ring")
        emit([P[1], ADD], "t += 1")


    def count_x():
        emit([DUP, DUP, P[5]] + SWAP + [DIV, P[5], MUL] + SWAP + [SUB], "j = x % 5")
        emit([P[1]] + SWAP, "pow = 1")
        for k in range(1, SLOTS):
            emit([DUP] + list(const(k - 1)) + SWAP + [GT], f"j above {k - 1}?")
            prog.if_else("then", lambda: emit(SWAP + C_SLOT + [MUL] + SWAP, "pow *= 4096"))
        emit(DROP, "drop j")
        emit(ROLL2 + ROLL2 + [ADD] + SWAP, "word += pow")


    def each_input():
        emit([IN, DUP, P[0], GT], "read x; is x negative?")
        prog.if_else("end marker",
                     lambda: emit([P[0], MUL] + C_IDS + [ADD], "x = 1000: spin to word 0, count nothing"),
                     lambda: (emit(below(C_IDS), "is x below 1000?"),
                              prog.if_else("fine", otherwise=lambda: (emit([PRINT], "print x"),
                                                                      prog.halt()))))
        emit([DUP, P[5]] + SWAP + [DIV], "w = x / 5")
        emit(ROLL2 + ROLL2 + [SUB], "t = p - w, keep x")
        emit([DUP, P[0]] + SWAP + [GT], "t above 0?")
        prog.if_else("then", lambda: (emit(C_WORDS + SWAP + [SUB], "t -= 200"),
                                      emit([P[1]] + SWAP + [DIV], "t / 1")))
        emit([DUP, P[0], GT], "spin the ring while t < 0")
        prog.loop("spin", spin, [DUP, P[0], GT])
        emit([NOOP], "skipped when no spin was needed")
        emit(DROP, "drop t; the word for x is on top")
        emit(below(C_IDS), "real x?")
        prog.if_else("then", count_x)
        emit([P[5]] + SWAP + [DIV, P[0]] + SWAP + [SUB], "p = x / 5; minus 0 moves stone Y back")


    emit(TRUE)
    prog.loop("each input line x", each_input, below(C_WORDS), nudge=False)  # the spin moves purple


    def each_word():
        emit(ROLL4 * 4, "A B C id word")
        for j in range(SLOTS):
            emit(DIVMOD_SLOT, f"rest, count of slot {j}")
            if part == 2:
                emit([DUP, P[0]] + SWAP + [GT], "count above 0?")
                prog.if_else("then", lambda: (emit(C_SLOT + [SUB], "c = 4096 - c ranks rare IDs first"),
                                              emit([P[1]] + SWAP + [DIV], "c / 1")))
            emit(C_K + [MUL] + ROLL2 + SWAP + [DUP, P[1], ADD], "A B C c rest id id+1")
            emit(roll(6) + SWAP + roll(5) + [ADD], "id+1 rest A B C y, y = c * 1024 + id")
            insert()
            emit(ROLL4 * 3, "A B C id+1 rest")
        emit(DROP, "drop the empty rest")


    emit([P[0], MUL, P[0], P[0], P[0]], "id = 0; best 3 so far A = B = C = 0")
    emit(TRUE)
    prog.loop("each word, IDs id..id+4", each_word, below(C_IDS))

    emit(DROP, "drop id")
    emit(MOD_K + SWAP + MOD_K + [MUL] + SWAP + MOD_K + [MUL], "product of the 3 IDs")
    emit([PRINT, P[0], "green left"], "print; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


NAMES = {1: "solution", 2: "solution2"}
for part in (1, 2):
    build(part).write(HERE / f"{NAMES[part]}.stn", HERE / f"{NAMES[part]}_comments.stn")
