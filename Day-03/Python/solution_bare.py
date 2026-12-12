# Day 3 with no imports. shape() turns the puzzle text into a list of integers, and solve() reads
# that list in order using only integers and fixed-size integer lists.


def shape(path):
    # Integers: map count, then for each map its row count h, column count w, and its h*w cells
    # row by row as 1 (tree) or 0 (ground).
    with open(path) as f:
        blocks = f.read().strip().split('\n\n')
    out = [len(blocks)]
    for block in blocks:
        rows = block.split()
        h, w = len(rows), len(rows[0])
        assert all(len(row) == w for row in rows), "map rows differ in length"
        assert set(''.join(rows)) <= set('#.'), "map has a cell other than # or ."
        out += [h, w]
        out += [1 if ch == '#' else 0 for row in rows for ch in row]
    return out


def solve(stream):
    maps = stream[0]
    pos = 1
    total = 0
    for _ in range(maps):
        h, w = stream[pos], stream[pos + 1]
        pos += 2
        g = [0] * (h * w)
        for k in range(h * w):
            g[k] = stream[pos]
            pos += 1
        for r in range(h):
            for c in range(w):
                a = r * w + c
                if g[a] == 1:
                    # With tree a as the top-left corner, side d stops at the nearer of the last row and last column.
                    top = h - 1 - r
                    if w - 1 - c < top:
                        top = w - 1 - c
                    for d in range(1, top + 1):
                        total += g[a + d] * g[a + d * w] * g[a + d * w + d]
    return total


if __name__ == "__main__":
    day = __file__.rsplit('/', 2)[0]
    assert solve(shape(day + '/example')) == 47
    print(solve(shape(day + '/input')))
