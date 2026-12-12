from solution import COLORS, read_program, distance

def rearrange(program):
    # The greedy pick uses up every instruction of the current color, then steps back to the previous color in COLORS.
    return ''.join(sorted(program, key=lambda c: -COLORS.index(c) % len(COLORS)))

def part2(filename):
    return distance(rearrange(read_program(filename)))

if __name__ == "__main__":
    assert rearrange('rybryb') == 'rrbbyy'
    assert distance(rearrange('rybryb')) == 32
    assert rearrange('vrvbvg') == 'rvvvbg'
    assert distance(rearrange('vrvbvg')) == 33
    assert distance(rearrange('groovyyoyo')) == 55
    assert distance(rearrange('roygbvroygbvroygbv')) == 103
    print(part2('input'))
