"""Prints the Day 12 input as stones reads it, one integer per line: the room count, the padded grid
size, the index of room T, then for each room its diagram and then its mundane cells, each grid
padded with a ring of border cells.

Run from this folder: python3 shape.py input | stones solution.stn
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Python"))
from solution_stones import shape  # checks that the input suits the walk, then turns it into integers

BORDER = 100  # a border cell is 100 + side at the middle of a wall, 104 elsewhere
L, R, U, D = 0, 1, 2, 3


def pad(cells, size):
    # Surrounds a size x size grid with a ring of border cells.
    p = size + 2
    c = p // 2
    out = []
    for i in range(p):
        for j in range(p):
            if 1 <= i <= size and 1 <= j <= size:
                out.append(cells[(i - 1) * size + j - 1])
            elif j == 0 and i == c:
                out.append(BORDER + L)
            elif j == p - 1 and i == c:
                out.append(BORDER + R)
            elif i == 0 and j == c:
                out.append(BORDER + U)
            elif i == p - 1 and j == c:
                out.append(BORDER + D)
            else:
                out.append(BORDER + 4)
    return out


stream = shape(sys.argv[1])
rooms, n, m, start = stream[:4]
assert n == m, "the stones program needs diagrams and mundane rooms of one size"
assert rooms <= 64, "room rows in the tables need room numbers below 64"
out = [rooms, n + 2, start]
pos = 4
for r in range(rooms):
    for size in (n, m):
        out += pad(stream[pos:pos + size * size], size)
        pos += size * size
print("\n".join(str(x) for x in out))
