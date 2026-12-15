# Day 4 part 2 with no imports beyond shape() and solve() from solution_bare.py. solve2() joins the
# barcodes of the shape() stream into one barcode and runs the loop of solve() on that barcode.

from solution_bare import shape, solve


def solve2(stream):
    count = stream[0]
    pos = 1
    cells = []
    for _ in range(count):
        length = stream[pos]
        pos += 1
        for k in range(length):
            cells.append(stream[pos])
            pos += 1
    assert cells, "the document has no cells"
    return solve([1, len(cells)] + cells)


if __name__ == "__main__":
    folder = __file__.rsplit('/', 2)[0]
    assert solve2(shape(folder + '/example2')) == 16
    print(solve2(shape(folder + '/input')))
