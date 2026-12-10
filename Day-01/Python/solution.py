from pathlib import Path

def part1(filename):
    counts = {}
    with open(Path(__file__).resolve().parent.parent / filename) as f:
        for line in f:
            line = line.strip()
            if line:
                counts[int(line)] = counts.get(int(line), 0) + 1

    ranked = sorted(counts, key=counts.get, reverse=True)
    a, b, c = ranked[:3]
    # A tie for third place makes "the three most common IDs" ambiguous.
    if len(ranked) > 3 and counts[ranked[3]] == counts[c]:
        print(f"Warning: tie for third place in {filename}")
    return a * b * c

if __name__ == "__main__":
    assert part1('example') == 186276
    print(part1('input'))
