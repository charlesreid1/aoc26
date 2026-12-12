from pathlib import Path

COLORS = 'roygbv'
UNKNOWN = '?'

def read_barcodes(filename):
    with open(Path(__file__).resolve().parent.parent / filename) as f:
        barcodes = f.read().split()
    bad = set(''.join(barcodes)) - set(COLORS + UNKNOWN)
    assert not bad, f"unknown characters {sorted(bad)} in {filename}"
    return barcodes

def fits(barcode, n):
    # n instructions print the barcode when each run of every n-th position shows at most one known color.
    return all(len(set(barcode[start::n]) - {UNKNOWN}) <= 1 for start in range(n))

def fewest_instructions(barcode):
    return next(n for n in range(1, len(barcode) + 1) if fits(barcode, n))

def part1(filename):
    return sum(fewest_instructions(b) for b in read_barcodes(filename))

if __name__ == "__main__":
    assert [fewest_instructions(b) for b in read_barcodes('example')] == [3, 2, 5, 4, 1, 1]
    assert part1('example') == 16
    print(part1('input'))
