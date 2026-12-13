"""Writes the Day 2 solutions in stones (https://github.com/zphixon/stones): solution.stn (part 1)
and solution2.stn (part 2) have the commands only; solution_comments.stn and
solution2_comments.stn add a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
from stones_lib import (ADD, DIV, DROP, DUP, GT, IN, MUL, NOOP, OVER, P, PRINT, PRINTC, ROLL2, SUB,
                        SWAP, Program, const)

C6 = list(const(6))  # the colors repeat every 6 waypoints
AT_LEAST_0 = [DUP, P[0]] + SWAP + [P[1], ADD, GT]  # [c] -> [c, c + 1 > 0]; the end marker -1 fails
ABOVE_0 = [DUP, P[0]] + SWAP + [GT]  # [c] -> [c, c > 0]


def build(part):
    prog = Program()
    emit = prog.emit
    emit("", f"Day 2 part {part} in stones. The numbers come from shape.awk:")
    emit("", f"awk -f shape.awk ../input | stones {NAMES[part]}.stn")
    emit("", "")
    emit([P[0], "green right", "green right", "green right"], "stone G to column 11; junk bool")
    emit([P[1], P[0], "orange left two", P[1], "orange left two"], "stone O 4 columns west")
    emit([NOOP, "orange left one"], "stone O to column 1; junk array")
    if part == 1:
        emit([P[0]], "p = 0, the robot's waypoint and the distance so far")
    else:
        emit([P[0]] + C6, "n = 0 colors so far; k = 6, the lowest color number above 0 so far")
    emit([IN] + AT_LEAST_0, "read c; is c at least 0?")


    def each_color():
        emit([DUP] + ROLL2 + SWAP + C6 + [ADD, SUB], "c, x = p + 6 - c")
        emit(C6 + SWAP + [DIV] + C6 + [MUL, ADD], "p = c + 6 * (x / 6), the next waypoint of color c")
        emit([IN], "read c")


    def lower_k():
        emit(OVER + OVER + [GT], "is c above k?")
        prog.if_else("then", lambda: emit(DROP, "drop c"), lambda: emit(SWAP + DROP, "k = c"))


    def each_color2():
        emit(ABOVE_0, "is c above 0?")
        prog.if_else("then", lower_k, lambda: emit(DROP, "drop c"))
        emit(SWAP + [P[1], ADD] + SWAP, "n += 1")
        emit([IN], "read c")


    prog.loop("each color c", each_color if part == 1 else each_color2, AT_LEAST_0)
    emit([NOOP], "skipped when the first number is the end marker")
    emit(DROP, "drop the end marker")
    if part == 2:
        emit(SWAP + C6 + [MUL, ADD], "6 * n + k")
        emit(C6 + SWAP + [SUB], "minus 6, the distance")
    emit([PRINT, P[0], "green left"], "print; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


NAMES = {1: "solution", 2: "solution2"}
for part in (1, 2):
    build(part).write(HERE / f"{NAMES[part]}.stn", HERE / f"{NAMES[part]}_comments.stn")
