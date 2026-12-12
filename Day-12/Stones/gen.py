"""Writes the Day 12 solution in stones (https://github.com/zphixon/stones): solution.stn has the
commands only, and solution_comments.stn adds a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
from stones_lib import (ADD, APPEND, DIV, DROP_BOOL, DUP, EQ, FINISH, GT, IN, LT, MUL, NTH, P, PRINT,
                        PRINTC, START, SUB, TRUE, Frame, Program, const)

LEVELS = 10            # the mundane rooms, then one level per expansion, then the deployment
PAD = 21               # grids arrive padded with a ring of border cells, 21 x 21
MID = PAD // 2
BLOCK = 2 * PAD * PAD  # cells per room: the padded diagram, then the padded mundane grid
ROOM8 = 8 * BLOCK      # INFO entries per room
GRID8 = 8 * PAD * PAD  # INFO offset of a room's mundane grid
BORDER = 100           # border cell types are 100 + side; room types stay below 64
L, R, U, D = 0, 1, 2, 3
OPP = [R, L, D, U]
SIDE = "LRUD"
PAIRS = [(0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3)]

# INFO holds two entries per doorway node, cell * 4 + side, after 8 sentinel entries: the table row
# offset 16 * type + 4 * side, then 8 + 8 * cell. A walk frame is a distance and the INFO index
# of its node, 8 + 8 * cell + 2 * side.
SRC = [MID * PAD + 1, MID * PAD + PAD - 2, PAD + MID, (PAD - 2) * PAD + MID]  # middle cell inside each wall
DELTA = [-8 + 2 * R, 8 + 2 * L, -8 * PAD + 2 * D, 8 * PAD + 2 * U]          # frame index step through each wall
TARGET = [(BORDER + t) * 16 + OPP[t] * 4 for t in range(4)]                # row offset of each middle border cell
S2N = 9 ** 8           # node of the frame at the bottom of every walk
S2N_CMDS = [P[9], DUP, MUL, DUP, MUL, DUP, MUL]
BORDER_ROW = 1024      # row offsets of border cells lie above this


def nth(f, name):
    """The index on top becomes the array element; the array stays under the element."""
    f.names[-1] = name
    return [NTH]


def drop_top(f):
    """Drops the top number into the number below it."""
    below = f.names[-2]
    return f.push("_0", [P[0]]) + f.op(MUL, "_z") + f.op(ADD, below)


def add_k(f, k, name):
    if k == 0:
        f.names[-1] = name
        return []
    return f.push("_k", const(k)) + f.op(ADD, name)


def sub_k(f, k, name):
    """Subtracts k; stone Y steps west until the next div_one."""
    return f.push("_k", const(k)) + f.swap() + f.op(SUB, name)


def div_one(f):
    """x / 1 brings stone Y back east."""
    name = f.names[-1]
    return f.push("_1", [P[1]]) + f.swap() + f.op(DIV, name)


DUMMY_LT = [P[0], P[0], LT] + DROP_BOOL  # 0 < 0, dropped: stone O steps two columns west


def commands(text):
    """(color, direction, steps) for each command in a line of stones source."""
    words = [w for w in text.split() if w in ("red orange yellow green blue purple up down left right "
                                              "one two three").split()]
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


class Day12Program(Program):
    def check_lanes(self):
        """Inside any if or loop, red, green and blue move only vertically, stone Y stays in columns
        2 and 3, stone O stays in columns 4 to 6, and every branch and loop body leaves stones Y and O
        in the columns where the block started. Purple moves are tracked by the loop helpers."""
        col = {"yellow": 4, "orange": 6, "red": 2, "green": 8, "blue": 0}
        lanes = {"yellow": {2, 3}, "orange": {4, 5, 6}}
        frames, halted = [], False  # frame: [kind, columns at start, then-branch end or None]
        for text, _, halts in self.lines:
            for color, direction, steps in commands(text):
                here = (col["yellow"], col["orange"])
                if (color, direction) in (("purple", "up"), ("purple", "left")):
                    frames.append(["if" if direction == "up" else "loop", here, False])
                elif (color, direction) == ("purple", "down"):
                    frames[-1][2] = None if halted else here
                    col["yellow"], col["orange"] = frames[-1][1]
                    halted = False
                elif (color, direction) == ("purple", "right"):
                    kind, start, then_end = frames.pop()
                    if kind == "if" and then_end is not False:
                        ends = [e for e in (then_end, None if halted else here) if e is not None]
                        assert len(set(ends)) <= 1, f"branches leave stones Y and O at {ends}: {text}"
                        if ends:
                            col["yellow"], col["orange"] = ends[0]
                            halted = False
                        else:
                            halted = True
                    else:
                        assert halted or here == start, f"a body moves stones Y and O {start} -> {here}: {text}"
                elif direction in ("left", "right") and color != "purple":
                    col[color] += steps if direction == "right" else -steps
                    if frames and not halts:
                        assert color in lanes, f"{color} moves sideways inside a block: {text}"
                        assert col[color] in lanes[color], f"{color} reaches column {col[color]}: {text}"
            halted = halted or halts
        assert not frames


def build(levels=LEVELS):
    prog = Day12Program()
    emit = prog.emit

    emit("", "Day 12 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py input | stones solution.stn")
    emit("", "")
    emit([P[0], "green right", "green right", "green right"], "stone G to column 11; junk bool")
    emit(["red left one"], "stone R to column 1; junk 2")
    emit([P[0], SUB], "stone Y to column 3; junk number")

    f = Frame([])
    emit(f.push("ROOMS", [IN]) + f.push("pad", [IN]), "read the room count and the padded grid size")
    emit(f.dup() + f.push("21", const(PAD)) + f.op(EQ, "ok"), f"is the grid size {PAD}?")
    f.pop()
    prog.if_else("then the input fits", lambda: emit(drop_top(f), "drop the size"),
                 lambda: (emit([PRINT], "print the size"), prog.halt()))
    emit(f.push("T16", [IN]) + f.push("16", const(16)) + f.op(MUL, "T16"), "T16 = 16 * index of room T")

    # INFO: 8 sentinel entries, then 8 entries per cell.
    emit([START], "INFO starts")
    for t in range(4):
        emit(list(const(TARGET[t])) + [APPEND, P[0], APPEND], f"sentinel for side {SIDE[t]}")
    emit(f.copy("ROOMS") + f.push("882", const(BLOCK)) + f.op(MUL, "cnt"), "cells to read")
    emit(f.push("c8", const(8)), "c8 = 8 + 8 * cell")

    def read_cell():
        emit(f.push("x", [IN]) + f.push("16", const(16)) + f.op(MUL, "x16"), "read a cell type x; 16x")
        for e in range(4):
            if e < 3:
                emit(f.dup() + add_k(f, 4 * e, "row") + [APPEND], f"row offset for side {SIDE[e]}")
            else:
                emit(add_k(f, 4 * e, "row") + [APPEND], f"row offset for side {SIDE[e]}")
            f.pop()
            emit(f.copy("c8") + [APPEND], "strip index")
            f.pop()
        emit(add_k(f, 8, "c8"), "c8 += 8")
        emit(f.lift("cnt") + sub_k(f, 1, "cnt") + div_one(f), "cnt -= 1")
        emit(f.dup() + f.bury(2) + f.push("0", [P[0]]) + f.swap() + f.op(GT, "more"), "more cells?")
        f.pop()

    emit(TRUE)
    prog.loop("each cell", read_cell, [])
    prog.east_shift()
    emit(drop_top(f) + drop_top(f), "drop the counters")
    emit([FINISH], "INFO ends; stone O to column 5")
    f.push("INFO", [])
    emit([START] + [P[0], APPEND] * 16, "level 0 table: wall cells join no sides")
    for s in range(4):
        emit([x for t in range(4) for x in ([P[0]] if s == t else [P[1]]) + [APPEND]],
             "open cells join every pair of sides at no cost, plus 1")
    emit([FINISH], "TAB ends; stone O to column 4")
    f.push("TAB", [])
    assert f.names == ["ROOMS", "T16", "INFO", "TAB"], f.names

    def walk(rf, s, t):
        """One walk in the current room from the middle of side s; leaves res on top, the distance
        plus 1 to the middle of side t, or 0 if no passage joins them."""
        top = list(rf.names)
        assert top[-2:] == ["INFO", "TAB"], top
        emit(rf.push("s2d", [P[0]]) + rf.bury(2) + rf.push("s2n", S2N_CMDS) + rf.bury(2), "bottom frame")
        emit(rf.push("s1d", [P[0]]) + rf.bury(2) + rf.push("s1n", const(2 * t)) + rf.bury(2),
             f"sentinel frame: no passage reaches side {SIDE[t]}")
        emit(rf.push("sd", [P[0]]) + rf.bury(2) + rf.copy("RB") + add_k(rf, 8 * SRC[s] + 2 * s, "sn") + rf.bury(2),
             f"first frame: the middle of side {SIDE[s]}, distance 0")
        ys = [t] + [y for y in range(4) if y != t]  # read order; the walk pushes side t last

        def frame():
            f = Frame(["fd", "fn", "INFO", "TAB"])
            emit(f.bury(2) + f.swap(), "fd TAB INFO fn")
            emit(f.dup() + f.bury(2) + f.push("1", [P[1]]) + f.op(ADD, "i") + nth(f, "strip"), "strip = INFO[fn + 1]")
            emit(f.bury(2) + f.swap() + nth(f, "rb"), "rb = INFO[fn], the row offset")
            emit(f.dup() + f.push("K", const(BORDER_ROW)) + f.op(LT, "isB"), "is the cell a border cell?")
            f.pop()
            fork = list(f.names)

            def border():
                f.names = list(fork)
                emit(f.push("T", const(TARGET[t])) + f.op(EQ, "stop"), f"is the cell the middle of side {SIDE[t]}?")
                f.pop()
                inner = list(f.names)

                def stop():
                    f.names = list(inner)
                    emit(f.bury(2) + [P[0], MUL], "flag 0 from the strip index")
                    f.names[-1] = "flag"
                    emit(f.lift("fd") + f.swap(), "fd is the result")

                def go_on():
                    f.names = list(inner)
                    emit(f.bury(2) + [P[0], MUL], "flag from the strip index")
                    f.names[-1] = "flag"
                    emit(f.lift("fd") + drop_top(f) + [P[1], ADD], "drop fd; flag 1")

                prog.if_else("then the walk is over", stop, go_on)

            def normal():
                f.names = list(fork)
                emit(f.swap() + f.bury(4) + f.swap() + f.bury(2), "INFO fd strip TAB rb")
                for y in reversed(ys[1:]):
                    emit(f.dup() + add_k(f, y, f"i{y}") + f.bury(2), f"index for side {SIDE[y]}")
                emit(add_k(f, ys[0], f"i{ys[0]}"), f"index for side {SIDE[ys[0]]}")
                w = [f"w{y}" for y in ys]
                emit(nth(f, w[0]) + f.bury(4) + f.swap() + nth(f, w[1]), "a pair of table reads")
                emit(DUMMY_LT, "stone O back")
                emit(f.bury(3) + f.swap() + nth(f, w[2]) + f.bury(2) + f.swap() + nth(f, w[3]), "a pair of table reads")
                emit(DUMMY_LT, "stone O back")
                emit(f.swap() + f.bury(6), "INFO TAB fd strip and the four steps")
                for k in (3, 2, 1, 0):
                    y = ys[k]
                    emit(f.dup() + f.push("0", [P[0]]) + f.swap() + f.op(GT, "go"), f"does side {SIDE[y]} lead on?")
                    f.pop()
                    fork2 = list(f.names)
                    below = fork2[-2]

                    def child():
                        f.names = list(fork2)
                        emit(f.copy("fd") + f.op(ADD, "cd"), "child distance")
                        if DELTA[y] > 0:
                            emit(f.copy("strip") + add_k(f, DELTA[y], "cn"), f"child frame through side {SIDE[y]}")
                        else:
                            emit(f.copy("strip") + sub_k(f, -DELTA[y], "cn") + div_one(f),
                                 f"child frame through side {SIDE[y]}")
                        emit(f.sink() + f.sink(), "the child goes under INFO")
                        assert f.names[:2] == ["cd", "cn"], f.names
                        f.names = f.names[2:]

                    def no_child():
                        f.names = list(fork2)
                        emit(f.op(ADD, below), "the step is 0")

                    prog.if_else("then push a child", child, no_child)
                    assert f.names == fork2[:-1], (f.names, fork2)
                emit(drop_top(f) + [P[0], MUL, P[1], ADD], "flag 1")
                f.names[-1] = "flag"

            prog.if_else("then the cell is a border cell", border, normal)
            assert f.names == ["INFO", "TAB", "flag"], f.names

        emit(TRUE)
        prog.loop("each frame", frame, [P[1], EQ])
        prog.east_shift()

        def drain():
            f = Frame(["fd", "fn", "INFO", "TAB", "res"])
            emit(f.lift("fd") + drop_top(f), "drop a frame distance")
            emit(f.lift("fn") + f.push("S2N", S2N_CMDS) + f.op(GT, "more"), "until the bottom frame")
            f.pop()

        emit(TRUE)
        prog.loop("drain the remaining frames", drain, [])
        prog.east_shift()
        rf.names = top + ["res"]

    def room(level):
        rf = Frame(["k", "RB", "R16", "INFO", "TAB"])
        if level == 0:
            for s, t in PAIRS:
                walk(rf, s, t)
                rf.names[-1] = f"r{s}{t}"
                emit(rf.bury(2), f"r{s}{t} under INFO")
        else:
            for a, b in ((0, 1), (2, 3), (4, 5)):
                (sa, ta), (sb, tb) = PAIRS[a], PAIRS[b]
                emit(rf.copy("R16") + add_k(rf, 4 * sa + ta, "ia") + nth(rf, "pa") + rf.bury(2),
                     f"link from {SIDE[sa]} to {SIDE[ta]} last level")
                emit(rf.copy("R16") + add_k(rf, 4 * sb + tb, "ib") + nth(rf, "pb")
                     + rf.push("0", [P[0]]) + rf.op(LT, "bb") + rf.bury(2), f"link from {SIDE[sb]} to {SIDE[tb]}?")
                emit(rf.lift("pa") + rf.push("0", [P[0]]) + rf.swap() + rf.op(GT, "ba"), f"link from {SIDE[sa]} to {SIDE[ta]}?")
                for (s, t), flag in (((sa, ta), "ba"), ((sb, tb), "bb")):
                    if flag == "bb":
                        emit(rf.lift("bb"))
                    rf.pop()
                    names = list(rf.names)

                    def linked(s=s, t=t):
                        rf.names = list(names)
                        walk(rf, s, t)

                    def unlinked():
                        rf.names = list(names)
                        emit(rf.push("res", [P[0]]), "no link")

                    prog.if_else(f"then walk from {SIDE[s]} to {SIDE[t]}", linked, unlinked)
                    rf.names[-1] = f"r{s}{t}"
                    emit(rf.bury(3 if flag == "ba" else 2), f"r{s}{t} under INFO")
        assert rf.names == ["k", "RB", "R16"] + [f"r{s}{t}" for s, t in PAIRS] + ["INFO", "TAB"], rf.names
        for s in range(4):
            for t in range(4):
                if s == t:
                    emit([P[0], APPEND], "a side never joins itself")
                else:
                    a, b = min(s, t), max(s, t)
                    emit(rf.copy(f"r{a}{b}") + [APPEND], f"append the {SIDE[s]} to {SIDE[t]} distance plus 1")
                    rf.pop()
        emit(rf.lift("r23") + rf.lift("r13") + drop_top(rf), "drop the results")
        for name in ("r12", "r03", "r02", "r01"):
            emit(rf.lift(name) + drop_top(rf))
        emit(rf.lift("R16") + rf.swap() + drop_top(rf), "")
        emit(rf.lift("k") + sub_k(rf, 1, "k") + div_one(rf), "k -= 1")
        emit(rf.lift("RB") + add_k(rf, ROOM8, "RB"), "RB moves to the next room")
        emit(rf.lift("R16") + add_k(rf, 16, "R16"), "R16 moves to the next room")
        emit(rf.lift("INFO") + rf.lift("TAB"), "INFO and TAB back on top")
        emit(rf.copy("k") + rf.push("0", [P[0]]) + rf.swap() + rf.op(GT, "more"), "more rooms?")
        rf.pop()
        assert rf.names == ["k", "RB", "R16", "INFO", "TAB"], rf.names

    for level in range(levels):
        emit("", "")
        emit([START], f"level {level}: the next table starts")
        emit(f.copy("ROOMS"), "k = ROOMS")
        f.names[-1] = "k"
        emit(f.bury(2))
        emit(f.push("RB", const(8 + (GRID8 if level == 0 else 0))) + f.bury(2), "RB, INFO index of the room")
        emit(f.push("R16", [P[0]]) + f.bury(2), "R16 = 16 * room")
        emit(TRUE)
        prog.loop(f"level {level}: each room", lambda level=level: room(level), [])
        prog.east_shift()
        f.names =["ROOMS", "T16", "k", "RB", "R16", "INFO", "TAB"]
        emit(f.lift("R16") + f.lift("RB") + drop_top(f) + f.lift("k") + drop_top(f), "drop the room counters")
        emit(f.lift("T16") + f.swap() + drop_top(f) + f.bury(2), "")
        emit(f.push("i", [P[0]]) + nth(f, "el") + f.lift("T16") + f.swap() + drop_top(f) + f.bury(2),
             "a read moves stone O east")
        f.names[-1:] = ["TAB", "NEW"]
        emit([FINISH] + f.swap() + f.bury(4), "the table ends; the old table goes under ROOMS")
        f.names = ["ROOMS", "T16", "INFO", "TAB"]

    emit("", "")
    emit(f.lift("T16") + add_k(f, 4 * L + R, "i") + nth(f, "ans"), "the T table, side L to side R")
    emit(sub_k(f, 1, "ans"), "minus 1")
    emit([PRINT, P[0], "green left"], "print; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


if __name__ == "__main__":
    build().write(HERE / "solution.stn", HERE / "solution_comments.stn")
