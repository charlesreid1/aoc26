from solution import read_maps

def count_squares(rows):
    trees = [(r, c) for r, row in enumerate(rows) for c, x in enumerate(row) if x == '#']
    tree_set = set(trees)
    total = 0
    for i, (r1, c1) in enumerate(trees):
        for r2, c2 in trees[i + 1:]:
            dr, dc = r2 - r1, c2 - c1
            # Exactly one edge of each square, turned a quarter turn at a time, points right and not up (dc > 0, dr >= 0).
            if dc > 0 and (r1 + dc, c1 - dr) in tree_set and (r2 + dc, c2 - dr) in tree_set:
                total += 1
    return total

def part2(filename):
    return sum(count_squares(m) for m in read_maps(filename))

if __name__ == "__main__":
    assert [count_squares(m) for m in read_maps('example2')] == [1, 1, 1, 1, 6, 6, 5, 196]
    print(part2('input'))
