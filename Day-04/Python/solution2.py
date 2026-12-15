from solution import read_barcodes, fewest_instructions

def part2(filename):
    # The document is one barcode broken across lines.
    return fewest_instructions(''.join(read_barcodes(filename)))

if __name__ == "__main__":
    assert part2('example2') == 16
    print(part2('input'))
