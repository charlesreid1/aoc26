EXPANSIONS = 8   # recursive expansions before every room is deployed in mundane mode
BIG = 10 ** 18   # no path; above any distance
KEY = 2048       # a walk frame packs distance * KEY + node, with node = cell * 4 + side < KEY
L, R, U, D = 0, 1, 2, 3

# Each table keeps 6 distances per room, for the side pairs (L,R) (L,U) (L,D) (R,U) (R,D) (U,D).
# PAIR[a * 4 + b] is the slot of the pair a, b; the diagonal is never read.
PAIR = [0, 0, 1, 2,
        0, 0, 3, 4,
        1, 3, 0, 5,
        2, 4, 5, 0]


def wall_cell(s, p, size):
    # Cell index of position p along wall s of a size x size grid (top to bottom, or left to right).
    if s == L:
        return p * size
    if s == R:
        return p * size + size - 1
    if s == U:
        return p
    return (size - 1) * size + p


def components(size, linked):
    # Union-find over doorway nodes cell * 4 + side: linked(cell, s, t) joins two sides inside a
    # cell, and each wall crossing joins two facing doorways. Returns each node's component and,
    # per component, whether its side groups and crossings form a tree.
    up = list(range(4 * size * size))

    def find(x):
        while up[x] != x:
            up[x] = up[up[x]]
            x = up[x]
        return x

    for cell in range(size * size):
        for s in range(4):
            for t in range(s + 1, 4):
                if linked(cell, s, t):
                    up[find(cell * 4 + s)] = find(cell * 4 + t)
    groups = {find(x) for x in range(len(up))}
    crossings = [(cell * 4 + R, (cell + 1) * 4 + L) for cell in range(size * size) if cell % size < size - 1]
    crossings += [(cell * 4 + D, (cell + size) * 4 + U) for cell in range(size * size - size)]
    for a, b in crossings:
        up[find(a)] = find(b)
    comp = [find(x) for x in range(len(up))]
    nodes, edges = {}, {}
    for g in groups:
        nodes[comp[g]] = nodes.get(comp[g], 0) + 1
    for a, b in crossings:
        edges[comp[a]] = edges.get(comp[a], 0) + 1
    return comp, {k: nodes[k] - edges.get(k, 0) == 1 for k in nodes}


