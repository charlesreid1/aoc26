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

def part1(filename):
    return run(parse(filename), ITEM)

if __name__ == "__main__":
    assert part1('example') == 3545
    print(part1('input'))
