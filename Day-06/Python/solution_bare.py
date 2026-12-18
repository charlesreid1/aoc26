# Day 6 part 1 with no imports. shape() turns the wire list into a list of integers, and solve()
# reads that list in order using only integers and integer lists that each fill once, in order, before
# any code reads them.

K = 4096  # light IDs stay below K, so the key a * K + b orders wires by light a, then by light b


def shape(path):
    # Integers: wire count, then each wire's two light IDs.
    out = [0]
    wires = [0] * K
    with open(path) as f:
        for line in f.read().split():
            light, _, others = line.partition('-')
            for other in others.split(','):
                for text in (light, other):
                    assert text.isdigit() and 0 < int(text) < K, f"{text!r} in {line!r} is no light ID from 1 to {K - 1}"
                    wires[int(text)] += 1
                out += [int(light), int(other)]
    assert max(wires) <= 4, f"light {wires.index(max(wires))} has {max(wires)} wires"
    out[0] = (len(out) - 1) // 2
    return out


def merge_sort(values):
    # Each pass merges neighboring sorted runs of width w into a new list, then doubles w.
    n = len(values)
    w = 1
    while w < n:
        out = []
        lo = 0
        while lo < n:
            mid = min(lo + w, n)
            hi = min(lo + 2 * w, n)
            i = lo
            j = mid
            for _ in range(hi - lo):
                take = 0  # 1 takes values[i]; each read waits for its index test
                if i < mid:
                    take = 1
                    if j < hi:
                        if values[j] < values[i]:
                            take = 0
                if take == 1:
                    out.append(values[i])
                    i += 1
                else:
                    out.append(values[j])
                    j += 1
            lo = hi
        values = out
        w *= 2
    return values


def adjacency(stream):
    # adj holds 4 entries per light ID from 0 up: the light's neighbors in increasing order, then zeros.
    keys = []
    for k in range(stream[0]):
        a = stream[1 + 2 * k]
        b = stream[2 + 2 * k]
        keys.append(a * K + b)
        keys.append(b * K + a)
    keys.append(K * K)  # sorts last and stops the walk below, so no read runs past the end
    keys = merge_sort(keys)
    adj = []
    corner = 0
    light = 0
    p = 0
    while keys[p] < K * K:
        wires = 0
        for _ in range(4):
            if keys[p] < (light + 1) * K:
                adj.append(keys[p] - light * K)
                p += 1
                wires += 1
            else:
                adj.append(0)
        if wires == 2:
            corner = light
        light += 1
    return adj, corner


def first_row(adj, corner):
    # Row 0 runs along the edge from the corner: the next light is the sum of the current light's
    # neighbors with fewer than 4 wires, minus the light before. A zero entry reads adj[3], which is 0.
    row = [0, corner]  # each row has a 0 at both ends
    n = 1
    q = adj[4 * corner]  # the corner's first neighbor goes down column 0, so row 0 takes the other neighbor
    p = corner
    while True:
        t = 0
        for k in range(4):
            y = adj[4 * p + k]
            if adj[4 * y + 3] == 0:
                t += y
        q, p = p, t - q
        row.append(p)
        n += 1
        if adj[4 * p + 2] == 0:  # p has 2 wires: the corner that ends row 0
            break
    row.append(0)
    return row, n


def next_row(adj, above, row, n):
    # The light below row[c] is the sum of row[c]'s neighbors minus the lights above, left and right.
    out = [0]
    for c in range(1, n + 1):
        x = row[c]
        s = adj[4 * x] + adj[4 * x + 1] + adj[4 * x + 2] + adj[4 * x + 3]
        out.append(s - above[c] - row[c - 1] - row[c + 1])
    out.append(0)
    return out


def solve(stream):
    adj, corner = adjacency(stream)
    row, n = first_row(adj, corner)
    above = [0] * (n + 2)  # row -1 has no lights
    for _ in range(n // 2):
        above, row = row, next_row(adj, above, row, n)
    return row[n // 2 + 1]


if __name__ == "__main__":
    folder = __file__.rsplit('/', 2)[0]
    adj, corner = adjacency(shape(folder + '/example'))
    assert adj[24:28] == [1, 5, 8, 9] and adj[16:20] == [1, 9, 0, 0] and corner == 7
    assert first_row(adj, corner) == ([0, 7, 8, 3, 0], 3)
    assert next_row(adj, [0] * 5, [0, 7, 8, 3, 0], 3) == [0, 5, 6, 1, 0]
    assert solve(shape(folder + '/example')) == 6
    print(solve(shape(folder + '/input')))
