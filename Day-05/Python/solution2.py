from solution import make_button, read_buttons, reachable

LIMIT = 9999  # the screen shows at most four digits

def capped(push):
    # A press that would need a fifth digit does nothing.
    return lambda v: w if (w := push(v)) <= LIMIT else v

def part2(filename):
    buttons = [capped(push) for push in read_buttons(filename)]
    # The screen has LIMIT + 1 possible values, so the search runs out of new values within LIMIT + 1 presses.
    return sum(reachable(buttons, LIMIT + 1))

if __name__ == "__main__":
    double = capped(make_button('*2'))
    assert double(4096) == 8192 and double(8192) == 8192
    assert part2('example') == 35332647
    print(part2('input'))
