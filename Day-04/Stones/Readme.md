# Day 4 in Stones

`solution.stn` solves Day 4 in [stones](https://github.com/zphixon/stones), an esoteric language
whose commands move colored stones around a 12 by 6 field. `solution_comments.stn` is the same
program with a comment on each line. `gen.py` writes both `.stn` files from the helpers in
`stones/stones_lib.py`; edit `gen.py`, then run `gen.py` to regenerate both files.
[`stones/Readme.md`](../../stones/Readme.md) covers building the interpreter, the debugging flags,
and the patterns the helpers implement.

The program runs the loop of [`Day-04/Python/solution_bare.py`](../Python/solution_bare.py). For
each barcode it tries n = 1, 2, 3 and so on, and for each n it walks the classes of positions
start, start + n, start + 2n, ..., keeping seen, the known color of the class so far. The first n
whose classes all pass is the barcode's fewest instructions, and the program prints the sum.

## Input numbers

Stones reads one integer per line, so `shape.py` prints the numbers that `shape()` in
`solution_bare.py` gives: the barcode count, then for each barcode its length L and its L cells,
`?` as 0 and `r`, `o`, `y`, `g`, `b`, `v` as 1 to 6. `shape()` stops with an error on any other
character. The counts tell the program how many numbers to read, so the numbers need no end marker,
and a count of 0 prints 0.

## Array A

The program builds one array A per barcode while it reads the barcode's cells:

- **A[0]:** 1.
- **Color table, A[1] to A[49]:** the number S = 7 * seen + 1 stands for seen, and A[S + c] is the
  S after cell c: 7 * max(seen, c) + 1 when c passes the color test of `solution_bare.py`
  (`c * seen * seen == seen * c * c`), and 0 when c clashes with seen. `gen.py` computes the 49
  entries with that test, so one read of A does the test and the update of seen.
- **Cells, A[50] to A[49 + L]:** the barcode's cells.
- **Padding, A[50 + L] to A[49 + 2L]:** L cells of 8. A step from the last cell of a class lands
  at most n cells past the end, and n never passes L, so every read stays inside A.

## Scan

The stack holds n, start, I (the index in A of the current cell), S, A and c = A[I]. Each pass of
the scan loop reads v = A[S + c], then:

1. **Cell fits the class (v above 0):** S = v, I += n and c = A[I]. When c is 8, I has passed the
   last cell, and the class ends: start += 1, I = 50 + start, S = 1 and c = A[I]. The scan goes on
   while start < n.
2. **Clash (v = 0):** n += 1, start = 0, I = 50, S = 1 and c = A[50].

Each pass reads the cell for the next pass, so the end of a class shows up in the same pass as the
`i >= length` test of `solution_bare.py`, and the program runs one pass per pass of the Python
loop. After the scan, the program adds n to the total T and drops A. After the last barcode it
prints T.

## Stone lanes

The stones keep the columns of Days 3 and 12: blue in 0, red in 1, yellow in 2 and 3, orange in 4
to 6, purple in 7 to 10 and green in 11.

- **Orange:** a read of A moves orange one column east and `<` moves orange two columns west. A
  pass reads v, tests `0 < v` and reads the next cell, so orange steps from column 5 to 6, 4 and
  back to 5. A class end reads A[0] = 1 as the new S, tests `start < n` with `<`, then reads the
  first cell of the next class, and a clash reads only A[50]. Finishing A moves orange from column
  5 to 4, and the first read of c brings orange back to 5.
- **Yellow:** every `-` inside a loop has a `/ 1` after it, so yellow stays in columns 2 and 3.
- **Purple:** each barcode runs three nudged loops, the copy of the cells, the padding and the
  scan, with an east shift after each of the first two, so the barcode loop needs no nudge and
  purple stays in columns 7 to 10.
- **Array drop:** `9 ==` compares A with 9 and leaves the bool `false`, and a bool drop removes the
  bool, so no array from an earlier barcode stays on the stack.

## Generating the solution

From this folder:

```
python3 gen.py
stones -v solution.stn
```

`gen.py` stops with an error if a comment contains a stones keyword, if red, green or blue could
move sideways inside an `if` or loop, if yellow or orange could leave its lane there, or if the
stack names at the end of a branch or loop body differ from the names at its start.

## Running

Run from this folder:

```
python3 shape.py ../example | stones solution.stn
python3 shape.py ../input | stones solution.stn
```

On the example the program prints 16 after 9,641 commands. A pass that stays in its class runs 56
commands, a pass that ends a class runs 139, and a pass with a clash runs 77. Copying a cell into A
and appending a padding cell take 13 commands each.

The puzzle input, 4,006 barcodes of 2 to 8 cells, takes 4.4 million commands and 0.8 seconds in
stones, and `shape.py` takes 0.26 seconds more. The program prints the same sum as `solution.py` and
`solution_bare.py`.

The program printed the sum that `solution_bare.py` and `solution.py` give on 500 random inputs of
0 to 4 barcodes, 300 of them with 1 to 40 cells per barcode and 200 with 1 to 120, half of the
barcodes periodic with `?` cells mixed in. A random input of 1,000 barcodes of 100 cells takes 35.5
million commands and 6.6 seconds.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
python3 shape.py ../example | stones -o solution.stn | grep -c -E 'pushed|blocked'
```

The example, the puzzle input, and three random inputs of 3 barcodes with 30 cells each gave 0.
