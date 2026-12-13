# Day 12 in Stones

`solution.stn` solves Day 12 in [stones](https://github.com/zphixon/stones), an esoteric language
whose commands move colored stones around a 12 by 6 field. `solution_comments.stn` is the same
program with a comment on each line. `gen.py` writes both `.stn` files from the helpers in
`stones/stones_lib.py`; edit `gen.py`, then run `gen.py` to regenerate both files.
[`stones/Readme.md`](../../stones/Readme.md) covers building the interpreter, the debugging flags,
and the patterns the helpers implement.

The program follows [`Day-12/Python/solution_stones.py`](../Python/solution_stones.py): every room
gets a table of steps between the middles of its four walls, and each level rebuilds every room's
table from the previous level's tables with a depth-first walk over the room's diagram.

## Input numbers

`shape.py` runs `shape()` from `solution_stones.py`, which stops with an error unless the input
suits the walk, then prints one integer per line:

- **Sizes:** the room count, the padded grid size 21, and the index of room T.
- **Rooms:** for each room, its 19 by 19 diagram of room indices, then its 19 by 19 mundane grid of
  1 (open) and 0 (wall). Each grid arrives padded to 21 by 21 with a ring of border cells: 100 +
  side at the middle of each wall (sides L, R, U, D are 0 to 3), and 104 elsewhere.

The program stops with a divide-by-zero error (exit code 101) if the grid size is not 21.

## Tables

A table holds 16 entries per room. Entry `16 * room + 4 * s + t` is the number of steps from the
middle of side `s` to the middle of side `t`, plus 1, or 0 when no passage joins those two sides.
The plus 1 is the step through the doorway into the next cell, so a walk only adds table entries.

The table before level 0 describes single cells: a wall cell joins no sides, and an open cell joins
every pair of sides with entry 1. Level 0 walks each room's mundane grid with that table, and levels
1 to 9 walk each room's diagram with the previous level's table. The program prints T's entry from
L to R after level 9, minus 1.

## Walks

For each room and each pair of sides `s < t`, a walk starts in the middle cell of side `s` and stops
at the border cell beyond the middle of side `t`. From level 1 on, a walk runs only when the
previous level's table joins `s` and `t` for that room.

- **INFO:** an array built while the program reads the cells, with two entries per doorway node
  (cell and side): the table row offset `16 * type + 4 * side`, and `8 + 8 * cell`.
- **Frames:** a frame is two values, a distance and the INFO index of a node. Frames sit under
  INFO and the table. The walk pops a frame, reads its two INFO entries, reads the four table
  entries of its row, and pushes a child frame through each side with an entry above 0.
- **Trees:** the passages from each middle doorway form a tree, so no record of visited nodes is
  needed. `shape()` checks the tree condition.
- **Ends:** every walk starts with a bottom frame and a sentinel frame. The sentinel's row offset
  equals the target's, so a walk that never reaches the target ends on the sentinel with distance 0.
  A drain loop then pops the frames left down to the bottom frame.
- **Order:** the walk pushes the child through side `t` last, so the walk tries side `t` first.

## Stone lanes

- **Layout:** blue in column 0, red 1, yellow 2 to 3, orange 4 to 6, purple 7 to 10, green 11.
- **Array reads:** an array read (`orange right one`) moves orange one column east. Every pair of
  reads is followed by a `<` (`orange left two`), real or a dummy `0 < 0`, so orange stays in
  columns 4 to 6.
- **Levels:** `gen.py` writes the 10 levels one after another instead of looping over them, so
  purple needs only four columns: the room loop, the walk's loops, and the nudge inside those loops.
- **Lane check:** `gen.py` replaces `Program.check_lanes` with a check that allows orange's array
  reads inside blocks and requires every branch and loop body to return yellow and orange to the
  columns where the block started.

## Generating the solution

From this folder:

```
python3 gen.py
stones -v solution.stn
```

## Running

Run from this folder:

```
python3 shape.py input | stones solution.stn
```

The program prints 834239268979600 in about 1.5 seconds and runs 22.6 million commands. The
example input does not suit the walk, and `shape.py` stops with an error on the example.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
python3 shape.py input | stones -o solution.stn | grep -c -E 'pushed|blocked'
```

## Glass-box viewer

[`html/day12/index.html`](../../html/day12/index.html) at the repo root has three tabs. The problem
tab summarizes the puzzle and says why the program cannot run on the example. The small input tab
replays `solution_comments.stn` on `../small-input`, one frame per executed command: 860,589
frames. The larger input tab replays the program on `../larger-input`: 7,020,437 frames, which take
a few seconds to run when the tab first opens. Open the file in a browser. The page needs no server
and no build.

`../small-input` is a schematic of three 19 by 19 rooms that suits the walk. Room `T` joins its
left and right doorways, room `4` joins all four doorways, and room `0` joins no doorways. The
program prints 1046482837985864 for the small input:

```
python3 shape.py small-input | stones solution.stn
```

From `html/day12/`, `node tool.js schematic --write` rewrites `Day-12/small-input` from the room
drawings in `tool.js`, and `node tool.js embed --write` then copies the schematic into `data.js`.

`../larger-input` has twelve 19 by 19 rooms built like the puzzle input's 36 rooms. The puzzle input
has three rooms for each set of doorways a room can join (none, one of six pairs, one of four
triples, or all four), and the larger input has one room per set. Room `T` joins its left and right
doorways, and the name of each other room draws the doorways it joins: `I` `L` `J` `r` `7` for the
other pairs, `A` `Y` `E` `3` for the triples, `4` for all four and `0` for none. Every mundane grid
and every diagram is a random spanning forest drawn by Kruskal's algorithm from a fixed seed: a
mundane grid's forest joins the cells at odd rows and columns, and a diagram's forest joins its
tiles, with each tile naming the room that joins the sides its passages leave through. The program
prints 1909984382781070 for the larger input:

```
python3 shape.py larger-input | stones solution.stn
```

From `html/day12/`, `node tool.js larger --write` rewrites `Day-12/larger-input` from the generator
in `tool.js`, and `node tool.js embed --write` then copies the input into `data.js`.

- **Deck:** play or reverse at 2 to 2,000,000 commands per second, step by command, by source line
  or by walk, jump to the input, to a level or to the print, or drag either strip.
- **Panels:** the command and the stone that ran it, the six stones on the field, the numbers
  read, the level list, the output, the room grid, the walk, the doorway table, the room tree, the
  stack, the loops and branches around the command, and the program listing.
- **Level list:** one row per level, with the steps from the left doorway of room `T` to its right
  doorway once the level is done.
- **Room grid:** the 21 by 21 padded grid the program works on. While the program reads, the grid
  fills cell by cell. In level 0 the grid is the mundane grid of the room in progress, and in
  levels 1 to 9 the grid is that room's diagram. During a walk the grid marks the cell of each
  frame a pass took, of each frame that waits and of the frame in hand, the route from the first
  doorway, and the border cell where the walk ends.
- **Room tree:** one row per level, from room `T` at level 9 at the top to a mundane grid at level
  0 at the bottom. Each row draws one room's grid, lights the tiles of the room one row down, and
  draws lines from the tile that unfurls to the whole grid of that room. The rows above the room in
  the room grid lead down from room `T` to that room. The rows below follow the tile under the
  pointer in the room grid, else the walk's frame in hand, else the route cell nearest the middle,
  then the tile nearest the middle. A click on a row jumps to the start of that room's table at that
  level.
- **Doorway table:** the six pairs of sides of the room in progress, with the steps in the table
  of the level before and the walk results of the level in progress.
- **Stack:** the values the program works on, then one bar for the walk's frames, the room loop's
  counters and walk results, `ROOMS` and `T16`, one bar for the tables of the levels done, and the
  two values the stone setup leaves.
- **Colors:** each stone has one color, used for its commands and for every stack value the stone
  computed. Rose is the deck and the playhead. Aqua is the reading of the program: sections, value
  names and the walk on the room grid.
- **Keys:** `Space` play or pause; `J` `K` `L` reverse, pause, play; `,` `.` one command; `Left`
  `Right` one source line; `[` `]` one walk; `0` to `9` jump to a level; `-` `=` speed.
- **Link:** the address bar keeps the tab, frame and speed, so a link reopens the frame.

`html/day12/stones.js` is a JavaScript port of the interpreter, and `html/day12/tape.js` runs a
program once and keeps a full snapshot of the machine every 256 frames, so the deck plays backward
as fast as forward. `tape.js` matches the file of the same name in `html/day1/`. `stones.js`
differs from `html/day1/stones.js` in two places: an append writes into the array in progress in
place, so the 21,176 appends that build `INFO` cost one write each, and a line of panel text shows
an array longer than 8 values as its first 4 values and its length.

`html/day12/lens.js` reads the Day 12 stack: what each value is called, which part of the stack
holds the frames of a walk, and what each walk took and found. Each rule in `lens.js` hangs on a
comment that `gen.py` writes on a program line, and `lens.js` stops with an error naming the
comment when that comment is missing. `lens.js` also checks a schematic and turns the schematic
into numbers the way `shape.py` checks and turns a schematic, and computes every table by the rule
in `Day-12/Python/solution_stones.py`. In the browser console, `StonesConsole.tape.seek(f)`
returns the machine at frame `f`.

`html/day12/data.js` embeds `solution_comments.stn`, `Day-12/small-input` and `Day-12/larger-input`, so the page works
from a `file://` address. After `python3 gen.py` changes the program, rewrite `data.js`:

```
cd ../../html/day12
node tool.js embed --write
```

In `html/day12`, `node tool.js check` tests the port without the Rust build. The check needs
`python3` for `shape.py` and `solution_stones.py`. The check passes when:

- `data.js` is current, `Day-12/small-input` equals the schematic that the room drawings give, and
  `Day-12/larger-input` equals the input that the generator in `tool.js` gives.
- The collision rules give the results that the tests in the interpreter's `src/field.rs` expect.
- `lens.js` and `shape.py` print the same numbers, and the table rule in `lens.js` gives the
  answer that `solution_stones.py` gives, for the small input, the larger input, and `../input`
  when that file exists.
- The program prints the answer of that rule, and every table, every walk result and the distance
  of every walk frame equal that rule.
- The frames in each walk's record equal the frames on the stack after every program line.
- A backward seek equals a straight run.

With the interpreter built, `--stones` also compares every frame with the Rust interpreter
(commands and field), and `--deep` adds the whole stack for the 198,566 frames before `INFO`
reaches the stack:

```
node tool.js check --stones /path/to/stones/target/release/stones --deep
```

After `INFO` reaches the stack, the interpreter's `-s` flag prints all 21,176 values of `INFO`
after every command, so `--deep` stops comparing stacks at that frame.

The page's look follows `prototype3` of the control-panel-aesthetics repo. `html/day12/fonts.css`
embeds Michroma, Chakra Petch and Share Tech Mono under the SIL Open Font License;
`html/day12/LICENSE-FONTS.txt` has the license text.
