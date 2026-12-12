COLORS = 'roygbv'  # waypoint p has color COLORS[p % 6]; the robot starts on waypoint 0, red

def numbers(program):
    # Runs outside stones. Turns each color into its place in COLORS (r = 0 to v = 5). A -1 ends the list.
    out = []
    for ch in program:
        if not ch.isspace():
            assert ch in COLORS, f"unknown color {ch!r}"
            out.append(COLORS.index(ch))
    out.append(-1)
    return out

def shape(filename):
    with open('../' + filename) as f:
        return numbers(f.read())

def solve(stream):
    # The next waypoint of color c after waypoint p is c + 6 * ((p + 6 - c) // 6). p + 6 - c is never
    # negative, so the floor division gives the same result as stones' division, which truncates toward zero.
    read = iter(stream)
    p = 0  # the robot's waypoint, which is also the distance traveled so far
    c = next(read)
    while c >= 0:
        p = c + 6 * ((p + 6 - c) // 6)
        c = next(read)
    return p

if __name__ == "__main__":
    assert solve(numbers('roygbv')) == 11
    assert solve(numbers('vbgyor')) == 30
    assert solve(numbers('vvvvvv')) == 35
    assert solve(shape('example')) == 16
    print(solve(shape('input')))
