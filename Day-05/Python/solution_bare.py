# Day 5 part 1 with no imports. shape() turns the button list into a list of integers, and solve()
# reads that list in order using only integers and integer lists that each fill once, in order, before
# any code reads them.

APPEND, MULTIPLY, DIVIDE, REPLACE, OCT, BKSP = 0, 1, 2, 3, 4, 5


def number(text):
    assert text.isdigit(), f"button label has {text!r} where a number belongs"
    return int(text)


def shape(path):
    # Integers: button count, then for each button its kind, A, 10^(digits of A), B, 10^(digits of B).
    with open(path) as f:
        labels = f.read().replace('[', ' ').replace(']', ' ').split()
    out = [len(labels)]
    for label in labels:
        if label == 'oct':
            out += [OCT, 0, 1, 0, 1]
        elif label == 'bksp':
            out += [BKSP, 0, 1, 0, 1]
        elif label[0] == '*':
            out += [MULTIPLY, number(label[1:]), 1, 0, 1]
        elif label[0] == '/':
            out += [DIVIDE, number(label[1:]), 1, 0, 1]
        elif '->' in label:
            a, b = label.split('->')
            out += [REPLACE, number(a), 10 ** len(a), number(b), 10 ** len(b)]
        else:
            out += [APPEND, number(label), 10 ** len(label), 0, 1]
    return out


def press(buttons, k, v):
    kind = buttons[5 * k]
    a = buttons[5 * k + 1]
    pa = buttons[5 * k + 2]
    if kind == APPEND:
        return v * pa + a  # 0 * pa + a is a, so a display of 0 shows A alone
    if kind == MULTIPLY:
        return v * a
    if kind == DIVIDE:
        return v // a
    if kind == BKSP:
        return v // 10
    if kind == OCT:
        out = 0
        place = 1
        while v > 0:
            out += (v - v // 8 * 8) * place
            place *= 10
            v //= 8
        return out
    # REPLACE walks the digits of v from the left and writes B wherever the next digits spell A.
    b = buttons[5 * k + 3]
    pb = buttons[5 * k + 4]
    p = 10  # 10^(digits of v not yet walked); a display of 0 has one digit
    while p <= v:
        p *= 10
    out = 0
    while p > 1:
        match = 0  # the test of v // (p // pa) waits for p >= pa, so it never divides by 0
        if p >= pa:
            if v // (p // pa) == a:
                match = 1
        if match == 1:
            out = out * pb + b
            v -= a * (p // pa)
            p //= pa
        else:
            d = v // (p // 10)
            out = out * 10 + d
            v -= d * (p // 10)
            p //= 10
    return out


def first_copies(values):
    # Each value counts once, at its first place in values; the search stops at y = x at the latest.
    out = []
    for x in range(len(values)):
        y = 0
        while values[y] != values[x]:
            y += 1
        if y == x:
            out.append(values[x])
    return out


def solve(stream):
    n = stream[0]
    # Button n is [*1], which leaves the display alone, so each level keeps every value of the last level.
    buttons = [0] * (5 * n + 5)
    for k in range(5 * n):
        buttons[k] = stream[1 + k]
    buttons[5 * n] = MULTIPLY
    buttons[5 * n + 1] = 1
    seen = [0]
    for _ in range(3):
        values = []
        for v in seen:
            for k in range(n + 1):
                values.append(press(buttons, k, v))
        seen = first_copies(values)
    total = 0
    for v in seen:
        total += v
    return total


if __name__ == "__main__":
    folder = __file__.rsplit('/', 2)[0]
    assert press([REPLACE, 1, 10, 8, 10], 0, 101) == 808
    assert press([REPLACE, 0, 10, 8, 10], 0, 0) == 8
    assert press([REPLACE, 11, 100, 2, 10], 0, 111) == 21  # [11->2] on 111 reads left to right
    assert press([OCT, 0, 1, 0, 1], 0, 123) == 173
    assert press([APPEND, 3, 10, 0, 1], 0, 3) == 33
    assert solve(shape(folder + '/example')) == 4268
    print(solve(shape(folder + '/input')))
