"""Writes the Day 1 solution in stones (https://github.com/zphixon/stones):
solution.stn has the commands only, solution_comments.stn adds a comment per line.

Run: python3 gen.py
"""

KEYWORDS = set("red orange yellow green blue purple up down left right one two three".split())

# Single commands. Math and comparisons use the top of the stack as the left operand.
P = {0: "red up one", 1: "red down one", 4: "red up two",
     5: "red down two", 8: "red up three", 9: "red down three"}
ADD, MUL, SUB, DIV = "yellow down", "yellow up", "yellow left", "yellow right"
EQ, GT = "orange up two", "orange down two"  # GT: [a b] -> b > a
ROLL, DUP = "green up", "green down"         # ROLL d: bury the top at depth d
IN, PRINT, PRINTC = "blue down", "blue up", "blue left"
NOOP = "orange up one"                       # starts an empty array; leaves the stack alone

# Macros. Inside loops every stone moves only within its own column(s), so stones never collide.
M = [P[8], P[5], MUL, P[5], MUL, P[5], MUL]  # 1000 counters, for IDs 0..999
SWAP = [P[1], ROLL]
ROLL2 = [P[1], DUP, ADD, ROLL]
ROLL3 = [P[1], DUP, DUP, ADD, ADD, ROLL]
ROLL4 = [P[4], ROLL]
OVER = SWAP + [DUP] + ROLL2
DROP = [P[0], MUL, ADD]                      # numbers only
TRUE, FALSE = [P[0], DUP, EQ], [P[0], P[1], EQ]
BELOW_M = [DUP] + M + [GT]                   # [n] -> [n, 1000 > n]
MOD_M = [DUP] + M + SWAP + [DIV] + M + [MUL] + SWAP + [SUB]

out = []
depth = 0


def emit(cmds, note=""):
    assert not set(note.split()) & KEYWORDS, note
    text = cmds if isinstance(cmds, str) else " ".join(cmds)
    out.append(("    " * depth + text, note))


def if_else(note, then=lambda: None, otherwise=lambda: None):
    global depth
    emit("purple up", note)
    depth += 1
    then()
    depth -= 1
    emit("purple down", "else")
    depth += 1
    otherwise()
    depth -= 1
    emit("purple right", "end if")


def loop_start(note):
    global depth
    emit("purple left", note)
    depth += 1


def loop_end(cond, nudge=True):
    # A false if-without-else skips the next op, so ending the body with one
    # jumps past the loop end. The nudge cancels the purple stone's step east.
    global depth
    emit(cond, "continue?")
    emit("purple up")
    if nudge:
        emit(FALSE + ["purple left", "purple right", NOOP], "nudge stone P west; NOOP never runs")
    emit("purple right")
    depth -= 1
    emit("purple right", "end loop")


def cswap():
    emit(OVER + OVER + [GT], "is the top bigger?")
    if_else("then", lambda: emit(SWAP, "smaller on top"))


emit("", "Day 1 in stones. Input lines, then -1 as an end marker:")
emit("", "{ cat ../input; echo -1; } | stones solution.stn")
emit("", "")
emit([P[0], "green right", "green right", "green right"], "stone G to column 11; junk bool")
emit([P[1], P[0], "orange left two", P[1], "orange left two"], "stone O 4 columns west")
emit([NOOP, "orange left one"], "stone O to column 1; junk array")

emit([P[0], P[1]], "first counter, k = 1")
emit(TRUE)
loop_start("build 1000 zero counters")
emit(SWAP + [DUP] + ROLL2 + SWAP, "new counter under k")
emit([P[1], ADD], "k += 1")
loop_end(BELOW_M)
emit(DROP, "drop k")
emit([P[0]], "p = 0, label of the counter on top")

emit(TRUE)
loop_start("each input line x")
emit([IN, DUP, P[0], GT], "read x; is x negative?")
if_else("end marker",
        lambda: emit([P[0], MUL] + M + [ADD], "x = 1000: spin to label 0, count nothing"),
        lambda: (emit(BELOW_M, "is x below 1000?"),
                 if_else("fine", otherwise=lambda: emit([PRINT, P[0], P[1], DIV], "print x, halt on divide by zero"))))
emit([DUP] + ROLL2 + SWAP + [SUB], "t = p - x, keep x")
emit([DUP, P[1], GT], "t below 1?")
if_else("then", lambda: emit(M + [ADD], "t += 1000"))
emit([P[1]] + SWAP + [DIV], "t / 1 moves stone Y back east")
emit(BELOW_M, "spin the ring while t < 1000")
loop_start("spin")
emit(ROLL2 + ROLL2, "counter to top")
emit(M + [P[1], ADD, ROLL], "bury it under the ring")
emit([P[1], ADD], "t += 1")
loop_end(BELOW_M)
emit([NOOP], "skipped when no spin was needed")
emit(DROP, "drop t; x is now the label on top")
emit(BELOW_M, "real x?")
if_else("then", lambda: emit(SWAP + [P[1], ADD] + SWAP, "count += 1"))
loop_end(BELOW_M, nudge=False)  # the spin loop already moved purple west

emit([P[0], MUL, P[0], P[0], P[0]], "v = 0; best 3 so far A = B = C = 0")
emit(TRUE)
loop_start("each counter, labels v = 0..999")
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
loop_end(BELOW_M)

emit(DROP, "drop v")
emit(MOD_M + SWAP + MOD_M + [MUL] + SWAP + MOD_M + [MUL], "product of the 3 labels")
emit([PRINT, P[0], "green left"], "print; stone G steps aside")
emit([P[9], P[1], ADD, PRINTC], "newline")

with open("solution.stn", "w") as f:
    f.write("".join(text + "\n" for text, _ in out if text))
with open("solution_comments.stn", "w") as f:
    f.write("".join((text.ljust(70) + "  " + note).rstrip() + "\n" for text, note in out))
