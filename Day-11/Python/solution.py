ITEM = 2026  # item number of the official North Pole hard copy of pi

def shape(filename):
    # Turns each line into four numbers (sign, add, side, limit) that mean
    # "acc = sign * acc + add if side * acc < limit". A single 0 ends the list.
    numbers = []
    with open('../' + filename) as f:
        for line in f:
            words = line.split()
            if not words:
                continue
            assert len(words) in (5, 9) and words[:2] == ['acc', '='], f"bad line: {line!r}"
            if words[2] == 'acc':
                numbers += [1, int(words[4])]    # acc = acc + X
            else:
                numbers += [-1, int(words[2])]   # acc = X - acc
            if len(words) == 5:
                numbers += [0, 1]                # no condition: 0 < 1 always holds
            elif words[7] == '<':
                numbers += [1, int(words[8])]    # if acc < Y
            else:
                assert words[7] == '>', f"bad line: {line!r}"
                numbers += [-1, -int(words[8])]  # if acc > Y, as -acc < -Y
    numbers.append(0)
    return numbers

def part1(filename):
    read = iter(shape(filename))
    acc = ITEM
    sign = next(read)
    while sign != 0:
        add = next(read)
        side = next(read)
        limit = next(read)
        if side * acc < limit:
            acc = sign * acc + add
        sign = next(read)
    return acc

def turn(ring, size, sign, add, side, limit):
    # Applies one instruction to every step in the ring: each pair p, d comes off the top and goes
    # back on the bottom. Returns how many starting values reach the acc just left of the cut.
    shift = add + (1 - sign) // 2  # a mirrored step lands one place higher
    balance = 0                    # d of the steps that move, minus d of the steps that stay
    k = size
    while k > 0:
        p = ring.pop(0)
        d = ring.pop(0)
        if side * p < limit:
            balance += d
            p = sign * p + shift
            d = sign * d
        else:
            balance -= d
        ring.append(p)
        ring.append(d)
        k -= 1
    return 1 + side * balance // 2

def part2(filename):
    # A step p, d in the ring says that d more starting values reach acc = p than reach acc = p - 1.
    # The far left and the far right always hold 2 starting values per acc between them, so
    # the count at acc is 1 + (sum of d for p <= acc, minus sum of d for p > acc) / 2.
    read = iter(shape(filename))
    ring = []
    size = 0  # steps in the ring
    sign = next(read)
    while sign != 0:
        add = next(read)
        side = next(read)
        limit = next(read)
        count = turn(ring, size, sign, add, side, limit)
        if side != 0:
            cut = side * limit + (1 - side) // 2  # lowest acc right of the cut
            ring.append(cut)                      # edge of the values that stay
            ring.append(side * count)
            ring.append(sign * cut + add + (1 - sign) // 2)  # edge of the values that move
            ring.append(-sign * side * count)
            size += 2
        sign = next(read)
    return turn(ring, size, 1, 0, 1, ITEM + 1)

if __name__ == "__main__":
    assert part1('example') == 3545
    assert part2('example') == 40
    print(part1('input'))
    print(part2('input'))
