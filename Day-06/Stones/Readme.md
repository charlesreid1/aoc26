# Day 6 in Stones

`solution.stn` and `solution2.stn` solve Day 6 parts 1 and 2 in
[stones](https://github.com/zphixon/stones), an esoteric language whose commands move colored
stones around a 12 by 6 field. `solution_comments.stn` and `solution2_comments.stn` are the same
programs with a comment on each line. `gen.py` writes all four `.stn` files from the helpers in
`stones/stones_lib.py`; edit `gen.py`, then run `gen.py` to regenerate all four `.stn` files.
[`stones/Readme.md`](../../stones/Readme.md) covers building the interpreter, the debugging flags,
and the patterns the helpers implement.

Part 1 follows `solve()` in [`Day-06/Python/solution_bare.py`](../Python/solution_bare.py), and
part 2 follows `solve2()` in [`Day-06/Python/solution2_bare.py`](../Python/solution2_bare.py). Both
programs lay out the grid one row at a time from a corner, with no search and no table of visited
lights.

## Input numbers

`shape.py` prints the numbers that `shape()` in `solution_bare.py` gives, one per line: the wire
count e, then the two light IDs of each wire, in the order of the puzzle text. Both programs read
exactly 2e numbers after the count, so the numbers need no end marker.

## Grid layout

Both programs build the same arrays, one after another, so only one array is in progress at a time:

- **keys:** a * 4096 + b and b * 4096 + a for each wire a-b, then 4096 * 4096. The last key sorts
  last and stops the walk that builds adj, so no read runs past the end of keys.
- **Sorted keys:** a bottom-up merge sort, the code of `merge_sort()` in `Day-05/Stones/gen.py`
  with the passes and the merges in one loop. Each pass reads the finished keys and appends runs
  twice as wide to the array in progress.
- **adj:** 4 entries per light ID from 0 up, the light's neighbors in increasing order and then
  zeros. Each pass of the walk handles one light ID with its 4 entries written out in a row. With
  nt = -4096 * (light + 1), a key belongs to the light when key + nt < 0, and the entry is
  key + nt + 4096. The walk also keeps the last light with 2 wires as the corner.
- **Row 0:** from the corner to the next corner, with a 0 at both ends. The corner's first
  neighbor goes down column 0, and each later light of row 0 is the sum of the current light's
  neighbors with fewer than 4 wires, minus the light before. A zero entry reads adj[3], which is
  0, so a missing neighbor adds 0. The walk stops at a light with 2 wires and counts n, the side of
  the grid.
- **Next row:** the light below row[c] is the sum of the 4 entries of row[c] in adj, minus the
  lights above, west and east of row[c]. The zeros at both ends of each row and a row of n + 2
  zeros above row 0 stand in for the lights past the edge of the grid. Each row fills while the
  program reads the two rows above the new row.

## Part 1 program

Part 1 builds rows 1 to n / 2 and prints the light in column n / 2 of row n / 2.

## Part 2 program

Part 2 builds every row and keeps g = 4096 r + c for the row r and column c of lights 1, 2 and 3
and of light 2026. A counter pos holds g for the light in hand: pos gains 1 per column and
4096 - n at the end of each row. After the last row the program splits each g into r and c and
solves for the target by Cramer's rule (the formula for a 2 by 2 system from cross products), with
u and v the offsets of lights 2 and 3 from light 1 and d the offset of the target:

- det = u_r v_c - u_c v_r, s = d_r v_c - d_c v_r and t = u_r d_c - u_c d_r.
- x = 47 + (s * (29 - 47) + t * (56 - 47)) / det, and y follows with 30, 59 and 35.

The placed coordinates and the target are constants in `build2()`, and `gen.py` takes them from
`PLACED` and `TARGET` in `solution2_bare.py`. det divides each sum exactly, so the truncating
division of stones gives the same x and y as the floor division of Python. The program prints x,
a comma and y.

## Stone lanes

The stones keep the columns of Day 5: blue in 0, red in 1, yellow in 2 and 3, orange in 4 to 6,
purple in 7 to 10 and green in 11. The setup starts and finishes an empty array, which takes orange
to column 5, and the finish of keys takes orange to column 4.

- **Orange:** a read moves orange one column east, and `<` moves orange two columns west. The
  adj walk reads one key per entry and tests entries 0 and 2 with `0 > key + nt` and entries 1
  and 3 with `key + nt < 0`. The row 0 walk reads each neighbor and the neighbor's last entry,
  then tests `0 < adj[4y + 3]`. The row loop reads 8 entries per light, with three dummy `0 < 0`
  tests and the loop test `cp < n`. One extra read comes before each finish of an array.
- **Yellow:** a `/ 1` follows every `-`. The divisions at the top level of the programs divide
  `x - 0`, so yellow moves west before the division moves yellow east.
- **Purple:** every loop is nudged and followed by an east shift, so the loop over the columns
  nests inside the loop over the rows in columns 7 to 10. The loop over the rows has no east
  shift, which leaves column 10 free for the step west that green takes before the last prints.
- **Blue:** part 2 prints the comma with `blue left`, which moves blue to column 11, and a swap
  with `blue right` brings blue back to column 0 before the next print.

`gen.py` checks every move of yellow and orange against those lanes, inside blocks and outside
them.

## Generating the solution

From this folder:

```
python3 gen.py
stones -v solution.stn
stones -v solution2.stn
```

`gen.py` stops with an error if a comment contains a stones keyword, if red, green or blue could
move sideways inside an `if` or loop, if yellow or orange could leave its lane, or if the stack
names at the end of a branch or loop body differ from the names at its start.

## Running

Run from this folder:

```
python3 shape.py ../example | stones solution.stn
python3 shape.py ../input | stones solution.stn
python3 shape.py ../input | stones solution2.stn
```

On the example part 1 prints 6 after about 37,000 commands. On the puzzle input, 3,280 wires
between 1,681 lights, part 1 prints 1196 after about 18.2 million commands and 1.3 seconds, the
answer of `solution.py` and `solution_bare.py`. The merge sort of the 6,561 keys takes 17.1 million
of those commands, the walk that builds adj takes 670,000, and the rows take about 250,000. Part 1
printed the answer of `solution_bare.py` on 43 random grids with odd sides from 3 to 21.

Part 2 prints 46,40 on the puzzle input after about 18.7 million commands and 1.3 seconds, the
answer of `solution2.py` and `solution2_bare.py`. Programs that `build2()` wrote with the example's
placements printed 12,22 for light 7 on the example, and the placed coordinates for lights 1, 2
and 3. Part 2 printed the answer of `solution2_bare.py` on 37 random grids, each with a random
rotation, flip, scale from 1 to 3 and offset, some with coordinates below 0.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
python3 shape.py ../input | stones -o solution.stn | grep -c -E 'pushed|blocked'
python3 shape.py ../input | stones -o solution2.stn | grep -c -E 'pushed|blocked'
```

Both programs gave 0 on the example and on the puzzle input.
