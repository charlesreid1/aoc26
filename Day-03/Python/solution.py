from pathlib import Path

def read_maps(filename):
    with open(Path(__file__).resolve().parent.parent / filename) as f:
        blocks = f.read().strip().split('\n\n')
    maps = [block.split() for block in blocks]
    for m in maps:
        bad = set(''.join(m)) - set('#.')
        assert not bad, f"unknown cells {sorted(bad)} in {filename}"
    return maps

def count_squares(rows):
    trees = {(r, c) for r, row in enumerate(rows) for c, x in enumerate(row) if x == '#'}
    total = 0
    for r, row in enumerate(rows):
        cols = [c for c, x in enumerate(row) if x == '#']
        # Each pair of trees on one row is the top edge of at most one square, found one side length below.
        for i, c1 in enumerate(cols):
            for c2 in cols[i + 1:]:
                d = c2 - c1
                if (r + d, c1) in trees and (r + d, c2) in trees:
                    total += 1
    return total

def part1(filename):
    return sum(count_squares(m) for m in read_maps(filename))

if __name__ == "__main__":
    assert [count_squares(m) for m in read_maps('example')] == [1, 1, 1, 1, 2, 2, 2, 2, 5, 30]
    assert part1('example') == 47
    print(part1('input'))
