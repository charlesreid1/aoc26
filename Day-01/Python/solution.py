from pathlib import Path

IDS = 1000     # IDs 0..999, one counter each
SHIFT = 1024   # a key packs count * SHIFT + ID, so one comparison orders by count, then ID
MAX = 4096     # counts stay below MAX, so MAX - count flips the order for part 2

def read_counts(filename):
    counts = [0] * IDS
    with open(Path(__file__).resolve().parent.parent / filename) as f:
        for line in f:
            if line.strip():
                x = int(line)
                assert 0 <= x < IDS, f"ID {x} out of range"
                counts[x] += 1
                assert counts[x] < MAX, f"ID {x} appears too often"
    return counts

def product_of_three(filename, most_common):
    counts = read_counts(filename)
    a = b = c = d = -1  # best four keys so far, a best; -1 is empty
    for x in range(IDS):
        if counts[x] == 0:
            continue
        n = counts[x] if most_common else MAX - counts[x]
        y = n * SHIFT + x
        # Insert y into a >= b >= c >= d with compare-and-swaps.
        if y > d: d = y
        if d > c: c, d = d, c
        if c > b: b, c = c, b
        if b > a: a, b = b, a
    assert c >= 0, "need at least three distinct IDs"
    # A tie for third place makes "the three most (or least) common IDs" ambiguous.
    if d >= 0 and c // SHIFT == d // SHIFT:
        print(f"Warning: tie for third place in {filename}")
    return (a % SHIFT) * (b % SHIFT) * (c % SHIFT)

def part1(filename):
    return product_of_three(filename, most_common=True)

def part2(filename):
    return product_of_three(filename, most_common=False)

if __name__ == "__main__":
    assert part1('example') == 186276
    print(part1('input'))
    assert part2('example') == 193050
    print(part2('input'))
