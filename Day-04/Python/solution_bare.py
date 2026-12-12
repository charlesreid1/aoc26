# Day 4 part 1 with no imports. shape() turns the barcode list into a list of integers, and solve()
# reads that list in order using only integers and one fixed-size integer list per barcode.

SYMBOLS = '?roygbv'  # a barcode cell's number is its place here: ? is 0, red to violet are 1 to 6


def shape(path):
    # Integers: barcode count, then for each barcode its length and then its cells.
    with open(path) as f:
        barcodes = f.read().split()
    out = [len(barcodes)]
    for barcode in barcodes:
        out.append(len(barcode))
        for ch in barcode:
            assert ch in SYMBOLS, f"unknown character {ch!r} in {path}"
            out.append(SYMBOLS.index(ch))
    return out


def solve(stream):
    count = stream[0]
    pos = 1
    total = 0
    for _ in range(count):
        length = stream[pos]
        pos += 1
        code = [0] * length  # written once in order, then only read
        for k in range(length):
            code[k] = stream[pos]
            pos += 1
        # A single loop steps through every class (positions start, start + n, ...) of every n in turn;
        # n instructions work once all n classes pass, and n = length always works.
        n = 1
        start = 0
        i = 0
        seen = 0  # the known color in the class so far, or 0 before the class shows one
        while start < n:
            c = code[i]
            # c * seen * (seen - c) is 0 exactly when c or seen is unknown or the two colors match.
            if c * seen * seen == seen * c * c:
                if c > seen:
                    seen = c
                i += n
                if i >= length:
                    start += 1
                    i = start
                    seen = 0
            else:
                n += 1
                start = 0
                i = 0
                seen = 0
        total += n
    return total


if __name__ == "__main__":
    folder = __file__.rsplit('/', 2)[0]
    assert solve([1, 3, 0, 1, 6]) == 2  # ?rv
    assert solve(shape(folder + '/example')) == 16
    print(solve(shape(folder + '/input')))
