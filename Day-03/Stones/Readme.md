# Day 3 in Stones

`solution.stn` and `solution2.stn` solve Day 3 parts 1 and 2 in [stones](https://github.com/zphixon/stones),
an esoteric language whose commands move colored stones around a 12 by 6 field.
`solution_comments.stn` and `solution2_comments.stn` are the same programs with a comment on each
line. `gen.py` writes all four `.stn` files from the helpers in `stones/stones_lib.py`; edit
`gen.py`, then run `gen.py` to regenerate all four `.stn` files.
[`stones/Readme.md`](../../stones/Readme.md) covers building the interpreter, the debugging flags,
and the patterns the helpers implement.

Part 1 counts the squares of [`Day-03/Python/solution_bare.py`](../Python/solution_bare.py), and
part 2 counts the squares of [`Day-03/Python/solution2_bare.py`](../Python/solution2_bare.py).

## Input numbers

Stones reads one integer per line, so `shape.py` prints the numbers that `shape()` in
`solution_bare.py` gives: the map count, then for each map its row count h, its column count w and
its h * w cells row by row, 1 for a tree and 0 for ground. `shape()` stops with an error when the
rows of a map differ in length or a cell is anything other than `#` or `.`. The counts tell each
program how many numbers to read, so the numbers need no end marker. Both programs read these
numbers.

## Part 1 program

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

## Part 2 program

Each square counts once, from its last corner P in reading order and the corner Q at the other end
of the edge from P that runs west, or west and north. Q then lies in a row at or above P's row and
in a column west of P's column, and the square reaches at most `m = min(r, w - 1 - c)` rows above
P, where r and c are P's row and column. Each map builds one array G, then walks from every tree.

1. **Array G:** G holds 5 values per cell, so a cell's slot (the index of its first value) is 5
   times its place in G:
   - the slot of the nearest tree west of the cell in its row, or 0 for none;
   - for a tree, `f = 5 * (c * w - r)`;
   - the cell, 1 for a tree and 0 for ground;
   - the slot of the previous tree in reading order, or 0 for none;
   - for a tree, lim, 1 under the slot of the cell m rows above the tree.

   Cell 0 comes first and holds `-5 * w` at `G[1]`, the step from a slot to the slot one row up.
   Then come w rows of ground cells, then the map. A corner up to w - 1 rows above the map reads a
   ground cell, so the walk tests no bounds. The cell loop keeps the slot of the latest tree in the
   row and the latest tree overall, and both go into each cell as the cell is appended.
2. **Walk:** a loop over the trees starts at the last tree and follows the previous-tree slots.
   For tree P the inner loop keeps Q, the tree it is at, and cs, the slot in P's column of Q's
   row. Q starts at the nearest tree west of P. A pass on a tree Q computes
   `a = f of Q - f of P + 2`, so `G[P + a]` and `G[Q + a]` are the cell values of the square's
   other two corners. When the corner beside P is a tree, the pass reads the corner beside Q and
   adds 1 to the count T when that corner is a tree too. Then Q moves to the nearest tree west.
   When Q is 0, the row has no trees left, and the pass adds `G[1]` to cs, reads the nearest tree
   west of the new cs, and goes on while cs is above lim.

On the puzzle input the walk takes 310,342 passes on a tree and 74,663 passes that step a row up.
After the last map the program prints T.

## Stone lanes

The stones keep Day 12's columns: blue in 0, red in 1, yellow in 2 and 3, orange in 4 to 6, purple
in 7 to 10 and green in 11.

- **Orange:** a read of A moves orange one column east and `<` moves orange two columns west, so
  every loop body reads an even number of values and runs one `<` per two reads. A side pass reads
  the four corners and runs two tests in the `<` form: `k < 0` for another side and `0 < Q` for
  four trees. Each map reads h and w and runs one `<`, the map loop's test `M < 0`.
- **Orange in part 2:** a pass on a tree reads f of Q and the corner beside P and tests
  `0 < corner`, then reads the corner beside Q, or `G[0] = 0` when the corner beside P is ground,
  reads the next tree west and tests `0 < Q`. A pass that steps a row up reads `G[1]` through
  `G[Q + 1]`, since Q is 0 there, and reads the nearest tree west of the new cs. Each tree P reads
  4 values and runs 2 `<` tests. Finishing G moves orange from column 5 to 4, and a read of
  `G[0]` after the walk moves orange back to 5.
- **Yellow:** every `-` inside a loop has a `/ 1` after it, so yellow stays in columns 2 and 3.
- **Purple:** the copy runs a loop over the maps around a nudged loop over the cells, then two east
  shifts bring purple back to column 10. The count runs a loop over the maps with one east shift
  and the cell loop, and each pass of the cell loop runs exactly one nudged side loop, so purple
  stays in columns 7 to 10.
- **Purple in part 2:** each map runs a nudged loop over the ground cells, an east shift, a nudged
  loop over the cells and two east shifts, then the walk: a loop over the trees around one nudged
  loop per tree. A map with no trees skips the walk and runs two nudges in its place, which move
  purple 2 columns west as the walk does.

`gen.py` checks the yellow and orange lanes inside every `if` and loop before it writes the files.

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

On the example part 1 prints 47 after 96,022 commands, about 200 commands per pass of the side
loop. Five random 40 x 40 maps with a tree in half the cells take 12.9 million commands and 2.8
seconds in the release build.

On `../example2`, the part 2 examples, part 2 prints 217 after 174,324 commands; on `../example` it
prints 75. A pass on a tree runs about 78 commands when the corner beside P is ground and about 12
more when that corner is a tree, and a pass that steps a row up runs about 67. The puzzle input
takes about 32.6 million commands and 7 seconds in the release build. Part 2 printed the count of
`Day-03/Python/solution2.py` on 800 random inputs of 1 to 3 maps, each 1 to 10 rows by 1 to 10
columns, some with no trees.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
python3 shape.py ../example | stones -o solution.stn | grep -c -E 'pushed|blocked'
python3 shape.py ../example2 | stones -o solution2.stn | grep -c -E 'pushed|blocked'
```

## Glass-box viewer

[`html/day3/index.html`](../../html/day3/index.html) at the repo root has three tabs. The problem
tab summarizes both parts of the puzzle and draws the example maps of each part with their counts.
The example input tab replays `solution_comments.stn` on `../example` (96,022 frames) and
`solution2_comments.stn` on `../example2` (174,324 frames), one frame per executed command. The
larger input tab replays both programs on `../larger-input`, four maps of 8 x 8 to 13 x 13:
290,004 frames for part 1 and 615,301 for part 2. Open the file in a browser. The page needs no
server and no build.

From `html/day3/`, `node tool.js larger --maps N --write` rewrites `Day-03/larger-input` with N
seeded maps, and `node tool.js embed --write` then copies the new input into `data.js`.

- **Deck:** pick part 1 or part 2, play or reverse at 2 to 20,000 commands per second, step by
  command, by source line, or by cell in part 1 and by tree P in part 2, jump to a section (the
  setup, the copy, the count or the print in part 1; the setup, G, the walk or the print in part
  2), or drag either strip.
- **Panels:** the command and the stone that ran it, the six stones on the field, the maps with
  the squares counted in each map so far, the output, the map in progress, the square in progress,
  the squares counted by side in part 1 or by box in part 2, the stack, the loops and branches
  around the command, and the program listing.
- **Map:** during the copy, the cells already in A, with the latest cell copied boxed. During the
  count, cell a, the square of side d under test, the corners the pass has read, and every square
  counted so far. A lamp under the map compares T on the stack with the count `solution_bare.py`
  gives at the same point. Click a cell to jump to its pass of the cell loop.
- **Map, part 2:** the map with the rows of G's ground above it that the walk reads. While G
  fills, the cells appended so far, with the latest cell boxed. During the walk, tree P, its
  window (the rows from P's row up m rows, west of P's column), the row the walk is on, tree Q, the
  square under test, the two corners the pass has read, and every square counted so far in the
  map. The lamp compares T with the count `solution2_bare.py` gives at the same point. Click a tree
  to jump to its walk.
- **Squares by box, part 2:** a square whose edge from P to Q runs a columns west and b rows north
  fits an a + b by a + b box. Each row of the panel splits the squares of one box size into
  grid-aligned and tilted squares, and the grid-aligned squares add up to the part 1 count.
- **Colors:** each stone has one color, used for its commands and for every stack value the stone
  computed. Rose is the deck and the playhead. Aqua is the reading of the program: sections,
  value names, the cell, tree and square under test, and the corners read.
- **Keys:** `Space` play or pause; `J` `K` `L` reverse, pause, play; `,` `.` one command; `Left`
  `Right` one source line; `[` `]` one cell or tree; `1` to `4` jump to a section; `-` `=` speed;
  `T` the other part.
- **Link:** the address bar keeps the tab, part, frame and speed, so a link reopens the frame.

`html/day3/stones.js` is a JavaScript port of the interpreter, and `html/day3/tape.js` runs a
program once and keeps a full snapshot of the machine every 256 frames, so the deck plays backward
as fast as forward; both files match the files of the same name in `html/day12/`.
`html/day3/lens.js` reads the Day 3 stack: what each value is called, and the map, cell, side and
corners the part 1 program has reached, or the map, tree P, tree Q and corners the part 2 program
has reached. Each rule in `lens.js` hangs on a comment that `gen.py` writes on a program line, and
`lens.js` stops with an error naming the comment when that comment is missing. `lens.js` also
turns the puzzle text into numbers the way `shape.py` turns the text into numbers. In the browser
console, `StonesConsole.tape.seek(f)` returns the machine at frame `f`.

`html/day3/data.js` embeds both commented programs, `Day-03/example`, `Day-03/example2` and
`Day-03/larger-input`, so the page works from a `file://` address. After `python3 gen.py` changes a
program, rewrite `data.js`:

```
cd ../../html/day3
node tool.js embed --write
```

In `html/day3`, `node tool.js check` tests the port without the Rust build. The check passes when:

- `data.js` is current, and `Day-03/larger-input` equals the input that `node tool.js larger`
  gives for its map count.
- The collision rules give the results that the tests in the interpreter's `src/field.rs` expect.
- On `../example`, `../example2`, `../larger-input` and `../input` when that file exists,
  `lens.js` and `shape.py` print the same numbers, `solution.py`, `solution_bare.py` and `lens.js`
  give the same part 1 count, and `solution2.py`, `solution2_bare.py` and `lens.js` give the same
  part 2 count.
- The example's maps count 1, 1, 1, 1, 2, 2, 2, 2, 5 and 30 squares, and the part 2 examples count
  1, 1, 1, 1, 6, 6, 5 and 196 squares, as the puzzle says.
- 60 random inputs of 1 to 3 maps, each 1 to 8 rows by 1 to 8 columns, print the count that the
  rule in `solution_bare.py` gives in part 1 and the rule in `solution2_bare.py` gives in part 2.
- On each tab's input for each part, and on `../input`, the program prints the rule's count, T
  equals the rule at every frame, each pass reads the corners the map holds, each part 2 pass tests
  the pair P, Q that the rule tests, and no stone runs into another stone.
- A backward seek equals a straight run.

With the interpreter built, `--stones` also compares every frame of each part on the example input
tab with the Rust interpreter (commands and field), and `--deep` adds the whole stack for the
frames before the first array (A in part 1, G in part 2) reaches the stack:

```
node tool.js check --stones /path/to/stones/target/release/stones --deep
```

The page's look follows `prototype3` of the control-panel-aesthetics repo. `html/day3/fonts.css`
embeds Michroma, Chakra Petch and Share Tech Mono under the SIL Open Font License;
`html/day3/LICENSE-FONTS.txt` has the license text.
