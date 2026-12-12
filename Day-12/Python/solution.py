import heapq
import re
from collections import deque
from pathlib import Path

import numpy as np

START = 'T'      # the workshop is one room T deployed in recursive mode
EXPANSIONS = 8   # recursive expansions before every room is deployed in mundane mode
L, R, U, D = range(4)
INF = float('inf')

# A block is a room after some number of expansions, then deployed in mundane mode. Its graph keeps
# only the doorways on its outer walls (ports) and junctions inside it (hubs); every corridor between
# them is one weighted edge. A port numbered side*nb + i is doorway i along that side (top to bottom,
# or left to right), where nb is the number of rooms along a side. Hubs are numbered from 4*nb.
#   kind:    0 = no corridor, 1 = one corridor (to partner, pdist steps long), 2 = in adj
#   off:     (4, nb) doorway position within its room's wall, -1 for no doorway
#   adj:     {node: {node: steps}} for hubs and kind 2 ports

class Block:
    def __init__(self, nb, kind, partner, pdist, off, adj):
        self.nb, self.kind, self.partner, self.pdist, self.off, self.adj = nb, kind, partner, pdist, off, adj
        self.H = len([v for v in adj if v >= 4 * nb])


def parse(filename):
    # Each room: a 'Room "X":' line, then its recursive diagram, then its mundane diagram.
    rooms, name = {}, None
    with open(Path(__file__).resolve().parent.parent / filename) as f:
        for line in f:
            line = line.rstrip('\n')
            m = re.fullmatch(r'Room "(.)":', line)
            if m:
                name = m.group(1)
                rooms[name] = [[]]
            elif not line.strip():
                if name and rooms[name][-1]:
                    rooms[name].append([])
            else:
                rooms[name][-1].append(line)
    return {k: (v[0], v[1]) for k, v in rooms.items()}


def room_block(cells):
    m = len(cells)
    assert all(len(row) == m for row in cells), "mundane diagram is not square"
    assert all(cells[r][c] == '#' for r in (0, m - 1) for c in (0, m - 1)), "open corner"
    walls = [[(r, 0) for r in range(m)], [(r, m - 1) for r in range(m)],
             [(0, c) for c in range(m)], [(m - 1, c) for c in range(m)]]
    off = np.full((4, 1), -1, np.int64)
    doors = {}
    for s, wall in enumerate(walls):
        holes = [i for i, (r, c) in enumerate(wall) if cells[r][c] == '.']
        assert len(holes) <= 1, "more than one doorway in a wall"
        if holes:
            off[s, 0] = holes[0]
            doors[wall[holes[0]]] = s
    links = {}
    for cell, s in doors.items():
        dist = {cell: 0}
        q = deque([cell])
        while q:
            r, c = q.popleft()
            for nr, nc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
                if 0 <= nr < m and 0 <= nc < m and cells[nr][nc] == '.' and (nr, nc) not in dist:
                    dist[(nr, nc)] = dist[(r, c)] + 1
                    q.append((nr, nc))
        links[s] = {t: dist[other] for other, t in doors.items() if t != s and other in dist}
    kind = np.zeros(4, np.int8)
    partner = np.zeros(4, np.int64)
    pdist = np.zeros(4, np.int64)
    adj = {}
    for s, nbrs in links.items():
        if len(nbrs) == 1:
            kind[s] = 1
            (partner[s], pdist[s]), = nbrs.items()
        elif nbrs:
            kind[s] = 2
            adj[s] = dict(nbrs)
    return Block(1, kind, partner, pdist, off, adj)


