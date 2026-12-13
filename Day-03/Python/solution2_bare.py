# Day 3 part 2 with no imports beyond shape() from solution_bare.py, which turns the puzzle text into a
# list of integers. solve() reads that list in order and keeps each map in one list G that fills once
# and then only gets read, as Day-03/Stones/solution2.stn does.

from solution_bare import shape

SLOT = 5  # values per cell of G


def solve(stream):
    maps = stream[0]
    pos = 1
    total = 0
    for _ in range(maps):
        h, w = stream[pos], stream[pos + 1]
        pos += 2
        # Each cell of G is 5 values: the slot of the nearest tree west of the cell in its row (0 for
        # none), f, the cell (1 for a tree), the slot of the previous tree in reading order (0 for
        # none), and lim. A cell's slot is the index of its first value. Cell 0 holds -5w at G[1], and
        # w rows of ground sit above the map, so a corner up to w - 1 rows above the map reads 0.
        G = [0, -SLOT * w, 0, 0, 0] + [0] * (SLOT * w * w)
        last_row = last_all = 0
        for r in range(h):
            for c in range(w):
                x = stream[pos]
                pos += 1
                g = len(G)
                G.append(last_row)
                if x == 1:
                    # The squares that tree g counts have their other corners at most m rows up, and
                    # lim sits 1 under the slot of the cell m rows up.
                    m = min(r, w - 1 - c)
                    G += [SLOT * (c * w - r), x, last_all, g - (SLOT * w * m + 1)]
                    last_row = last_all = g
                else:
                    G += [0, x, last_all, 0]
            last_row = 0
        # A square counts once, from its last corner P in reading order and the corner Q of the edge from
        # P that runs west, or west and north. Q lies in the rows from P up to the window's last row and
        # west of P's column, so the walk follows each row's chain of trees west from P's column, then
        # steps a row up. The other corners are P + a and Q + a, with a = 5 * (dc * w - dr) + 2.
        P = last_all
        while P > 0:
            Q = G[P]
            Pn = G[P + 3]
            lim = G[P + 4]
            B = 2 - G[P + 1]
            cs = P
            while True:
                if Q > 0:
                    a = G[Q + 1] + B
                    if G[P + a] > 0:
                        if G[Q + a] == 1:
                            total += 1
                    Q = G[Q]
                    more = True
                else:
                    cs += G[1]
                    more = cs > lim
                    Q = G[cs]
                if not more:
                    break
            P = Pn
    return total


if __name__ == "__main__":
    folder = __file__.rsplit('/', 2)[0]
    assert solve(shape(folder + '/example2')) == 217
    print(solve(shape(folder + '/input')))
