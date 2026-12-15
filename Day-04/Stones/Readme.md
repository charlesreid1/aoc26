# Day 4 in Stones

`solution.stn` and `solution2.stn` solve Day 4 parts 1 and 2 in [stones](https://github.com/zphixon/stones),
an esoteric language whose commands move colored stones around a 12 by 6 field.
`solution_comments.stn` and `solution2_comments.stn` are the same programs with a comment on each
line. `gen.py` writes all four `.stn` files from the helpers in `stones/stones_lib.py`; edit
`gen.py`, then run `gen.py` to regenerate all four `.stn` files.
[`stones/Readme.md`](../../stones/Readme.md) covers building the interpreter, the debugging flags,
and the patterns the helpers implement.

Part 1 runs the loop of [`Day-04/Python/solution_bare.py`](../Python/solution_bare.py) on each
barcode. For each barcode the loop tries n = 1, 2, 3 and so on, and for each n it walks the classes
of positions start, start + n, start + 2n, ..., keeping seen, the known color of the class so far.
The first n whose classes all pass is the barcode's fewest instructions, and part 1 prints the sum.
Part 2 follows [`Day-04/Python/solution2_bare.py`](../Python/solution2_bare.py): it joins every
barcode into one long barcode and runs the same loop once.

## Input numbers

Stones reads one integer per line, so `shape.py` prints the numbers that `shape()` in
`solution_bare.py` gives: the barcode count, then for each barcode its length and its cells, `?` as
0 and `r`, `o`, `y`, `g`, `b`, `v` as 1 to 6. `shape()` stops with an error on any other character.
The counts tell each program how many numbers to read, so the numbers need no end marker. Both
programs read these numbers. Part 1 prints 0 for a barcode count of 0. Part 2 needs at least one
barcode, and `solution2.py` also fails on a document with no cells.

## Array A

Each program builds an array A while it reads the cells. Part 1 builds one A per barcode, and part 2
builds one A for the whole document. With L cells in A:

- **A[0]:** 1.
- **Color table, A[1] to A[49]:** the number S = 7 * seen + 1 stands for seen, and A[S + c] is the
  S after cell c: 7 * max(seen, c) + 1 when c passes the color test of `solution_bare.py`
  (`c * seen * seen == seen * c * c`), and 0 when c clashes with seen. `gen.py` computes the 49
  entries with that test, so one read of A does the test and the update of seen.
- **Cells, A[50] to A[49 + L]:** the cells.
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
`i >= length` test of `solution_bare.py`, and the scan runs one pass per pass of the Python loop.
`gen.py` writes the padding and the scan for both programs with one function, `pad_and_scan`.

## Part 1 program

For each barcode, part 1 starts A, appends A[0] and the table, copies the barcode's cells, then
pads and scans. After the scan it adds n to the total T and drops A. After the last barcode it
prints T.

## Part 2 program

Part 2 starts A and appends A[0] and the table once. A loop over the barcodes then copies every
barcode's cells into A and adds each barcode's length to L, so A holds the cells of the whole
document in order. Then part 2 pads A with L cells of 8, runs the scan once and prints n.

On the puzzle input the scan takes 27,837 passes: 20,000 passes for n = 1705, the answer, and
7,837 passes for the smaller n, with 1,704 clashes and 1,710 class ends in all.

## Stone lanes

The stones keep the columns of Days 3 and 12: blue in 0, red in 1, yellow in 2 and 3, orange in 4
to 6, purple in 7 to 10 and green in 11.

- **Orange:** a read of A moves orange one column east and `<` moves orange two columns west. A
  pass reads v, tests `0 < v` and reads the next cell, so orange steps from column 5 to 6, 4 and
  back to 5. A class end reads A[0] = 1 as the new S, tests `start < n` with `<`, then reads the
  first cell of the next class, and a clash reads only A[50]. Finishing A moves orange from column
  5 to 4, and the first read of c brings orange back to 5.
- **Yellow:** every `-` inside a loop has a `/ 1` after it, so yellow stays in columns 2 and 3.
- **Purple in part 1:** each barcode runs three nudged loops, the copy of the cells, the padding and
  the scan, with an east shift after each of the first two, so the barcode loop needs no nudge and
  purple stays in columns 7 to 10.
- **Purple in part 2:** the loop over the barcodes runs one nudged loop over the cells per barcode
  and needs no nudge of its own. Two east shifts after the copy and one after the padding bring
  purple back to column 10 before the scan.
- **Array drop in part 1:** `9 ==` compares A with 9 and leaves the bool `false`, and a bool drop
  removes the bool, so no array from an earlier barcode stays on the stack.

## Generating the solution

From this folder:

```
python3 gen.py
stones -v solution.stn
stones -v solution2.stn
```

`gen.py` stops with an error if a comment contains a stones keyword, if red, green or blue could
move sideways inside an `if` or loop, if yellow or orange could leave its lane there, or if the
stack names at the end of a branch or loop body differ from the names at its start.

## Running

Run from this folder:

```
python3 shape.py ../example | stones solution.stn
python3 shape.py ../input | stones solution.stn
python3 shape.py ../example2 | stones solution2.stn
python3 shape.py ../input | stones solution2.stn
```

On the example part 1 prints 16 after 9,641 commands. A pass that stays in its class runs 56
commands, a pass that ends a class runs 139, and a pass with a clash runs 77. Copying a cell into A
and appending a padding cell take 13 commands each.

The puzzle input, 4,006 barcodes of 2 to 8 cells, takes 4.4 million commands and 0.8 seconds in
part 1, and `shape.py` takes 0.26 seconds more. Part 1 prints the same sum as `solution.py` and
`solution_bare.py`.

On `../example2`, the part 2 example, part 2 prints 16 after 11,631 commands. The puzzle input, one
barcode of 20,000 cells, takes 2.4 million commands and 0.43 seconds in part 2, and part 2 prints
the same answer as `solution2.py` and `solution2_bare.py`.

Part 1 printed the sum that `solution_bare.py` and `solution.py` give on 500 random inputs of 0 to 4
barcodes, 300 of them with 1 to 40 cells per barcode and 200 with 1 to 120, half of the barcodes
periodic with `?` cells mixed in. A random input of 1,000 barcodes of 100 cells takes 35.5 million
commands and 6.6 seconds. Part 2 printed the answer of `solution2_bare.py` and `solution2.py` on 500
random inputs of the same kind with 1 to 4 barcodes.

## Glass-box viewer

[`html/day4/index.html`](../../html/day4/index.html) at the repo root has three tabs. The problem
tab summarizes both parts and draws the example barcodes with their fewest instructions. The
example input tab replays `solution_comments.stn` on `../example` (9,641 frames) and
`solution2_comments.stn` on `../example2` (11,631 frames), one frame per executed command. The
larger input tab replays both programs on `../larger-input`, 32 lines of 4 to 16 cells cut from one
barcode that 17 instructions print: 107,011 frames for part 1 and 31,338 for part 2. Open the file
in a browser. The page needs no server and no build.

From `html/day4/`, `node tool.js larger --lines N --write` rewrites `Day-04/larger-input` with N
seeded lines, and `node tool.js embed --write` then copies the new input into `data.js`.

- **Deck:** pick part 1 or part 2, play or reverse at 2 to 20,000 commands per second, step by
  command, by source line or by pass of the scan, jump to the setup, the table, the copy, the
  padding, the scan or the print, or drag either strip.
- **Panels:** the command and the stone that ran it, the six stones on the field, the barcodes
  with each barcode's answer so far, the output, the color table, the barcode in progress, the pass
  in progress, the widths tried, the stack, the loops and branches around the command, and the
  program listing.
- **Barcode:** during the copy, the cells already in A, with the latest cell copied boxed. During
  the scan, the cells wrap at a whole number of classes per row, so each class is a column: the
  class under test is lit, the cell under test is boxed, the cells the class has read carry a dot,
  a clash rings the cell, and the top row holds each finished class's instruction. A lamp under the
  barcode compares n, start, I and S on the stack, and T in part 1, with the values the loop of
  `solution_bare.py` has at the same point. Click a cell to jump to the pass that reads it.
- **Color table:** A[1] to A[49] as a 7 by 7 grid, seen by cell c, with the entry the pass read
  lit.
- **Colors:** each stone has one color, used for its commands and for every stack value the stone
  computed. A barcode cell takes the stone color of the same name, with violet as purple. Rose is
  the deck and the playhead. Aqua is the reading of the program: sections, value names, the class
  and cell under test, and the table entry read.
- **Keys:** `Space` play or pause; `J` `K` `L` reverse, pause, play; `,` `.` one command; `Left`
  `Right` one source line; `[` `]` one pass of the scan; `1` to `6` jump to a section; `-` `=`
  speed; `T` the other part.
- **Link:** the address bar keeps the tab, part, frame and speed, so a link reopens the frame.

`html/day4/stones.js` and `html/day4/tape.js` match the files of the same name in `html/day12/`.
`html/day4/lens.js` reads the Day 4 stack: what each value is called, and the barcode, width, class
and cell the program has reached. Each rule in `lens.js` hangs on a comment that `gen.py` writes on
a program line, and `lens.js` stops with an error naming the comment when that comment is missing.
`lens.js` also turns the puzzle text into numbers the way `shape.py` turns the text into numbers.
In the browser console, `StonesConsole.tape.seek(f)` returns the machine at frame `f`.

`html/day4/data.js` embeds both commented programs, `Day-04/example`, `Day-04/example2` and
`Day-04/larger-input`, so the page works from a `file://` address. After `python3 gen.py` changes a
program, rewrite `data.js`:

```
cd ../../html/day4
node tool.js embed --write
```

In `html/day4`, `node tool.js check` tests the port without the Rust build. The check passes when:

- `data.js` is current, and `Day-04/larger-input` equals the input that `node tool.js larger`
  gives for its line count.
- The collision rules give the results that the tests in the interpreter's `src/field.rs` expect.
- `lens.js` and `shape.py` print the same numbers, and `solution.py`, `solution_bare.py`,
  `solution2.py`, `solution2_bare.py` and `lens.js` give the same answers, for `../input` too when
  that file exists.
- The example's barcodes take 3, 2, 5, 4, 1 and 1 instructions, as the asserts in `solution.py`
  say, and `../example2` takes 16 in part 2.
- 60 random inputs of 1 to 4 barcodes of 1 to 20 cells print the answer of the rule in both parts.
- On the examples, the larger input and `../input`, both programs print the rule's answer; n,
  start, I, S and c on the stack, and T in part 1, equal the loop of `solution_bare.py` at every
  frame; and no stone runs into another stone.
- A backward seek equals a straight run.

With the interpreter built, `--stones` also compares every frame of the examples with the Rust
interpreter (commands and field), and `--deep` adds the whole stack for the frames before A
reaches the stack:

```
node tool.js check --stones /path/to/stones/target/release/stones --deep
```

The page's look follows `prototype3` of the control-panel-aesthetics repo. `html/day4/fonts.css`
embeds Michroma, Chakra Petch and Share Tech Mono under the SIL Open Font License;
`html/day4/LICENSE-FONTS.txt` has the license text.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
python3 shape.py ../example | stones -o solution.stn | grep -c -E 'pushed|blocked'
python3 shape.py ../example2 | stones -o solution2.stn | grep -c -E 'pushed|blocked'
```

Each program gave 0 on its example, on the puzzle input, and on three random inputs of 3 barcodes
with 30 cells each.