def compose(diagram, blocks):
    # Lay the blocks named by the diagram side by side and reduce the result to one block graph.
    n = len(diagram)
    subs = [blocks[ch] for row in diagram for ch in row]
    nb1 = subs[0].nb
    P1, nb = 4 * nb1, n * nb1
    P = 4 * nb
    base = np.concatenate(([0], np.cumsum([P1 + g.H for g in subs])))
    N = int(base[-1])
    DEAD = N
    kind = np.zeros(N + 1, np.int8)
    partner = np.zeros(N + 1, np.int64)
    pdist = np.zeros(N + 1, np.int64)
    cross = np.full(N + 1, -1, np.int64)
    newid = np.full(N + 1, -1, np.int64)
    outer = np.zeros(N + 1, bool)
    idx = np.arange(nb1)
    for c, g in enumerate(subs):
        a, b = divmod(c, n)
        b0 = int(base[c])
        kind[b0:b0 + P1] = g.kind
        kind[b0 + P1:b0 + P1 + g.H] = 3
        partner[b0:b0 + P1] = g.partner + b0
        pdist[b0:b0 + P1] = g.pdist
        for s, faces, at_edge, pos in ((L, R, b == 0, a), (R, L, b == n - 1, a),
                                       (U, D, a == 0, b), (D, U, a == n - 1, b)):
            ports = b0 + s * nb1 + idx
            if at_edge:
                outer[ports] = True
                newid[ports] = s * nb + pos * nb1 + idx
            else:
                c2 = c + {L: -1, R: 1, U: -n, D: n}[s]
                ok = (g.off[s] >= 0) & (g.off[s] == subs[c2].off[faces])
                cross[ports[ok]] = int(base[c2]) + faces * nb1 + idx[ok]
    off = np.stack([np.concatenate([subs[a * n].off[L] for a in range(n)]),
                    np.concatenate([subs[a * n + n - 1].off[R] for a in range(n)]),
                    np.concatenate([subs[b].off[U] for b in range(n)]),
                    np.concatenate([subs[(n - 1) * n + b].off[D] for b in range(n)])])

    # Kept nodes: outer ports, plus junctions inside (kind 2 inner ports and hubs) as new hubs.
    inner_hubs = np.flatnonzero(((kind == 2) & ~outer) | (kind == 3))
    newid[inner_hubs] = P + np.arange(inner_hubs.size)
    fixed = outer | (kind >= 2)
    fixed[DEAD] = True

    # Walk each corridor that reaches an inner port: step through the doorway, then along the
    # neighboring block's corridor, until a kept node, a dead end, or a closed loop.
    nxt = np.arange(N + 1)
    step = np.zeros(N + 1, np.int64)
    x = np.flatnonzero((kind == 1) & ~outer)
    y = cross[x]
    ky = np.where(y >= 0, kind[y], 0)
    nxt[x] = DEAD
    hub = ky == 2
    nxt[x[hub]], step[x[hub]] = y[hub], 1
    pipe = ky == 1
    nxt[x[pipe]], step[x[pipe]] = partner[y[pipe]], 1 + pdist[y[pipe]]
    active = x[~fixed[nxt[x]]]
    for _ in range(int(N).bit_length() + 1):
        if not active.size:
            break
        t = nxt[active]
        step[active] += step[t]
        nxt[active] = nxt[t]
        active = active[~fixed[nxt[active]]]
    nxt[active] = DEAD   # closed loops

    new_kind = np.zeros(P, np.int8)
    new_partner = np.zeros(P, np.int64)
    new_pdist = np.zeros(P, np.int64)
    adj = {}

    def link(p, q, w):
        if p != q:
            for a_, b_ in ((p, q), (q, p)):
                nbrs = adj.setdefault(a_, {})
                if w < nbrs.get(b_, INF):
                    nbrs[b_] = w

    # Outer ports with one corridor, vectorized.
    u = np.flatnonzero(outer & (kind == 1))
    v = partner[u]
    term, dist = nxt[v], pdist[u] + step[v]
    live = term != DEAD
    u, term, dist = u[live], term[live], dist[live]
    simple = outer[term] & (kind[term] == 1)
    new_kind[newid[u[simple]]] = 1
    new_partner[newid[u[simple]]] = newid[term[simple]]
    new_pdist[newid[u[simple]]] = dist[simple]
    for p, q, w in zip(newid[u[~simple]].tolist(), newid[term[~simple]].tolist(), dist[~simple].tolist()):
        link(p, q, w)

    # Junctions and outer ports with several corridors.
    for c, g in enumerate(subs):
        b0 = int(base[c])
        for loc, nbrs in g.adj.items():
            p = b0 + loc
            for vloc, w in nbrs.items():
                q = b0 + vloc
                if nxt[q] != DEAD:
                    link(int(newid[p]), int(newid[nxt[q]]), w + int(step[q]))
            yy = int(cross[p])
            if loc < P1 and not outer[p] and yy >= 0:
                if kind[yy] == 2:
                    link(int(newid[p]), int(newid[yy]), 1)
                elif kind[yy] == 1:
                    q = int(partner[yy])
                    if nxt[q] != DEAD:
                        link(int(newid[p]), int(newid[nxt[q]]), 1 + int(pdist[yy]) + int(step[q]))

    # Drop hubs that lead nowhere and splice hubs that sit in the middle of one corridor.
    work = [h for h in adj if h >= P]
    while work:
        h = work.pop()
        if h not in adj or len(adj[h]) > 2:
            continue
        nbrs = adj.pop(h)
        for q in nbrs:
            del adj[q][h]
        if len(nbrs) == 2:
            (p, wp), (q, wq) = nbrs.items()
            link(p, q, wp + wq)
        work.extend(q for q in nbrs if q >= P)

    # Ports left with one corridor go back to the arrays; renumber the hubs.
    for p in [p for p in adj if p < P]:
        if len(adj[p]) <= 1:
            for q, w in adj.pop(p).items():
                new_kind[p], new_partner[p], new_pdist[p] = 1, q, w
        else:
            new_kind[p] = 2
    hubs = sorted(h for h in adj if h >= P)
    renum = {h: P + i for i, h in enumerate(hubs)}
    renum_fn = lambda z: renum.get(z, z)
    adj = {renum_fn(a_): {renum_fn(b_): w for b_, w in nbrs.items()} for a_, nbrs in adj.items()}
    to_hub = (new_kind == 1) & (new_partner >= P)
    new_partner[to_hub] = [renum[z] for z in new_partner[to_hub].tolist()]
    return Block(nb, new_kind, new_partner, new_pdist, off, adj)


