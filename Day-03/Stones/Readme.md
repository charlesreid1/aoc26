# Day 3 in Stones

`solution.stn` solves Day 3 in [stones](https://github.com/zphixon/stones), an esoteric language
whose commands move colored stones around a 12 by 6 field. `solution_comments.stn` is the same
program with a comment on each line. `gen.py` writes both `.stn` files from the helpers in
`stones/stones_lib.py`; edit `gen.py`, then run `gen.py` to regenerate both `.stn` files.
[`stones/Readme.md`](../../stones/Readme.md) covers building the interpreter, the debugging flags,
and the patterns the helpers implement.

The program counts the squares of [`Day-03/Python/solution_bare.py`](../Python/solution_bare.py).

## Input numbers

Stones reads one integer per line, so `shape.py` prints the numbers that `shape()` in
`solution_bare.py` gives: the map count, then for each map its row count h, its column count w and
its h * w cells row by row, 1 for a tree and 0 for ground. `shape()` stops with an error when the
rows of a map differ in length or a cell is anything other than `#` or `.`. The counts tell the
program how many numbers to read, so the numbers need no end marker.

## Program

The program runs in two parts.

1. **Copy:** a loop over the maps reads h, w and the cells, and appends every number to one array A.
   A then holds each map's h, w and cells, in input order.
2. **Count:** a loop over the maps reads h and w from A at index p, and the map's cells start at
   index p + 2. The cell loop keeps a row counter R = r - (h - 1) and a column counter
   C = c - (w - 1), both 0 on the last row and column, so `k = max(R, C)` is minus the number of
   sides that fit at cell a. For each side d, a pass of the side loop reads four corners:

   ```
   TR = A[a + d]   TL = A[a]   BL = A[a + d * w]   BR = A[a + d * w + d]
   ```

   and adds 1 to the count T when `TL * TR * BL * BR` is 1.

Each pass also sets `k = (k + 1) * TL`, so ground at the top-left corner ends the side loop after
one pass. `solution_bare.py` skips the side loop for ground cells, and both programs count the same
squares. After the last map the program prints T.

## Stone lanes

The stones keep Day 12's columns: blue in 0, red in 1, yellow in 2 and 3, orange in 4 to 6, purple
in 7 to 10 and green in 11.

- **Orange:** a read of A moves orange one column east and `<` moves orange two columns west, so
  every loop body reads an even number of values and runs one `<` per two reads. A side pass reads
  the four corners and runs two tests in the `<` form: `k < 0` for another side and `0 < Q` for
  four trees. Each map reads h and w and runs one `<`, the map loop's test `M < 0`.
- **Yellow:** every `-` inside a loop has a `/ 1` after it, so yellow stays in columns 2 and 3.
- **Purple:** the copy runs a loop over the maps around a nudged loop over the cells, then two east
  shifts bring purple back to column 10. The count runs a loop over the maps with one east shift
  and the cell loop, and each pass of the cell loop runs exactly one nudged side loop, so purple
  stays in columns 7 to 10.

`gen.py` checks the yellow and orange lanes inside every `if` and loop before it writes the files.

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

On the example the program prints 47 after 96,022 commands, about 200 commands per pass of the
side loop. Five random 40 x 40 maps with a tree in half the cells take 12.9 million commands and
2.8 seconds in the release build.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
python3 shape.py ../example | stones -o solution.stn | grep -c -E 'pushed|blocked'
```
