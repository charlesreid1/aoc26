"""Writes the Day 2 solution in stones (https://github.com/zphixon/stones): solution.stn has the
commands only; solution_comments.stn adds a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
from stones_lib import (ADD, DIV, DROP, DUP, GT, IN, MUL, NOOP, P, PRINT, PRINTC, ROLL2, SUB, SWAP,
                        Program, const)

C6 = list(const(6))  # the colors repeat every 6 waypoints
AT_LEAST_0 = [DUP, P[0]] + SWAP + [P[1], ADD, GT]  # [c] -> [c, c + 1 > 0]; the end marker -1 fails


def build():
    prog = Program()
    emit = prog.emit
    emit("", "Day 2 in stones. The numbers come from shape.awk:")
    emit("", "awk -f shape.awk ../input | stones solution.stn")
    emit("", "")
    emit([P[0], "green right", "green right", "green right"], "stone G to column 11; junk bool")
    emit([P[1], P[0], "orange left two", P[1], "orange left two"], "stone O 4 columns west")
    emit([NOOP, "orange left one"], "stone O to column 1; junk array")
    emit([P[0]], "p = 0, the robot's waypoint and the distance so far")
    emit([IN] + AT_LEAST_0, "read c; is c at least 0?")


    def each_color():
        emit([DUP] + ROLL2 + SWAP + C6 + [ADD, SUB], "c, x = p + 6 - c")
        emit(C6 + SWAP + [DIV] + C6 + [MUL, ADD], "p = c + 6 * (x / 6), the next waypoint of color c")
        emit([IN], "read c")


    prog.loop("each color c", each_color, AT_LEAST_0)
    emit([NOOP], "skipped when the first number is the end marker")
    emit(DROP, "drop the end marker")
    emit([PRINT, P[0], "green left"], "print; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


build().write(HERE / "solution.stn", HERE / "solution_comments.stn")