def shortest_crossing(g):
    # Fewest steps from any doorway on the left wall to any doorway on the right wall.
    nb, P = g.nb, 4 * g.nb
    best = INF
    seen = {}
    left = np.arange(nb)
    pipes = left[g.kind[left] == 1]
    q, w = g.partner[pipes], g.pdist[pipes]
    on_right = (q >= nb) & (q < 2 * nb)
    if on_right.any():
        best = int(w[on_right].min())
    for p, d in zip(q.tolist(), w.tolist()):
        if p in g.adj and d < seen.get(p, INF):
            seen[p] = d
    for p in left[g.kind[left] == 2].tolist():
        seen[p] = 0
    heap = [(d, p) for p, d in seen.items()]
    heapq.heapify(heap)
    while heap:
        d, p = heapq.heappop(heap)
        if d >= best:
            break
        if d > seen[p]:
            continue
        if nb <= p < 2 * nb:
            best = d
            continue
        for q, w in g.adj[p].items():
            if q in g.adj:
                if d + w < seen.get(q, INF):
                    seen[q] = d + w
                    heapq.heappush(heap, (d + w, q))
            elif nb <= q < 2 * nb:
                best = min(best, d + w)
    return best


def linked_ports(g):
    # {port: {other port: steps}} for every pair of outer doorways joined by a path inside the block.
    P = 4 * g.nb
    out = {}
    for start in np.flatnonzero(g.kind > 0).tolist():
        dist = {start: 0}
        heap = [(0, start)]
        while heap:
            d, p = heapq.heappop(heap)
            if d > dist[p]:
                continue
            if p in g.adj:
                nbrs = g.adj[p].items()
            elif p < P and g.kind[p] == 1:
                nbrs = [(int(g.partner[p]), int(g.pdist[p]))]
            else:
                nbrs = []
            for q, w in nbrs:
                if d + w < dist.get(q, INF):
                    dist[q] = d + w
                    heapq.heappush(heap, (d + w, q))
        ends = {q: d for q, d in dist.items() if q < P and q != start}
        if ends:
            out[start] = ends
    return out


