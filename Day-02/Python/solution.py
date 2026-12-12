from pathlib import Path

COLORS = 'roygbv'  # waypoint colors in the order they repeat; the robot starts on red

def read_program(filename):
    with open(Path(__file__).resolve().parent.parent / filename) as f:
        program = ''.join(f.read().split())
    bad = set(program) - set(COLORS)
    assert not bad, f"unknown colors {sorted(bad)} in {filename}"
    return program

def distance(program):
    total = 0
    here = 0  # index in COLORS of the robot's current waypoint
    for c in program:
        there = COLORS.index(c)
        # The next waypoint of a color is 1 to 6 steps ahead, 6 when it matches the current color.
        total += (there - here - 1) % len(COLORS) + 1
        here = there
    return total

def part1(filename):
    return distance(read_program(filename))

if __name__ == "__main__":
    assert distance('roygbv') == 11
    assert distance('vbgyor') == 30
    assert distance('vvvvvv') == 35
    assert part1('example') == 16
    print(part1('input'))
