from pathlib import Path

ITEM = 2026  # item number of the official North Pole hard copy of pi

def parse(filename):
    # Each line is "acc = acc + X" or "acc = X - acc", optionally followed by "if acc < Y" or "if acc > Y".
    program = []
    with open(Path(__file__).resolve().parent.parent / filename) as f:
        for line in f:
            words = line.split()
            if not words:
                continue
            assert len(words) in (5, 9) and words[:2] == ['acc', '='], f"bad line: {line!r}"
            if words[2] == 'acc':
                sign, constant = 1, int(words[4])   # acc = acc + X
            else:
                sign, constant = -1, int(words[2])  # acc = X - acc
            if len(words) == 9:
                test, threshold = words[7], int(words[8])
            else:
                test, threshold = '', 0             # no condition: always runs
            program.append((sign, constant, test, threshold))
    return program

def run(program, acc):
    for sign, constant, test, threshold in program:
        if test == '' or (test == '<' and acc < threshold) or (test == '>' and acc > threshold):
            acc = sign * acc + constant
    return acc

INF = float('inf')

def merge(intervals):
    # Sum overlapping (lo, hi, n) intervals into sorted disjoint intervals, dropping zero counts.
    deltas = {}
    for lo, hi, n in intervals:
        deltas[lo] = deltas.get(lo, 0) + n
        deltas[hi + 1] = deltas.get(hi + 1, 0) - n
    merged, total = [], 0
    points = sorted(deltas)
    for start, end in zip(points, points[1:]):
        total += deltas[start]
        if not total:
            continue
        if merged and merged[-1][2] == total and merged[-1][1] == start - 1:
            merged[-1] = (merged[-1][0], end - 1, total)
        else:
            merged.append((start, end - 1, total))
    return merged

def count_inputs(program, target):
    # counts holds (lo, hi, n): every acc value in lo..hi is reached from exactly n starting values.
    counts = [(-INF, INF, 1)]
    for sign, constant, test, threshold in program:
        pieces = []
        for lo, hi, n in counts:
            if test == '<':
                runs, skips = (lo, min(hi, threshold - 1)), (max(lo, threshold), hi)
            elif test == '>':
                runs, skips = (max(lo, threshold + 1), hi), (lo, min(hi, threshold))
            else:
                runs, skips = (lo, hi), (1, 0)
            if runs[0] <= runs[1]:
                a, b = sign * runs[0] + constant, sign * runs[1] + constant
                pieces.append((min(a, b), max(a, b), n))
            if skips[0] <= skips[1]:
                pieces.append((skips[0], skips[1], n))
        counts = merge(pieces)
    return next((n for lo, hi, n in counts if lo <= target <= hi), 0)

def part1(filename):
    return run(parse(filename), ITEM)

def part2(filename):
    return count_inputs(parse(filename), ITEM)

if __name__ == "__main__":
    assert part1('example') == 3545
    assert part2('example') == 40
    print(part1('input'))
    print(part2('input'))
