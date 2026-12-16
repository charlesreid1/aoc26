# Day 5 part 2 with no imports beyond shape() and press() from solution_bare.py. solve2() runs a
# breadth-first search over the values the screen can show, using only integers and integer lists
# that each fill once, in order, before any code reads them.

from solution_bare import shape, press

SCREEN = 10000  # the screen shows at most four digits, so every value stays below SCREEN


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


def solve2(stream):
    n = stream[0]
    buttons = [0] * (5 * n)
    for k in range(5 * n):
        buttons[k] = stream[1 + k]
    # seen[v] is 1 once some presses reach v, and frontier holds the values the last level reached
    # first, in order. Each level sorts the new values so that every step reads its lists in order.
    seen = [1] + [0] * (SCREEN - 1)
    frontier = [0]
    total = 0
    while len(frontier) > 0:
        reached = []
        for v in frontier:
            for k in range(n):
                w = press(buttons, k, v)
                if w < SCREEN:  # a press past four digits leaves v, which seen already holds
                    if seen[w] == 0:  # the read of seen[w] waits for the test of w
                        reached.append(w)
        reached = merge_sort(reached)
        frontier = []
        last = -1
        for w in reached:
            if w > last:
                frontier.append(w)
                total += w
            last = w
        # The new seen copies the old seen and adds a 1 for each value of the sorted frontier.
        grown = []
        f = 0
        for v in range(SCREEN):
            hit = 0
            if f < len(frontier):
                if frontier[f] == v:
                    hit = 1
            if hit == 1:
                grown.append(1)
                f += 1
            else:
                grown.append(seen[v])
        seen = grown
    return total


if __name__ == "__main__":
    folder = __file__.rsplit('/', 2)[0]
    assert merge_sort([5, 3, 9, 3, 0, 7, 1]) == [0, 1, 3, 3, 5, 7, 9]
    assert solve2(shape(folder + '/example')) == 35332647
    print(solve2(shape(folder + '/input')))
