# Day 12 part 1 with no imports. shape() turns the puzzle text into a list of integers, and solve()
# reads that list in order using only integers and fixed-size integer lists.

EXPANSIONS = 8       # recursive expansions before every room is deployed in mundane mode
BIG = 10 ** 18       # no path; above any distance, and BIG + BIG still fits in 64 bits
L, R, U, D = 0, 1, 2, 3

# A doorway node is cell * 4 + side, where cell = i * n + j in an n x n diagram. A room's table
# holds 16 values at tab[room * 16 + s * 4 + t]: steps from its side s doorway to its side t
# doorway, or BIG when no path joins them.


def shape(path):
    # Integers: room count, diagram size n, mundane size m, index of room T, then for each room
    # its n*n diagram as room indices and its m*m mundane cells as 1 (open) or 0 (wall).
    names, rooms = [], []
    with open(path) as f:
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
    out = [len(names), n, m, names.index('T')]
    for room in rooms:
        diagram, mundane = room[0], room[1]
        assert len(diagram) == n and all(len(row) == n for row in diagram), "diagram size differs"
        assert len(mundane) == m and all(len(row) == m for row in mundane), "mundane size differs"
        out += [names.index(ch) for row in diagram for ch in row]
        out += [1 if ch == '.' else 0 for row in mundane for ch in row]
    return out


def wall_cell(s, p, m):
    # Cell index of position p along wall s of an m x m grid (top to bottom, or left to right).
    if s == L:
        return p * m
    if s == R:
        return p * m + m - 1
    if s == U:
        return p
    return (m - 1) * m + p


def edge_end(u, k, n):
    # Node at the far end of edge k from doorway node u: side k of the same cell when k is not
    # u's side, else the facing doorway in the next cell over (-1 at the diagram's edge).
    s = u % 4
    if k != s:
        return u - s + k
    cell = u // 4
    i = cell // n
    j = cell % n
    if s == L:
        return -1 if j == 0 else (cell - 1) * 4 + R
    if s == R:
        return -1 if j == n - 1 else (cell + 1) * 4 + L
    if s == U:
        return -1 if i == 0 else (cell - n) * 4 + D
    return -1 if i == n - 1 else (cell + n) * 4 + U


def doorways(grid, rooms, m):
    # Position of the one doorway along each wall. Every room must put its doorways in the same
    # places, and facing walls (left and right, top and bottom) at the same position.
    mm = m * m
    door = [-1] * 4
    for r in range(rooms):
        base = r * mm
        if grid[base] + grid[base + m - 1] + grid[base + mm - m] + grid[base + mm - 1] != 0:
            raise SystemExit("a room has an open corner")
        for s in range(4):
            count = 0
            at = -1
            for p in range(m):
                if grid[base + wall_cell(s, p, m)] == 1:
                    count += 1
                    at = p
            if count != 1:
                raise SystemExit("a room wall has no doorway or several doorways")
            if r == 0:
                door[s] = at
            elif door[s] != at:
                raise SystemExit("rooms put their doorways in different places")
    if door[L] != door[R] or door[U] != door[D]:
        raise SystemExit("doorways on facing walls do not line up")
    return door


def room_table(grid, r, m, door, tab):
    # Breadth-first search of room r's mundane grid from each doorway; fills room r's table.
    mm = m * m
    base = r * mm
    for s in range(4):
        dist = [-1] * mm
        queue = [0] * mm
        src = wall_cell(s, door[s], m)
        dist[src] = 0
        queue[0] = src
        head = 0
        tail = 1
        while head < tail:
            c = queue[head]
            head += 1
            i = c // m
            j = c % m
            for k in range(4):
                v = -1
                if k == L and j > 0:
                    v = c - 1
                elif k == R and j < m - 1:
                    v = c + 1
                elif k == U and i > 0:
                    v = c - m
                elif k == D and i < m - 1:
                    v = c + m
                if v >= 0 and grid[base + v] == 1 and dist[v] < 0:
                    dist[v] = dist[c] + 1
                    queue[tail] = v
                    tail += 1
        for t in range(4):
            if t != s:
                d = dist[wall_cell(t, door[t], m)]
                tab[r * 16 + s * 4 + t] = d if d >= 0 else BIG


