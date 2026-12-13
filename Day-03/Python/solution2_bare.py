# Day 3 part 2 with no imports beyond shape() from solution_bare.py, which turns the puzzle text into a
# list of integers. solve() reads that list in order using integers and lists that fill once and then only get read.

from solution_bare import shape


def solve(stream):
    maps = stream[0]
    pos = 1
    total = 0
    for _ in range(maps):
        h, w = stream[pos], stream[pos + 1]
        pos += 2
        g = stream[pos:pos + h * w]
        pos += h * w
        # Row and column of each tree in reading order, then row h, which ends both tree loops.
        t = []
        a = 0
        for r in range(h):
            for c in range(w):
                if g[a] == 1:
                    t += [r, c]
                a += 1
        t += [h, 0]
        i = 0
        while t[i] < h:
            r1, c1 = t[i], t[i + 1]
            a1 = r1 * w + c1
            # A square counts once, from its first corner P in reading order and the corner Q to the right of P.
            # The other corners, P + (dc, -dr) and Q + (dc, -dr), need dr <= c1 and dc >= 1, so Q's row stays below stop.
            stop = r1 + c1 + 1
            if h - 1 < stop:
                stop = h - 1
            j = i + 2
            while t[j] < stop:
                dr = t[j] - r1
                dc = t[j + 1] - c1
                if dc > 0 and t[j] + dc < h:
                    p = a1 + dc * w - dr
                    total += g[p] * g[p + dr * w + dc]
                j += 2
            i += 2
    return total


if __name__ == "__main__":
    folder = __file__.rsplit('/', 2)[0]
    assert solve(shape(folder + '/example2')) == 217
    print(solve(shape(folder + '/input')))
