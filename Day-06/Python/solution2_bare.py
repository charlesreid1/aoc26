# Day 6 part 2 with no imports beyond solution_bare.py. solve2() lays out the rows with first_row() and
# next_row(), notes the row and column of lights 1, 2 and 3 and of the target light, and sends the target through
# the map that puts lights 1, 2 and 3 at their places.

from solution_bare import shape, adjacency, first_row, next_row

PLACED = [47, 30, 29, 59, 56, 35]  # x and y for lights 1, 2 and 3
TARGET = 2026


def solve2(stream, placed, target):
    adj, corner = adjacency(stream)
    row, n = first_row(adj, corner)
    above = [0] * (n + 2)
    r1 = c1 = r2 = c2 = r3 = c3 = rt = ct = 0
    for r in range(n):
        for c in range(n):
            x = row[c + 1]
            if x == 1:
                r1, c1 = r, c
            if x == 2:
                r2, c2 = r, c
            if x == 3:
                r3, c3 = r, c
            if x == target:
                rt, ct = r, c
        above, row = row, next_row(adj, above, row, n)
    x1, y1, x2, y2, x3, y3 = placed
    ur, uc, vr, vc = r2 - r1, c2 - c1, r3 - r1, c3 - c1
    dr, dc = rt - r1, ct - c1
    # The target's offset from light 1 is (s * u + t * v) / det, with u and v the offsets of lights 2 and 3.
    det = ur * vc - uc * vr
    s = dr * vc - dc * vr
    t = ur * dc - uc * dr
    # det divides both sums exactly, so the floor division here matches the truncating division of stones.
    return x1 + (s * (x2 - x1) + t * (x3 - x1)) // det, y1 + (s * (y2 - y1) + t * (y3 - y1)) // det


if __name__ == "__main__":
    folder = __file__.rsplit('/', 2)[0]
    example = shape(folder + '/example')
    placed = [11, 20, 10, 22, 12, 20]
    assert [solve2(example, placed, k) for k in (1, 2, 3)] == [(11, 20), (10, 22), (12, 20)]
    assert solve2(example, placed, 7) == (12, 22)
    print('%d,%d' % solve2(shape(folder + '/input'), PLACED, TARGET))