def shape(filename):
    # Runs outside stones. Checks that the schematic suits solve(), then turns it into integers:
    # room count, diagram size n, mundane size m, index of room T, then for each room its n*n
    # diagram as room indices and its m*m mundane cells as 1 (open) or 0 (wall).
    names, rooms = [], []
    with open('../' + filename) as f:
        for line in f:
            line = line.rstrip('\n')
            if line.startswith('Room "') and line.endswith('":'):
                names.append(line[6:-2])
                rooms.append([[]])
            elif not line.strip():
                if rooms and rooms[-1][-1]:
                    rooms[-1].append([])
            else:
                rooms[-1][-1].append(line)
    n, m = len(rooms[0][0]), len(rooms[0][1])
    assert n % 2 == 1 and m % 2 == 1, "diagrams and rooms need a middle row and column"
    assert 4 * n * n <= KEY and 4 * m * m <= KEY, "too many doorway nodes to pack under KEY"
    for room in rooms:
        assert len(room[0]) == n and all(len(row) == n for row in room[0]), "diagram size differs"
        assert len(room[1]) == m and all(len(row) == m for row in room[1]), "mundane size differs"
    diags = [[names.index(ch) for row in room[0] for ch in row] for room in rooms]
    grids = [[1 if ch == '.' else 0 for row in room[1] for ch in row] for room in rooms]

    # Mundane rooms: one doorway per wall, in its middle, and passages without loops.
    pattern = []   # pattern[x][s][t]: room x joins its side s and side t doorways
    for g in grids:
        for s in range(4):
            assert [p for p in range(m) if g[wall_cell(s, p, m)]] == [m // 2], "need one middle doorway per wall"
        comp, tree = components(m, lambda cell, s, t: g[cell] == 1)
        mids = [comp[wall_cell(s, m // 2, m) * 4 + s] for s in range(4)]
        assert all(tree[x] for x in mids), "a mundane room's passages form a loop"
        pattern.append([[mids[s] == mids[t] for t in range(4)] for s in range(4)])

    # Diagrams, after one expansion: each block joins the middle doorways of its outer walls in the
    # same pairs as its room and joins no other outer doorway, so by induction every block at every
    # depth acts like a room with four doorways. The walk in solve() also needs the passages
    # from each middle doorway to form a tree.
    c = n // 2
    for r, dg in enumerate(diags):
        comp, tree = components(n, lambda cell, s, t: pattern[dg[cell]][s][t])
        outer = [(s, p, comp[wall_cell(s, p, n) * 4 + s]) for s in range(4) for p in range(n)]
        for s, p, a in outer:
            for t, q, b in outer:
                if (s, p) != (t, q):
                    want = p == c and q == c and pattern[r][s][t]
                    assert (a == b) == want, "the table method does not apply to this input"
            assert p != c or tree[a], "a diagram's passages form a loop"

    out = [len(names), n, m, names.index('T')]
    for dg, g in zip(diags, grids):
        out += dg + g
    return out


def walk(cells, base, size, tab, s, found):
    # Depth-first walk from the middle doorway of wall s through the grid of cells at base, where
    # each cell's room has distances in tab. The passages form a tree, so the walk needs no record
    # of visited doorways and reaches each doorway by its only path. Sets found[t] to the distance
    # to the middle doorway of wall t, or leaves BIG where the walk never arrives.
    c = size // 2
    stack = [0, wall_cell(s, c, size) * 4 + s]   # 0 marks the bottom; no frame packs to 0
    v = stack.pop()
    while v > 0:
        d = v // KEY
        node = v % KEY
        cell = node // 4
        e = node % 4                             # side the walk came in through
        x = cells[base + cell]
        i = cell // size
        j = cell % size
        for y in range(4):
            if y != e:
                w = tab[x * 6 + PAIR[e * 4 + y]]
                if w < BIG:
                    odd = y % 2                  # 0 for L and U, 1 for R and D
                    pos, along, step = (j, i, 1) if y < 2 else (i, j, size)
                    if pos == odd * (size - 1):  # side y is on the outer wall
                        if along == c:
                            found[y] = d + w
                    else:
                        nb = cell + (2 * odd - 1) * step
                        stack.append((d + w + 1) * KEY + nb * 4 + y + 1 - 2 * odd)
                        assert stack[-1] < 2 ** 63, "frame overflows 64 bits"
        v = stack.pop()


def solve(stream, expansions=EXPANSIONS):
    read = iter(stream)
    rooms = next(read)
    n = next(read)
    m = next(read)
    start = next(read)
    cells = []    # stones array: appended once, then read by index
    k = rooms * (n * n + m * m)
    while k > 0:
        cells.append(next(read))
        k -= 1
    # Before level 0, the rooms are single cells: wall (0) joins nothing, open (1) joins every side
    # at no cost, so the first round measures each mundane room with the walk later rounds use.
    tab = [BIG] * 6 + [0] * 6
    size = m
    offset = n * n
    level = 0
    while level < expansions + 2:
        new = []  # stones array in progress: 6 appends per room, in PAIR slot order
        for r in range(rooms):
            base = r * (n * n + m * m) + offset
            for s in range(3):
                found = [BIG, BIG, BIG, BIG]
                walk(cells, base, size, tab, s, found)
                for t in range(s + 1, 4):
                    new.append(found[t])
        tab = new
        size = n
        offset = 0
        level += 1
    return tab[start * 6 + PAIR[L * 4 + R]]


if __name__ == "__main__":
    print(solve(shape('input')))
