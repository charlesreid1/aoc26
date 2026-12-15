import re
from pathlib import Path

def make_button(label):
    if label == 'oct':
        return lambda v: int(format(v, 'o'))
    if label == 'bksp':
        return lambda v: v // 10
    if m := re.fullmatch(r'\*(\d+)', label):
        a = int(m[1])
        return lambda v: v * a
    if m := re.fullmatch(r'/(\d+)', label):
        a = int(m[1])
        assert a, "button [/0] divides by zero"
        return lambda v: v // a
    if m := re.fullmatch(r'(\d+)->(\d+)', label):
        a, b = m[1], m[2]
        return lambda v: int(str(v).replace(a, b))
    if re.fullmatch(r'\d+', label):
        # int() drops the leading 0, so appending to a 0 display shows A alone.
        return lambda v: int(str(v) + label)
    raise ValueError(f"unknown button [{label}]")

def read_buttons(filename):
    with open(Path(__file__).resolve().parent.parent / filename) as f:
        return [make_button(label) for label in re.findall(r'\[([^\]]*)\]', f.read())]

def reachable(buttons, presses):
    # Breadth-first: a value first seen after k presses needs no second visit, since its next values are already within k + 1.
    seen = frontier = {0}
    for _ in range(presses):
        frontier = {push(v) for v in frontier for push in buttons} - seen
        seen = seen | frontier
    return seen

def part1(filename):
    return sum(reachable(read_buttons(filename), 3))

def presses(labels, v=0):
    for label in labels:
        v = make_button(label)(v)
    return v

if __name__ == "__main__":
    assert presses(['3']) == 3 and presses(['3', '3']) == 33
    assert presses(['*11']) == 0 and presses(['*11'], 123) == 1353
    assert presses(['/7'], 118) == 16 and presses(['/7', '/7'], 118) == 2
    assert presses(['1->8'], 101) == 808 and presses(['0->8']) == 8
    assert presses(['oct'], 123) == 173 and presses(['oct', 'oct'], 123) == 255
    assert presses(['bksp'], 26) == 2 and presses(['bksp'] * 3, 26) == 0
    assert sorted(reachable(read_buttons('example'), 3)) == [
        0, 1, 2, 4, 5, 8, 9, 11, 13, 36, 40, 49, 81, 89, 99, 119, 121, 143, 729, 819, 891, 999]
    assert part1('example') == 4268
    print(part1('input'))