def acts_like_room(rooms):
    # True when every room, after one expansion, links the middle doorways of its outer walls in the
    # same pairs as the room itself, and links no other outer doorway. By induction every block at
    # every depth then acts like a room with four doorways, and only the distances change.
    blocks = {name: room_block(mundane) for name, (_, mundane) in rooms.items()}
    if len({tuple(b.off.ravel()) for b in blocks.values()}) != 1:
        return False
    for name, (diagram, _) in rooms.items():
        n = len(diagram)
        if n % 2 == 0:
            return False
        mid = [s * n + n // 2 for s in range(4)]
        room = {(s, t) for s, ends in linked_ports(blocks[name]).items() for t in ends}
        block = {(s, t) for s, ends in linked_ports(compose(diagram, blocks)).items() for t in ends}
        if block != {(mid[s], mid[t]) for s, t in room}:
            return False
    return True


def door_table(diagram, tables):
    # Steps between the middle doorways of a block, given each room's 4x4 doorway table.
    n = len(diagram)
    c = n // 2
    step = {L: (0, -1, R), R: (0, 1, L), U: (-1, 0, D), D: (1, 0, U)}
    ends = {L: (c, 0, L), R: (c, n - 1, R), U: (0, c, U), D: (n - 1, c, D)}
    table = [[INF] * 4 for _ in range(4)]
    for s, src in ends.items():
        dist = {src: 0}
        heap = [(0, src)]
        while heap:
            d, (i, j, side) = heapq.heappop(heap)
            if d > dist[(i, j, side)]:
                continue
            row = tables[diagram[i][j]][side]
            moves = [((i, j, t), row[t]) for t in range(4) if row[t] < INF]
            di, dj, facing = step[side]
            if 0 <= i + di < n and 0 <= j + dj < n:
                moves.append(((i + di, j + dj, facing), 1))
            for node, w in moves:
                if d + w < dist.get(node, INF):
                    dist[node] = d + w
                    heapq.heappush(heap, (d + w, node))
        for t, dst in ends.items():
            if t != s:
                table[s][t] = dist.get(dst, INF)
    return table


def part1(filename, expansions=EXPANSIONS):
    rooms = parse(filename)
    if acts_like_room(rooms):
        tables = {}
        for name, (_, mundane) in rooms.items():
            table = [[INF] * 4 for _ in range(4)]
            for s, ends in linked_ports(room_block(mundane)).items():
                for t, d in ends.items():
                    table[s][t] = d
            tables[name] = table
        for _ in range(expansions + 1):
            tables = {name: door_table(rooms[name][0], tables) for name in rooms}
        return tables[START][L][R]
    # Otherwise keep every doorway along the block walls, for the room types each level needs.
    need = [{START}]
    for _ in range(expansions + 1):
        need.append({ch for name in need[-1] for row in rooms[name][0] for ch in row})
    blocks = {name: room_block(rooms[name][1]) for name in need[-1]}
    for names in reversed(need[:-1]):
        blocks = {name: compose(rooms[name][0], blocks) for name in names}
    return shortest_crossing(blocks[START])


if __name__ == "__main__":
    assert part1('example', 0) == 40
    assert part1('example') == 19472200
    print(part1('input'))
