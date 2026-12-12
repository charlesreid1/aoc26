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
