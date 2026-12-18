"""Writes the Day 6 solutions in stones (https://github.com/zphixon/stones): solution.stn (part 1)
and solution2.stn (part 2) have the commands only; solution_comments.stn and
solution2_comments.stn add a comment per line.

Run: python3 gen.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "stones"))
sys.path.insert(0, str(HERE.parent / "Python"))
from solution_bare import K
from solution2_bare import PLACED, TARGET
from stones_lib import (ADD, APPEND, DIV, DROP_BOOL, DUP, EQ, FINISH, GT, IN, KEYWORDS, LT, MUL, NTH, P,
                        PRINT, PRINTC, START, SUB, TRUE, Frame, Program, const)

NOT = "green right"
SWAP_BLUE = "blue right"  # a swap that moves stone B one column east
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


class Day6Program(Program):
    def check_lanes(self):
        """Stone Y stays in columns 2 and 3 and stone O in columns 4 to 6 everywhere; inside any if or
        loop, red, green and blue move only vertically, and every branch and loop body leaves stones Y
        and O in the columns where the block started. Purple moves are tracked by the loop helpers."""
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
                    if color in lanes:
                        assert col[color] in lanes[color], f"{color} reaches column {col[color]}: {text}"
                    else:
                        assert not frames, f"{color} moves sideways inside a block: {text}"
        assert not frames


def nth(f, name, array):
    """The index on top becomes the element of the array; the array stays under the element."""
    assert f.names[-2] == array, f.names
    f.names[-1] = name
    return [NTH]


def drop_any(f):
    """Drops the top value, a number or an array: 9 == leaves a bool for the bool drop."""
    return f.push("_9", [P[9]]) + f.op(EQ, "_b") + DROP_BOOL + f.pop()


def zero(f, name):
    """The top number becomes 0."""
    return f.push("_0", [P[0]]) + f.op(MUL, name)


def plus(f, k, name):
    return f.push("_k", list(const(k))) + f.op(ADD, name)


def push_k(f):
    return f.push("_K", list(const(K)))


def div_one(f):
    """/ 1 on the top number, the partner of the - before it."""
    return f.push("_1", [P[1]]) + f.swap() + f.op(DIV, f.names[-1])


def below_zero(f, name):
    """[x] -> [x, x < 0] by the vertical test 0 > x."""
    return f.dup() + f.push("_0", [P[0]]) + f.op(GT, name)


def arrange(f, order):
    """Lifts the named values to the top, in order."""
    return [c for name in order for c in f.lift(name)]


def read(f, arr, index, name, scale=1, offset=0):
    """name = arr[index * scale + offset], on top, with arr right under it; stone O one column east."""
    out = [] if f.names[-1] == arr else f.lift(arr)
    out += f.copy(index)
    if scale != 1:
        out += f.push("_m", list(const(scale))) + f.op(MUL, "_i")
    if offset:
        out += plus(f, offset, "_i")
    return out + nth(f, name, arr)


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

    def update(name, fn):
        """Lifts the named value, runs fn on top of the value, and puts the value back."""
        d = f.depth(name)
        prog.emit(f.lift(name), f"{name} goes on top")
        fn()
        prog.emit(f.bury(d), f"{name} goes back")
    return branch, loop, update


def setup(emit, f):
    emit([P[0], NOT, NOT, NOT], "stone G to column 11; junk bool")
    emit(["red left one"], "stone R to column 1; junk 2")
    emit([P[0], SUB], "stone Y to column 3; junk number")
    emit([START, FINISH], "an empty array takes stone O to column 5; junk array")


def read_wires(prog, f, loop):
    """Reads the wires into keys, finished, with a * 4096 + b and b * 4096 + a for each wire a-b and
    4096 * 4096 last; leaves [keys e2 nk], e2 = 2e for e wires and nk = 2e + 1 keys."""
    emit = prog.emit
    emit(f.push("e", [IN]), "read e, the wire count")
    emit(f.dup() + f.push("_0", [P[0]]) + f.op(SUB, "k") + div_one(f), "k = -e counts the wires, to 0")
    emit([START], "keys starts")

    def read_wire():
        emit(f.push("a", [IN]) + f.push("b", [IN]), "read the lights a and b of a wire")
        emit(f.copy("a") + push_k(f) + f.op(MUL, "x") + f.copy("b") + f.op(ADD, "x") + [APPEND] + f.pop(),
             "append a * 4096 + b")
        emit(push_k(f) + f.op(MUL, "x") + f.lift("a") + f.op(ADD, "x") + [APPEND] + f.pop(), "append b * 4096 + a")
        emit(plus(f, 1, "k") + below_zero(f, "more"), "k += 1; more wires? (0 > k)")
    loop("each wire", read_wire)
    emit(f.op(ADD, "e"), "drop k, which is 0")
    emit(list(const(K)) + [DUP, MUL, APPEND], "append 4096 * 4096, which sorts last and stops the walk over keys")
    emit([FINISH] + f.push("keys", []), "keys ends; stone O to column 4")
    emit(f.lift("e") + f.dup() + f.op(ADD, "e2") + f.copy("e2") + plus(f, 1, "nk"),
         "e2 = 2e, the index of the stop key; nk = e2 + 1 keys")


def merge_sort(prog, f, branch, loop, update):
    """[.. nk .. keys] -> the same names, with keys sorted. Follows merge_sort() in
    Day-05/Stones/gen.py: a pair of runs is keys[i:mid] and keys[mid:hi], with na = i - mid and
    nb = j - hi counting each run to 0."""
    emit = prog.emit

    def cap(name):
        emit(f.copy("nk") + f.copy(name) + f.op(GT, "over"), f"{name} past the end of keys? ({name} > nk)")
        f.pop()
        branch(f"then {name} = nk", lambda: emit(zero(f, name) + f.copy("nk") + f.op(ADD, name), f"{name} = nk"), None)

    def next_pair():
        # Runs na and nb are both 0 here, and the next pair starts at j.
        update("i", lambda: emit(zero(f, "i") + f.copy("j") + f.op(ADD, "i"), "i = j"))
        emit(f.copy("i") + f.copy("w") + f.op(ADD, "mid"), "mid = i + w")
        cap("mid")
        emit(f.copy("mid") + f.copy("w") + f.op(ADD, "hi"), "hi = mid + w")
        cap("hi")
        update("na", lambda: emit(f.copy("mid") + f.copy("i") + f.op(SUB, "_d") + div_one(f) + f.op(ADD, "na"),
                                  "na = i - mid"))
        update("j", lambda: emit(zero(f, "j") + f.copy("mid") + f.op(ADD, "j"), "j = mid"))
        update("nb", lambda: emit(f.copy("hi") + f.copy("j") + f.op(SUB, "_d") + div_one(f) + f.op(ADD, "nb"),
                                  "nb = j - hi"))
        emit(drop_any(f) + drop_any(f), "drop hi and mid")

    def first_has():
        emit(f.swap() + plus(f, 1, "take") + f.swap(), "take = 1")
        emit(f.copy("nb") + f.push("_0", [P[0]]) + f.op(GT, "in_b"), "values to take from the second run? (0 > nb)")
        f.pop()
        branch("then compare the runs", compare_runs, None)

    def compare_runs():
        emit(f.copy("j") + nth(f, "vj", "keys") + f.swap(), "vj = keys[j], under keys")
        emit(f.copy("i") + nth(f, "vi", "keys") + f.lift("vj") + f.op(LT, "less"),
             "vi = keys[i]; the second run first? (vj < vi); stone O back to column 4")
        f.pop()
        branch("then take = 0", lambda: emit(f.swap() + zero(f, "take") + f.swap(), "take = 0"), None)

    def take_from(index, count):
        emit(f.copy(index) + nth(f, "x", "keys") + [APPEND] + f.pop(), f"append keys[{index}]")
        update(index, lambda: emit(plus(f, 1, index), f"{index} += 1"))
        update(count, lambda: emit(plus(f, 1, count), f"{count} += 1"))

    def pair_end():
        emit(f.copy("j") + f.copy("nk") + f.op(EQ, "done"), "the pass done? (j == nk)")
        f.pop()
        branch("then the next pass", next_pass, None)
        next_pair()

    def next_pass():
        emit(f.push("_0", [P[0]]) + nth(f, "e", "keys"), "read keys[0] so the finish brings stone O back")
        emit([FINISH] + f.push("out", []), "the pass ends")
        emit(f.lift("e") + drop_any(f) + f.lift("keys") + drop_any(f), "drop e and the old keys")
        f.names[-1] = "keys"
        emit([START], "the next pass starts")
        update("w", lambda: emit(f.dup() + f.op(ADD, "w"), "w *= 2"))
        update("j", lambda: emit(zero(f, "j"), "j = 0"))

        def go():
            emit(zero(f, "go") + f.copy("w") + f.copy("nk") + f.op(GT, "more"), "go = 0; passes remain? (nk > w)")
            f.pop()
            branch("then go = 1", lambda: emit(plus(f, 1, "go"), "go = 1"), None)
        update("go", go)

    def merge_step():
        # [.. w go j nb i na keys]: one value of the merge of keys[i:mid] and keys[mid:hi].
        emit(f.push("take", [P[0]]) + f.swap(), "take = 0, under keys; 1 takes keys[i]")
        emit(f.copy("na") + f.push("_0", [P[0]]) + f.op(GT, "in_a"), "values to take from the first run? (0 > na)")
        f.pop()
        branch("then the first run has a value", first_has, None)
        emit(f.lift("take") + f.push("_1", [P[1]]) + f.op(EQ, "from_a"), "take == 1?")
        f.pop()
        branch("then take keys[i]", lambda: take_from("i", "na"), lambda: take_from("j", "nb"))
        emit(f.copy("na") + f.copy("nb") + f.op(ADD, "_s") + f.push("_0", [P[0]]) + f.op(EQ, "used"),
             "both runs used? (na + nb == 0)")
        f.pop()
        branch("then the next pair of runs", pair_end, None)
        emit(f.push("_0", [P[0]]) + nth(f, "e", "keys") + drop_any(f), "read keys[0] to keep stone O in step")
        emit(f.copy("go") + f.push("_0", [P[0]]) + f.op(LT, "more"), "passes remain? (0 < go); stone O back to column 4")

    emit(f.push("w", [P[1]]) + f.push("go", [P[1]]) + f.push("j", [P[0]]) + f.push("nb", [P[0]])
         + f.push("i", [P[0]]) + f.push("na", [P[0]]) + f.lift("keys"),
         "w = 1, the width of the sorted runs; go = 1 while passes remain; j = nb = i = na = 0")
    emit([START], "the first merge pass starts")
    next_pair()
    loop("each value of each merge pass", merge_step)
    for name in ("w", "go", "j", "nb", "i", "na"):
        emit(f.lift(name) + drop_any(f), f"drop {name}")


def adjacency(prog, f, branch, loop, update):
    """[.. e2 keys] -> [.. corner adj]: adj holds 4 entries per light ID from 0 up, the light's
    neighbors in increasing order and then zeros, and corner is the last light with 2 wires."""
    emit = prog.emit
    emit(f.push("light", [P[0]]) + f.push("corner", [P[0]]) + f.push("p", [P[0]]), "light = corner = p = 0")
    emit(push_k(f) + f.push("_0", [P[0]]) + f.op(SUB, "nt") + div_one(f),
         "nt = -4096 * (light + 1), so key + nt < 0 for the keys of the light")
    emit(f.lift("keys"), "keys goes on top")
    emit([START], "adj starts")

    def slot(k):
        emit(read(f, "keys", "p", "x"), f"x = keys[p], for entry {k} of the light")
        emit(f.copy("nt") + f.op(ADD, "v") + f.dup(), "v = x + nt, which is the neighbor minus 4096 when x belongs to the light")
        if k % 2 == 0:
            emit(f.push("_0", [P[0]]) + f.op(GT, "mine"), "does x belong to the light? (0 > v)")
        else:
            emit(f.push("_0", [P[0]]) + f.swap() + f.op(LT, "mine"),
                 "does x belong to the light? (v < 0); stone O back to column 4")
        f.pop()

        def hit():
            emit(push_k(f) + f.op(ADD, "y") + [APPEND] + f.pop(), "append the neighbor v + 4096")
            update("p", lambda: emit(plus(f, 1, "p"), "p += 1"))
            update("wires", lambda: emit(plus(f, 1, "wires"), "wires += 1"))
        branch("then x is a wire of the light", hit, lambda: emit(drop_any(f) + [P[0], APPEND], "drop v; append 0"))

    def light_step():
        # [.. e2 light corner p nt wires keys]
        emit(f.push("wires", [P[0]]) + f.swap(), "wires = 0, under keys")
        for k in range(4):
            slot(k)
        emit(f.lift("wires") + f.push("_2", list(const(2))) + f.op(EQ, "two"), "does the light have 2 wires? (wires == 2)")
        f.pop()
        branch("then the light is a corner",
               lambda: update("corner", lambda: emit(zero(f, "corner") + f.copy("light") + f.op(ADD, "corner"),
                                                    "corner = light")), None)
        update("light", lambda: emit(plus(f, 1, "light"), "light += 1"))
        update("nt", lambda: emit(push_k(f) + f.swap() + f.op(SUB, "nt") + div_one(f), "nt -= 4096"))
        emit(f.copy("p") + f.copy("e2") + f.op(GT, "more"), "more keys before the stop key? (e2 > p)")
    loop("each light ID", light_step)
    emit(f.push("_0", [P[0]]) + nth(f, "e", "keys"), "read keys[0] so the finish of adj brings stone O back")
    emit([FINISH] + f.push("adj", []), "adj ends")
    for name in ("e", "keys", "e2", "light", "p", "nt"):
        emit(f.lift(name) + drop_any(f), f"drop {name}")


def first_row(prog, f, branch, loop, update):
    """[.. corner adj] -> [.. n adj row]: row 0, from the corner to the next corner, with a 0 at both
    ends, and n lights in the row."""
    emit = prog.emit
    emit([START, P[0], APPEND], "row 0 starts with a 0")
    emit(f.copy("corner") + [APPEND] + f.pop(), "append the corner")
    emit(read(f, "adj", "corner", "q", scale=4), "q = adj[4 * corner], the corner's first neighbor, which row 0 skips")
    emit(f.swap() + f.push("_0", [P[0]]) + nth(f, "_e", "adj") + drop_any(f) + DUMMY_LT,
         "a dummy read and a dummy test bring stone O back to column 4")
    f.names[f.names.index("corner")] = "p"
    emit(f.push("n", [P[1]]) + arrange(f, ["n", "q", "p", "adj"]), "p = corner; n = 1")

    def edge_slot(k):
        emit(read(f, "adj", "p", "y", scale=4, offset=k) + f.swap(), f"y = adj[4p + {k}], under adj")
        emit(read(f, "adj", "y", "w", scale=4, offset=3) + f.push("_0", [P[0]]) + f.op(LT, "inner"),
             "does y have 4 wires? (0 < adj[4y + 3]); stone O back to column 4")
        f.pop()
        branch("then y is off the edge", lambda: emit(f.lift("y") + drop_any(f), "drop y"),
               lambda: emit(f.lift("y") + f.lift("t") + f.op(ADD, "t") + f.swap(), "t += y"))

    def edge_step():
        # [.. n q p adj]: the next light is t - q, t the sum of p's neighbors with fewer than 4 wires.
        emit(f.push("t", [P[0]]) + f.swap(), "t = 0, under adj")
        for k in range(4):
            edge_slot(k)
        emit(f.lift("q") + f.lift("t") + f.op(SUB, "nxt") + div_one(f), "nxt = t - q")
        f.names[f.names.index("p")] = "q"
        f.names[-1] = "p"
        emit(f.copy("p") + [APPEND] + f.pop(), "q = p; p = nxt; append p")
        update("n", lambda: emit(plus(f, 1, "n"), "n += 1"))
        emit(f.swap(), "adj goes on top")
        emit(read(f, "adj", "p", "w", scale=4, offset=2) + f.swap(), "w = adj[4p + 2], under adj")
        emit(f.push("_0", [P[0]]) + nth(f, "_e", "adj") + drop_any(f), "a dummy read of adj[0]")
        emit(f.lift("w") + f.push("_0", [P[0]]) + f.op(LT, "more"),
             "more lights in row 0? (0 < w, since a corner has 2 wires); stone O back to column 4")
    loop("each light of row 0 after the corner", edge_step)
    emit([P[0], APPEND] + f.push("_0", [P[0]]) + nth(f, "_e", "adj"),
         "append 0; read adj[0] so the finish of row 0 brings stone O back")
    emit([FINISH] + f.push("row", []), "row 0 ends")
    for name in ("_e", "q", "p"):
        emit(f.lift(name) + drop_any(f), f"drop {name}")


def zero_row(prog, f, loop):
    """[.. n .. row] -> [.. n .. row above]: above holds n + 2 zeros, the row above row 0."""
    emit = prog.emit
    emit([START] + f.copy("n") + plus(f, 2, "c") + f.push("_0", [P[0]]) + f.op(SUB, "c") + div_one(f),
         "the row above row 0 starts; c = -(n + 2) counts its zeros, to 0")

    def zero_entry():
        emit([P[0], APPEND] + plus(f, 1, "c") + below_zero(f, "more"), "append 0; c += 1; more? (0 > c)")
    loop("each 0 of the row above row 0", zero_entry)
    emit(drop_any(f) + f.lift("row") + f.push("_0", [P[0]]) + nth(f, "_e", "row"),
         "drop c; read row[0] so the finish brings stone O back")
    emit([FINISH] + f.push("above", []) + f.swap() + drop_any(f), "the row above row 0 ends; drop the read")


def next_row(prog, f, loop, update, look=None):
    """[.. n adj above row] -> [.. n adj above row], with above = row and row = the row below row: the
    light below row[c] is the sum of row[c]'s neighbors minus the lights above, left and right.
    look runs on [.. x] for each light x of row."""
    emit = prog.emit
    emit([START, P[0], APPEND] + f.push("cp", [P[0]]), "the next row starts with a 0; cp = 0, the column")

    def cell():
        # [.. n adj above row cp], with x = row[cp + 1] in column cp
        emit(read(f, "row", "cp", "x", offset=1), "x = row[cp + 1]")
        emit(read(f, "row", "cp", "s"), "s = row[cp], the light west of x")
        emit(DUMMY_LT, "a dummy test brings stone O back to column 4")
        emit(read(f, "row", "cp", "r", offset=2) + f.lift("s") + f.op(ADD, "s"), "s += row[cp + 2], the light east of x")
        emit(read(f, "above", "cp", "a", offset=1) + f.lift("s") + f.op(ADD, "s"), "s += above[cp + 1]")
        emit(DUMMY_LT, "a dummy test brings stone O back to column 4")
        if look:
            look()
        emit(read(f, "adj", "x", "g", scale=4), "g = adj[4x]")
        emit(read(f, "adj", "x", "y", scale=4, offset=1) + f.lift("g") + f.op(ADD, "g"), "g += adj[4x + 1]")
        emit(DUMMY_LT, "a dummy test brings stone O back to column 4")
        emit(read(f, "adj", "x", "y", scale=4, offset=2) + f.lift("g") + f.op(ADD, "g"), "g += adj[4x + 2]")
        emit(read(f, "adj", "x", "y", scale=4, offset=3) + f.lift("g") + f.op(ADD, "g"), "g += adj[4x + 3]")
        emit(f.lift("s") + f.lift("g") + f.op(SUB, "b") + div_one(f) + [APPEND] + f.pop(),
             "append b = g - s, the light below x")
        emit(f.lift("x") + drop_any(f), "drop x")
        emit(arrange(f, ["adj", "above", "row", "cp"]), "adj, above, row and cp go back on top")
        update("cp", lambda: emit(plus(f, 1, "cp"), "cp += 1"))
        emit(f.copy("n") + f.copy("cp") + f.op(LT, "more"), "more columns? (cp < n); stone O back to column 4")
    loop("each column of the row", cell)
    emit(drop_any(f) + [P[0], APPEND] + f.push("_0", [P[0]]) + nth(f, "_e", "row"),
         "drop cp; append 0; read row[0] so the finish brings stone O back")
    emit([FINISH] + f.push("new", []), "the next row ends")
    emit(f.lift("_e") + drop_any(f) + f.lift("above") + drop_any(f), "drop the read and the row above")
    f.names[f.names.index("row")] = "above"
    f.names[-1] = "row"


def lay_out(prog, f, branch, loop, update):
    """Reads the wires and leaves [.. n adj above row] with row 0 and the zero row above it."""
    read_wires(prog, f, loop)
    merge_sort(prog, f, branch, loop, update)
    emit = prog.emit
    emit(f.lift("nk") + drop_any(f), "drop nk")
    adjacency(prog, f, branch, loop, update)
    first_row(prog, f, branch, loop, update)
    zero_row(prog, f, loop)
    assert f.names == ["n", "adj", "row", "above"], f.names
    emit(f.swap(), "row goes on top")


def finish(emit, f, name):
    emit(f.lift(name) + [PRINT] + f.pop() + [P[0], "green left"], f"print {name}; stone G steps aside")
    emit([P[9], P[1], ADD, PRINTC], "newline")


def build():
    prog = Day6Program()
    emit = prog.emit
    f = Frame([])
    branch, loop, update = blocks(prog, f)
    emit("", "Day 6 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py ../input | stones solution.stn")
    emit("", "")
    setup(emit, f)
    lay_out(prog, f, branch, loop, update)
    emit(f.copy("n") + f.push("_0", [P[0]]) + f.swap() + f.op(SUB, "half") + f.push("_2", list(const(2)))
         + f.swap() + f.op(DIV, "half"), "half = (n - 0) / 2, the middle row and column")
    emit(f.copy("half") + f.push("_0", [P[0]]) + f.op(SUB, "h") + div_one(f), "h = -half counts the rows to build, to 0")
    emit(arrange(f, ["n", "adj", "above", "row"]), "n, adj, above and row go on top")

    def row_step():
        next_row(prog, f, loop, update)
        update("h", lambda: emit(plus(f, 1, "h"), "h += 1"))
        emit(f.copy("h") + f.push("_0", [P[0]]) + f.op(GT, "more"), "more rows? (0 > h)")
    # no east shift after the last loop, so column 10 is free for stone G at the end
    loop("each row through the middle row", row_step, shift=False)
    emit(read(f, "row", "half", "mid", offset=1), "mid = row[half + 1], the middle light")
    finish(emit, f, "mid")
    return prog


def build2(placed=PLACED, target=TARGET):
    prog = Day6Program()
    emit = prog.emit
    f = Frame([])
    branch, loop, update = blocks(prog, f)
    x1, y1, x2, y2, x3, y3 = placed
    lights = (1, 2, 3, target)
    names = ("g1", "g2", "g3", "gt")
    emit("", "Day 6 part 2 in stones. The numbers come from shape.py:")
    emit("", "python3 shape.py ../input | stones solution2.stn")
    emit("", "")
    setup(emit, f)
    lay_out(prog, f, branch, loop, update)
    # g = 4096 r + c for the row r and column c of lights 1, 2, 3 and the target; pos for the light in hand
    emit(f.push("g1", [P[0]]) + f.push("g2", [P[0]]) + f.push("g3", [P[0]]) + f.push("gt", [P[0]]) + f.push("pos", [P[0]]),
         "g1 = g2 = g3 = gt = pos = 0")
    emit(push_k(f) + f.copy("n") + f.swap() + f.op(SUB, "skip") + div_one(f), "skip = 4096 - n, from the end of a row to the next row")
    emit(f.copy("n") + f.push("_0", [P[0]]) + f.op(SUB, "h") + div_one(f), "h = -n counts the rows, to 0")
    emit(arrange(f, ["n", "adj", "above", "row"]), "n, adj, above and row go on top")

    def look():
        for light, name in zip(lights, names):
            emit(f.copy("x") + f.push("_c", list(const(light))) + f.op(EQ, "is"), f"x == {light}?")
            f.pop()
            branch(f"then x is light {light}",
                   lambda name=name: update(name, lambda: emit(zero(f, name) + f.copy("pos") + f.op(ADD, name),
                                                               f"{name} = pos")), None)
        update("pos", lambda: emit(plus(f, 1, "pos"), "pos += 1"))

    def row_step():
        next_row(prog, f, loop, update, look)
        update("pos", lambda: emit(f.copy("skip") + f.op(ADD, "pos"), "pos += skip"))
        update("h", lambda: emit(plus(f, 1, "h"), "h += 1"))
        emit(f.copy("h") + f.push("_0", [P[0]]) + f.op(GT, "more"), "more rows? (0 > h)")
    # no east shift after the last loop, so column 10 is free for stone G at the end
    loop("each row", row_step, shift=False)

    def sub(a, b, name):
        emit(f.copy(b) + f.copy(a) + f.op(SUB, name) + div_one(f), f"{name} = {a} - {b}")

    def mul(a, b, name):
        emit(f.copy(a) + f.copy(b) + f.op(MUL, name), f"{name} = {a} * {b}")

    def exact_div(num, den, name):
        emit(f.copy(num) + f.push("_0", [P[0]]) + f.swap() + f.op(SUB, name) + f.copy(den) + f.swap()
             + f.op(DIV, name), f"{name} = ({num} - 0) / {den}")

    def signed(k, name):
        if k >= 0:
            emit(f.push(name, list(const(k))), f"{name} = {k}")
        else:
            emit(f.push(name, list(const(-k))) + f.push("_0", [P[0]]) + f.op(SUB, name) + div_one(f), f"{name} = {k}")

    for name in names:
        emit(push_k(f), "4096")
        exact_div(name, "_K", "r" + name[1:])
        mul("r" + name[1:], "_K", "_rk")
        sub(name, "_rk", "c" + name[1:])
    sub("r2", "r1", "ur")
    sub("c2", "c1", "uc")
    sub("r3", "r1", "vr")
    sub("c3", "c1", "vc")
    sub("rt", "r1", "dr")
    sub("ct", "c1", "dc")
    mul("ur", "vc", "_m1")
    mul("uc", "vr", "_m2")
    sub("_m1", "_m2", "det")
    mul("dr", "vc", "_m1")
    mul("dc", "vr", "_m2")
    sub("_m1", "_m2", "s")
    mul("ur", "dc", "_m1")
    mul("uc", "dr", "_m2")
    sub("_m1", "_m2", "t")
    for axis, (z1, z2, z3) in (("x", (x1, x2, x3)), ("y", (y1, y2, y3))):
        signed(z2 - z1, "_d2")
        signed(z3 - z1, "_d3")
        mul("s", "_d2", "_m1")
        mul("t", "_d3", "_m2")
        emit(f.lift("_m1") + f.lift("_m2") + f.op(ADD, "_num"), f"num = s * {z2 - z1} + t * {z3 - z1}")
        exact_div("_num", "det", "_q")
        signed(z1, "_z1")
        emit(f.lift("_q") + f.lift("_z1") + f.op(ADD, axis), f"{axis} = {z1} + (s * {z2 - z1} + t * {z3 - z1}) / det")
    emit(f.lift("x") + [PRINT] + f.pop() + [P[0], "green left"], "print x; stone G steps aside")
    emit(list(const(44)) + [PRINTC], "print a comma; stone B to column 11")
    emit(f.lift("y") + [P[0], SWAP_BLUE], "y goes on top; a swap with a 0 brings stone B back to column 0")
    f.names[-1:] = ["_0", "y"]
    emit([PRINT] + f.pop(), "print y")
    emit([P[9], P[1], ADD, PRINTC], "newline")
    return prog


if __name__ == "__main__":
    build().write(HERE / "solution.stn", HERE / "solution_comments.stn")
    build2().write(HERE / "solution2.stn", HERE / "solution2_comments.stn")
