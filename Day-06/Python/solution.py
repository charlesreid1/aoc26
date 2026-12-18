from collections import defaultdict, deque
from math import isqrt
from pathlib import Path

def read_wires(filename):
    wires = defaultdict(set)
    with open(Path(__file__).resolve().parent.parent / filename) as f:
        for line in f:
            light, others = line.strip().split('-')
            for other in others.split(','):
                wires[int(light)].add(int(other))
                wires[int(other)].add(int(light))
    return wires

def distances(wires, start):
    dist = {start: 0}
    queue = deque([start])
    while queue:
        light = queue.popleft()
        for other in wires[light]:
            if other not in dist:
                dist[other] = dist[light] + 1
                queue.append(other)
    return dist

def side_and_corners(wires):
    n = isqrt(len(wires))
    assert n * n == len(wires), f"{len(wires)} lights make no square grid"
    corners = [light for light, others in wires.items() if len(others) == 2]
    assert len(corners) == 4, f"found {len(corners)} corner lights, expected 4"
    return n, corners

def middle(wires):
    n, corners = side_and_corners(wires)
    assert n % 2, f"a {n}x{n} grid has no middle light"
    from_corners = [distances(wires, c) for c in corners]
    # Wire distance on a grid is row steps plus column steps, so only the middle light is n - 1 from all four corners.
    return next(light for light in wires if all(d[light] == n - 1 for d in from_corners))

def part1(filename):
    return middle(read_wires(filename))

if __name__ == "__main__":
    wires = read_wires('example')
    assert sorted(wires[6]) == [1, 5, 8, 9] and sorted(wires[4]) == [1, 9]
    assert sorted(distances(wires, 4).items()) == [(1, 1), (2, 2), (3, 2), (4, 0), (5, 3), (6, 2), (7, 4), (8, 3), (9, 1)]
    assert part1('example') == 6
    print(part1('input'))