def check(diag, rooms, n, tab):
    # The table method holds when every room, after one expansion, joins the middle doorways of
    # its outer walls in the same pairs as the room itself and joins no other outer doorway.
    # By induction every block at every depth then acts like a room with four doorways.
    if n % 2 == 0:
        raise SystemExit("diagrams have no middle row and column")
    nn = n * n
    nodes = nn * 4
    c = n // 2
    for r in range(rooms):
        comp = [-1] * nodes
        stack = [0] * nodes
        for a in range(nodes):
            if comp[a] >= 0:
                continue
            comp[a] = a
            stack[0] = a
            size = 1
            while size > 0:
                size -= 1
                u = stack[size]
                side = u % 4
                sub = diag[r * nn + u // 4]
                for k in range(4):
                    v = edge_end(u, k, n)
                    w = 1 if k == side else tab[sub * 16 + side * 4 + k]
                    if v >= 0 and w < BIG and comp[v] < 0:
                        comp[v] = a
                        stack[size] = v
                        size += 1
        for s in range(4):
            for p in range(n):
                a = wall_cell(s, p, n) * 4 + s
                for t in range(4):
                    for q in range(n):
                        b = wall_cell(t, q, n) * 4 + t
                        want = p == c and q == c and tab[r * 16 + s * 4 + t] < BIG
                        if a != b and (comp[a] == comp[b]) != want:
                            raise SystemExit("the table method does not apply to this input")


def block_table(diag, r, n, tab, new):
    # Dijkstra over every doorway in room r's diagram, from each middle doorway of the block's
    # outer walls, using the previous level's tables; fills room r's table in new.
    nn = n * n
    c = n // 2
    for s in range(4):
        dist = [BIG] * (nn * 4)
        frontier = [0] * (nn * 4)      # reached but not yet closest; holds each node at most once
        src = wall_cell(s, c, n) * 4 + s
        dist[src] = 0
        frontier[0] = src
        size = 1
        while size > 0:
            best = 0
            for k in range(1, size):
                if dist[frontier[k]] < dist[frontier[best]]:
                    best = k
            u = frontier[best]
            size -= 1
            frontier[best] = frontier[size]
            side = u % 4
            sub = diag[r * nn + u // 4]
            for k in range(4):
                v = edge_end(u, k, n)
                w = 1 if k == side else tab[sub * 16 + side * 4 + k]
                if v >= 0 and w < BIG and dist[u] + w < dist[v]:
                    if dist[v] == BIG:
                        frontier[size] = v
                        size += 1
                    dist[v] = dist[u] + w
        for t in range(4):
            if t != s:
                new[r * 16 + s * 4 + t] = dist[wall_cell(t, c, n) * 4 + t]


def solve(stream, expansions=EXPANSIONS):
    rooms, n, m, start = stream[0], stream[1], stream[2], stream[3]
    nn = n * n
    mm = m * m
    diag = [0] * (rooms * nn)
    grid = [0] * (rooms * mm)
    pos = 4
    for r in range(rooms):
        for k in range(nn):
            diag[r * nn + k] = stream[pos]
            pos += 1
        for k in range(mm):
            grid[r * mm + k] = stream[pos]
            pos += 1
    door = doorways(grid, rooms, m)
    tab = [BIG] * (rooms * 16)
    for r in range(rooms):
        room_table(grid, r, m, door, tab)
    check(diag, rooms, n, tab)
    for _ in range(expansions + 1):
        new = [BIG] * (rooms * 16)
        for r in range(rooms):
            block_table(diag, r, n, tab, new)
        tab = new
    return tab[start * 16 + L * 4 + R]


if __name__ == "__main__":
    print(solve(shape(__file__.rsplit('/', 2)[0] + '/input')))
