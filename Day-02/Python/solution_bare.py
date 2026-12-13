# Day 2 part 2 with no imports. shape() turns the program into a list of integers, and solve()
# reads that list in order using only integers.

COLORS = 'roygbv'  # a color's number is its place here: r is 0 to v is 5


def numbers(program):
    # Integers: each color's number in program order, then -1 to end the list.
    out = []
    for ch in program:
        if not ch.isspace():
            assert ch in COLORS, f"unknown color {ch!r}"
            out.append(COLORS.index(ch))
    out.append(-1)
    return out


def shape(path):
    with open(path) as f:
        return numbers(f.read())


def solve(stream):
    # The greedy order is r, v, b, g, y, o. Each color's first move falls short of 6 by its steps back
    # from the previous color, and those shortfalls add up to 6 - k, with k the lowest color number above 0.
    n = 0  # instruction count
    k = 6  # stays 6 when every color is red
    c = stream[0]
    pos = 1
    while c >= 0:
        n += 1
        if 0 < c < k:
            k = c
        c = stream[pos]
        pos += 1
    return 6 * n - 6 + k


if __name__ == "__main__":
    folder = __file__.rsplit('/', 2)[0]
    assert solve(numbers('')) == 0
    assert solve(numbers('rybryb')) == 32
    assert solve(numbers('vrvbvg')) == 33
    assert solve(numbers('groovyyoyo')) == 55
    assert solve(numbers('roygbvroygbvroygbv')) == 103
    print(solve(shape(folder + '/input')))
