from fractions import Fraction
from solution import distances, read_wires, side_and_corners

PLACED = {1: (47, 30), 2: (29, 59), 3: (56, 35)}

def grid_coords(wires):
    n, corners = side_and_corners(wires)
    a = corners[0]
    from_a = distances(wires, a)
    b = next(c for c in corners if from_a[c] == n - 1)
    from_b = distances(wires, b)
    # With corner a at row 0, column 0 and corner b at row 0, column n - 1, the distances to a and b give each row and column.
    return {light: ((from_a[light] + from_b[light] - (n - 1)) // 2, (from_a[light] - from_b[light] + (n - 1)) // 2)
            for light in wires}

def cross(u, v):
    return u[0] * v[1] - u[1] * v[0]

def placer(wires, placed):
    grid = grid_coords(wires)
    (g1, p1), (g2, p2), (g3, p3) = [(grid[light], placed[light]) for light in sorted(placed)]
    u, v = (g2[0] - g1[0], g2[1] - g1[1]), (g3[0] - g1[0], g3[1] - g1[1])
    det = cross(u, v)
    assert det, f"lights {sorted(placed)} sit on one grid line, so they fix no orientation"

    def offset(d):
        # Write d as s*u + t*v, then take the same s and t of the placed offsets.
        s, t = Fraction(cross(d, v), det), Fraction(cross(u, d), det)
        return tuple(s * (b2 - b1) + t * (b3 - b1) for b1, b2, b3 in zip(p1, p2, p3))

    (cx, cy), (rx, ry) = offset((0, 1)), offset((1, 0))
    square = cx * rx + cy * ry == 0 and cx * cx + cy * cy == rx * rx + ry * ry != 0
    assert square, f"placing lights at {placed} turns the grid squares into other shapes"

    def place(light):
        d = offset((grid[light][0] - g1[0], grid[light][1] - g1[1]))
        return tuple(b1 + x for b1, x in zip(p1, d))
    return place

def show(point):
    return ','.join(str(x.numerator) if x.denominator == 1 else str(x) for x in point)

def part2(filename, placed=PLACED, light=2026):
    return show(placer(read_wires(filename), placed)(light))

if __name__ == "__main__":
    example_placed = {1: (11, 20), 2: (10, 22), 3: (12, 20)}
    place = placer(read_wires('example'), example_placed)
    assert all(place(k) == p for k, p in example_placed.items())
    assert [show(place(k)) for k in (4, 9, 2, 6, 7)] == ['10,20', '10,21', '10,22', '11,21', '12,22']
    assert part2('example', example_placed, 7) == '12,22'
    place = placer(read_wires('input'), PLACED)
    assert all(place(k) == p for k, p in PLACED.items())
    print(show(place(2026)))
