# Stones patterns

Patterns for writing [stones](https://github.com/zphixon/stones) programs, for the interpreter at
commit 5bbcf39. The facts below come from reading `src/lib.rs`, `src/vm.rs` and `src/field.rs`,
and from small test programs run on a release build. `stones_lib.py` implements most patterns as
Python helpers, and the `gen.py` file in each day's `Stones/` folder builds that day's solutions
from those helpers.
`Day-12/Stones/gen.py` also defines the helpers that only Day 12 uses: `nth` for array reads,
`drop_top`, `add_k`, `sub_k` and `div_one` for arithmetic on named values, `DUMMY_LT`, and a lane
check that follows orange. The last section lists separately the strategies that no stones program
here has tested.

Stack pictures list values bottom to top, so in `a b` the value `b` is on top.

## Interpreter facts

- **Operand order:** math and comparisons pop the top value as the left operand. On `a b`,
  `yellow left` gives `b - a`, `yellow right` gives `b / a`, `orange down two` gives `b > a`, and
  `orange left two` gives `b < a`.
- **Roll:** `green up` pops a depth `d` and buries the new top value `d` places down, so `1 roll`
  swaps the top two values and `2 roll` turns `a b c` into `c a b`. A depth of 0 or less pops `d`
  and changes nothing else. The depth is an ordinary number, so a program can compute the depth
  while running, and a roll moves numbers, bools and arrays alike.
- **Truth:** only the bool `false` is false. Numbers, 0 included, and arrays count as true.
- **Bools:** only comparisons, `red left three` and `red right three` make bools. Arithmetic on a
  bool is a type error.
- **Input:** `blue down` reads one line and parses it as a 64-bit integer, then as `true` or
  `false`. Any other line, an empty line, or end of input crashes the interpreter, so text input
  has to become one number per line before stones reads the input.
- **Numbers:** 64-bit integers. Division truncates toward zero, and overflow wraps without an
  error in the release build.
- **Exits:** stack underflow, a type mismatch, or division by zero stops the program with exit
  code 101. Running past the last command exits with code 0.
- **Arrays:** one array is in progress at a time, and the array in progress sits outside the
  stack.
  - **Start:** `orange up one` starts an empty array in progress and drops any array already in
    progress.
  - **Append:** `orange down one` pops the top value and appends that value to the array in
    progress.
  - **Finish:** `orange left one` pushes the finished array onto the stack, and then no array is
    in progress.
  - **Read:** `orange right one` pops an index and pushes that element. The array has to sit
    directly under the index, and the array stays on the stack under the element.
  - **Crashes:** an append or a finish with no array in progress, an index below 0, and an index
    at or past the end of the array each stop the interpreter with exit code 101.
  - **Finished arrays:** no command changes a finished array.
  - **Cost:** a roll moves an array without copying the array, and a read copies one element, so
    a roll and a read cost the same for an array of any length. `dup` copies the whole array.
- **Quine:** `orange right two` prints the source and restarts the program. Stones programs for
  puzzles never use `orange right two`.

## Control flow

- **If without else:** a false condition skips the first command after the `if`'s
  `purple right`. Every `if` gets a `purple down` else branch, even an empty branch, except the
  loop exit below.
- **While:** a loop's `purple right` jumps back to the first command of the body, so the condition
  at `purple left` runs once, on entry. A false entry condition also skips the first command after
  the loop. Day 1 puts `orange up one` there (it starts an empty array and leaves the stack
  alone), so the skipped command does nothing either way.
- **Loop exit:** a loop body ends with an else-less `if` (`purple up purple right`) right before
  the loop's own `purple right`. A false condition skips the loop's `purple right` and leaves the
  loop, which makes every loop a do-while: run the body, then go around again while the condition
  holds.
- **Bool drop:** an if/else with empty branches (`purple up purple down purple right`) pops a bool
  and nothing else.
- **Number flags:** Day 11 has each branch leave 1 or 0 on the stack, and the loop's continue test
  is `1 ==` (2 commands), so no branch has to build a bool. The frame loop of a Day 12 walk also
  ends on a `1 ==` test.
  - **End marker as the flag:** Day 11 part 1 reads a sign and compares a copy of the sign with
    0, the end marker. At the end marker the 0 stays on the stack as the flag that stops the loop.
  - **Flag from a used number:** `0 *` turns the top number into the flag 0 (2 commands), and
    `0 * 1 +` turns the top number into the flag 1 (4 commands). Day 12 builds each flag from a
    number that the pass has finished with, so that number needs no drop.
  - **Flag for a guarded test:** stones has no `and` or `or` command, so a Python test such as
    `f < len(frontier) and frontier[f] == v` has no direct stones form, and running both halves
    reads past the end of `frontier` and crashes the interpreter. The Python models in
    `Day-05/Python/solution_bare.py` and `Day-05/Python/solution2_bare.py` write each such test
    as nested ifs that set a flag (`hit = 0`, then `if f < len(frontier):` and inside that `if`,
    `if frontier[f] == v: hit = 1`) and branch on `hit == 1`. The outer `if` guards a division
    the same way: Day 5's `[A->B]` button tests `p >= pa` before dividing by `p // pa`, which is
    0 when `p < pa`.
- **Loop counters:** a counter that starts below 0 and counts up to 0 costs 5 commands per pass:
  `1 +`, then `dup 0 >` as the continue test. Day 1's spin counter starts at minus the number of
  spins needed, and Day 11's pair counter starts at `(6 - D) / 2`, minus the number of pairs. A
  counter that counts down to 0 costs 13 commands per pass, because `k - 1` takes a swap and a
  paired `/ 1`, and `k > 0` takes a swap. Day 12's cell counter and room counter count down.
- **Bool from the body:** `Program.loop` takes the continue test as a list of commands. Day 12's
  counting loops and drain loop pass an empty list, because the last line of each body leaves the
  bool on top.
- **Read-ahead loop:** Day 2 reads the first number before the loop and tests the number for the
  entry condition, then reads the next number at the end of the body and runs the same test as
  the continue test. An input with only the end marker skips the body, and the `orange up one`
  after the loop is the command the false entry condition skips.
- **Loops with an array in progress:** `orange up one` drops the array in progress, so an
  `orange up one` after a loop is safe only while no array is in progress. Every Day 12 loop runs
  while INFO or a table is in progress, so `Day-12/Stones/gen.py` pushes `true` before every loop
  and puts no `orange up one` after a loop. The `orange up one` inside the nudge never runs.
- **Matching branches:** the two branches of an `if` have to agree on the order of the values on
  the stack and on the columns of yellow, orange and purple.
  - **Loops inside a branch:** a Day 12 walk has two loops and runs inside one branch of an `if`,
    and the other branch pushes a 0 as the walk's result. Each loop of the walk is balanced (see
    the Purple drift section), so the branch with the walk and the branch without the walk both
    leave purple where purple started.
  - **`if` around a loop:** the `if` does the work of a false entry condition. From level 1 on, a
    Day 12 walk runs only when the previous level's table joins the walk's two sides.
- **Bool kept for a later `if`:** a bool rolls like any other value. Day 12 reads two table
  entries, tests both entries, buries the second bool under INFO, runs the first walk, and lifts
  the second bool for the `if` around the second walk. The two reads and the `<` of the second
  test stay together, which keeps orange in its lane (see the Field lanes section).

## Field lanes

The field is 12 columns by 6 rows and wraps at the edges. Blue starts in column 0, red in 2,
yellow in 4, orange in 6, green in 8 and purple in 10. Stones collide when a move enters an
occupied cell:

- **Heavier into lighter:** the lighter stone moves first and runs its own one-step command, then
  the heavier stone runs its command.
- **Lighter into heavier:** the move stops. A one-step command does nothing; a two- or three-step
  command runs as the shorter move it managed, so a blocked `red up three` pushes 0 instead of 8.

Either outcome corrupts the program, and where the stones sit depends on which branches ran
earlier. Day 1 avoids collisions entirely: inside loops each stone only moves along its own column,
so no stone can reach another stone's cell, whatever path the program took.

- **Vertical commands:**
  - red: push 0, 1, 4, 5, 8, 9.
  - orange: start an array, append the top value to the array in progress, `==`, `>`
    (`orange down two`).
  - yellow: `*`, `+`.
  - green: roll, dup.
  - blue: read input, print a number.
  - purple: `if`, `else`.
- **Horizontal commands:** push 2, 3, 6, 7, true and false; finish an array, read an array
  element, `<`; `-` and `/`; drop and not; print a character and swap; `while` and loop ends.
- **Setup moves:** horizontal commands are safe before the first loop and after the last loop,
  where the order of moves is fixed. Green starts in column 8, inside the columns that purple
  drifts through, so every program first sends green east to column 11 with three nots. Days 1, 2
  and 11 then send orange west to column 1 with two `<` comparisons plus a start and finish of an
  empty array. Day 12 leaves orange in column 6, sends red west to column 1 with a push of 2, and
  sends yellow west to column 3 with a `-`. Day 6 also starts and finishes an empty array, which
  takes orange from column 6 to 5, and the finish of its first array takes orange to 4. The
  leftover bools, numbers and arrays stay at the bottom of the stack and are never popped.
- **Layouts:**
  - **Day 1:** blue in column 0, orange 1, red 2, yellow 3 to 5, purple 6 to 10, green 11.
  - **Day 2 and Day 11:** blue in column 0, orange 1, red 2, yellow 3 to 4, purple 8 to 10 (7 to
    10 in Day 11 part 2), green 11. After the setup, columns 5 and 6 are empty.
  - **Days 4, 5, 6 and 12:** blue in column 0, red 1, yellow 2 to 3, orange 4 to 6, purple 7 to
    10, green 11. After the setup, no column is empty.
- **Paired `-` and `/`:** a horizontal command is safe inside a loop when an empty column sits
  next to the lane and every branch undoes the move. A `-` moves yellow one column west and a `/`
  moves yellow one column east, so a branch that runs a `-` also runs a `/`.
  - **Dummy partner:** when the arithmetic needs only one of the two commands, `w - 0` or `t / 1`
    is the partner.
  - **Day 1:** a `/` can come before the paired `-`, so yellow steps one column east or west and
    straight back to column 4.
  - **Day 2 and Day 11:** every `-` comes before the `/` paired with that `-`, so yellow never
    enters column 5. Before a lone `/ 2`, Day 11 runs a `- 0`.
  - **Day 12:** yellow's home is column 3, and a `/ 1` follows every `-`, so yellow stays in
    columns 2 and 3.
  - **Division outside loops:** Day 6 keeps yellow in columns 2 and 3 outside the loops too. Each
    division there runs on `x - 0`, so yellow steps west before the division steps east.
  - **Formulas with both commands:** `(p + 6 - c) / 6` in Day 2, and `(6 - D) / 2` and
    `(1 - sign) / 2` in Day 11.
- **Array reads inside loops:** a read (`orange right one`) moves orange one column east. The
  orange commands that move west are a finish (`orange left one`, one column) and `<`
  (`orange left two`, two columns), so Day 12 reads in pairs and follows each pair with one `<`.
  Orange steps from column 4 to column 6 and back to column 4. Finishing INFO and the first table
  moves orange from column 6 to 4 before the first read.
  - **Test in the `<` form:** where the program needs a test anyway, `gen.py` writes that test
    with `<`: `0 < entry` asks whether a table entry is above 0, and `1024 < row offset` asks
    whether a cell is a border cell.
  - **Dummy `<`:** where no test is due, `0 < 0` and a bool drop (`DUMMY_LT`, 6 commands) bring
    orange back to column 4.
  - **Read before a finish:** outside the loops, each level reads element 0 of the old table once
    and drops the element, so the finish of the new table brings orange back to column 4.
  - **Alternating tests:** Day 6's walk over the sorted keys reads one key per entry of a light and
    tests every key. Entries 0 and 2 test with `>` and entries 1 and 3 test with `<`, so each pair
    of reads ends on a `<` and the walk needs no dummy test.
- **Lane check:** `Program.check_lanes` in `stones_lib.py` runs on every `write`. It fails if red,
  orange, green or blue moves horizontally inside an `if` or loop, if yellow strays more than one
  column from home, or if a branch or loop body leaves yellow away from where the block started.
  A branch that ends in `Program.halt` is exempt. `Day12Program` in `Day-12/Stones/gen.py`
  replaces that check for Day 12: inside a block yellow may use columns 2 and 3 and orange
  columns 4 to 6, and every branch and loop body has to return both stones to the columns where
  the block started. `Day6Program` in `Day-06/Stones/gen.py` checks those two lanes on every move
  of yellow and orange, outside blocks too.

## Purple drift

Purple's vertical moves never matter, because no other stone enters purple's columns. Purple's
horizontal moves need tracking:

- **West moves:** a loop's `purple left` moves purple one column west, once, on entry.
- **East moves:** a loop's `purple right` moves purple one column east each time the loop goes
  around again, and never on the pass that leaves the loop.
- **Ifs:** `purple up` and `purple down` move purple up and down, and the `purple right` that
  closes an `if` compiles to no command, so an `if` never moves purple sideways.
- **Nudge:** `red up one red down one orange up two purple left purple right orange up one` is a
  `while` on `false` (0 == 1). Purple moves one column west, the empty body never runs, and the
  skip after the false entry condition swallows the trailing `orange up one`.
- **Nudged loop:** Day 1 puts the nudge inside the loop exit, so every pass that goes around again
  moves purple west once and east once. A whole loop then moves purple one column west, and purple
  visits two columns while the loop runs.
- **Nesting:** an outer loop whose body runs exactly one nudged inner loop per pass leaves out its
  own nudge, since the inner loop's step west cancels the outer loop's step east. Day 1's main
  loop works this way around the ring-spinning loop, and Day 11 part 2's instruction loop works
  this way around the loop over the ring.
- **East shift:** `Program.east_shift` moves purple one column east: four bools (false, then
  three trues) feed a loop with an empty body that goes around twice without a nudge. A nudged
  loop followed by an east shift leaves purple in the column where the loop started; a test with
  `stones -f` showed purple back in its starting column. An east shift runs 18 commands.
- **Balanced loops:** a nudged loop followed by an east shift moves purple nowhere, so balanced
  loops repeat and nest freely, and one branch of an `if` can hold balanced loops while the other
  branch holds no loop. Day 12 balances every loop, because an `if` decides whether each walk
  runs, so the number of inner loops per pass of the room loop varies.
- **Column budget:** every nudged loop leaves purple one column west of where the loop started,
  and purple visits one more column west while the loop goes around.
  - **Day 1:** three loops in a row, with the spin loop nested inside the main loop and an east
    shift after the first loop, use columns 6 to 10.
  - **Day 2 and Day 11 part 1:** a single nudged loop uses columns 8 to 10.
  - **Day 11 part 2:** a main loop around a nudged loop over the ring uses columns 7 to 10.
  - **Day 12:** balanced loops nested n deep use n + 2 columns: the column where purple starts,
    one column per level of nesting, and one column for the nudge of the innermost loop. The room
    loop and the loops of a walk nest two deep and use columns 7 to 10.

## Stack idioms

Costs are in commands.

- **Constants:** 0, 1, 4, 5, 8 and 9 cost 1 command each. Others combine those with `+`, `*` and
  dup: 2 is `1 1 +` (3), 3 is `1 1 + 1 +` (5), 10 is `1 9 +` (3), 1000 is `5 5 * 5 * 8 *` (7),
  1024 is `4 8 * dup *` (5). `const(n)` in `stones_lib.py` finds the shortest chain of this kind
  by breadth-first search. A negative number needs a `-`, paired with a `/`.
- **Swap:** `1 roll` (2).
- **Roll 2:** `1 dup + roll` (4), turning `a b c` into `c a b`.
- **Roll costs:** a roll costs the depth's constant plus the `green up`: 2 commands for depths 1,
  4, 5, 8 and 9; 4 commands for depths 2, 6, 10, 12, 13 and 14; 6 commands for depths 3, 7 and 11.
- **Dig:** k rolls of depth k bring the value at depth k to the top. Depths 1, 4 and 5 are cheap
  because their constants cost 1 command; depth 3 costs 18 commands.
- **Lift:** `lift(d)` in `stones_lib.py` brings the value at depth d to the top by the shorter of
  two routes: the dig, or d rolls of depth d + 1, a swap, and another roll of depth d + 1. The
  second route needs a value below depth d. Depth 3 costs 10 commands and depth 7 costs 18.
- **Bury:** one roll buries the top value at any depth, while a lift from depth d takes d rolls
  (24 commands from depth 6). Day 11 and Day 12 order each stretch of work so that the next value
  needed is already on top, and a value that has done its work goes down with one roll.
  `Frame.bury(d)` buries the top value d deep, and `Frame.sink` buries the top value under every
  named value.
- **Over:** swap, dup, roll 2 (7), turning `a b` into `a b a`.
- **Copy:** a lift, a dup and a roll of depth d + 1 put a copy of the value at depth d on top.
  Depth 4 costs 11 commands. `Frame.copy` copies a value by name.
- **Last use:** every use of a value except the last use takes a copy, and the last use takes the
  value with a lift, so the value needs no drop. `add_pairs` in `Day-11/Stones/gen.py` uses up
  `u`, `sign`, `D` and `k` with lifts.
- **Number drop:** `0 * +` (3) adds `top * 0` to the value below, so the value below has to be a
  number. Bools need the bool drop from the control flow section. Where an array sits below, Day
  12 lifts a number, swaps that number under the value to drop, and drops the value into the
  number.
- **Zero drop:** a value known to be 0 goes away with a single `+` into the number below. Day 11
  drops the pair counter with a `+` after the counter reaches 0.
- **Drop for a value of any type:** `9 ==` compares the top value with a number and leaves a bool,
  and a bool drop removes the bool: 5 vertical commands. Day 3 part 2 drops a number this way, and
  Day 4 drops each barcode's array this way, since an array compared with a number gives `false`.
- **Sum drop:** m numbers on top of the stack fold into one number with m - 1 `+` commands, and
  `0 * +` drops the sum: m + 2 commands in place of 3m. Day 11 drops five scalars with 7 commands.
- **Two rolls in a row:** Day 11 part 2 buries a pair `d p` under the ring with the stack laid out
  as `D d D p D`. `1 +` and `green up` send `p` down D + 1 places, and the next `green up` finds
  the second copy of D on top and sends `d` down D places. No command runs between the two rolls.
- **True and false:** `0 dup ==` and `0 1 ==` (3 each).
- **Comparisons:** `>` is a vertical command and `<` is a horizontal command, so tests use `>`.
  With x on top, `0 >` (2) tests `0 > x`, and `0 swap >` (4) tests `x > 0`. A `<` appears only
  where orange has to step west (see the Field lanes section).
- **At least 0:** `dup 0 swap 1 + >` (7) leaves `c` and the bool `c + 1 > 0`, using only vertical
  commands, since `<` and not are horizontal. Day 2 uses this test for the `-1` end marker.

## Data structures

### Rings on the stack

- **Counter ring:** Day 1 keeps its counters on the stack as a circle of 200 values, with 2 state
  values above the top of the circle. One spin digs the top value out from under the state and
  buries it at the bottom with a roll of depth 201 (199 other values plus the 2 state values).
  The program tracks the label p of the value on top; reaching label w takes (w - p) mod 200
  spins.
- **Packed words:** each circle value holds 5 counters of 12 bits, so counter j of a word is
  (word / 4096^j) mod 4096, and adding 4096^j adds 1 to counter j. An if-chain builds 4096^j
  (`if j > k` for k from 0 to 3, each multiplying by 4096), so no loop is needed. The final pass
  peels counters off with a divide-and-mod macro (`DIVMOD_SLOT` in `Day-01/Stones/gen.py`).
- **Growing ring:** Day 11 part 2 keeps a ring of pairs whose length changes. The stack holds
  D = 2 * pairs + 6, the roll depth that puts a value under the whole ring. The program hands D to
  `green up` and adds 4 to D when the ring gains two pairs. Between turns the ring is the top of
  the stack with D above the ring, so two new pairs join the ring by staying on top of the stack.
  The pair counter of each turn comes from D, so the stack holds the length of the ring once.
- **Sinking scalars:** while Day 11 part 2 turns the ring, the pair in hand sits on top, the 7
  scalars of the turn sit under the pair, and the next pair sits under the scalars. Each pair uses
  each scalar once, in a fixed order, and then rolls the scalar under the next pair (depth 8 to
  12). After the pair in hand goes to the bottom of the ring, the next pair is on top with the
  scalars under that pair, so no dig crosses the scalars.
- **Spare pairs:** the Day 11 ring starts with two pairs of zeros. A pair of zeros changes no
  count, the ring always has a next pair for the scalars to sink under, and the loop over the ring
  runs at least once.

### Arrays

- **Read-only tables:** Day 12 keeps INFO (8 entries per cell of every grid) and the current table
  of distances as finished arrays on top of the stack, and reads both arrays with
  `orange right one`. On the puzzle input INFO holds 254,024 values and a table holds 576 values.
  INFO holds every cell of the input, so levels 1 to 9 walk the same diagrams again without
  another read of the input.
- **Array in progress as the output:** each level's new table builds up as the array in progress,
  one `orange down one` per entry, while the walks read the previous table. The array in progress
  sits outside the stack, so no roll has to step around the growing table. Only one array is in
  progress at a time, so the program finishes INFO before the first table starts.
- **New table per level:** no command changes a finished array, so each level appends all 16
  entries of every room again. After the finish, a swap and a roll of depth 4 put the old table
  under `ROOMS`, and the old table stays there until the program ends.
- **Flat table rows:** a table is one array with 16 entries per room, and entry
  `16 * room + 4 * s + t` joins side s of the room to side t. INFO gives a walk the row offset
  `16 * type + 4 * s` for a cell's type and the side by which the walk enters the cell, and the
  walk adds 0 to 3 for the four reads of the row.
- **Lookups stored while reading:** the loop that reads the cells appends two INFO entries for
  each cell and side: the cell's table row offset for that side, and the INFO index of the cell.
  A frame of the walk holds an INFO index, so a step of the walk takes two INFO reads, four table
  reads and additions of constants. The walk never multiplies or divides to find a cell, a side or
  a row.
- **Neighbors as constant offsets:** the child frame through a side is the cell's INFO index plus
  a constant: -6, 8, -162 or 172 for L, R, U and D on the 21 by 21 grid. The constant covers both
  the step to the next cell and the side by which the walk enters that cell.
- **Border cells:** `Day-12/Stones/shape.py` pads every grid with a ring of border cells, so a
  step off the grid lands on an INFO entry and the walk tests no bounds. Room types stay below 64
  and border types start at 100, so the test `1024 < row offset` tells a border cell from a room
  cell. The border cell beyond the middle of each wall has a type of its own (100 plus the side),
  so one `==` against a constant tells whether the walk has reached its target.
- **Zero for no link:** Day 12 stores each distance plus 1 and uses 0 for "no passage", so the test
  for a passage is `> 0` with a 1-command constant, and the final answer subtracts the 1. The 1 is
  the step through the doorway into the next cell, so a child frame's distance is the frame's
  distance plus the entry. The entry from a side to the same side is 0, so a walk never turns back
  through the doorway by which the walk entered a cell, and the walk has no test for that doorway.
- **Indexes waiting under the array:** a read needs the index on top and the array directly under
  the index. For the four reads of a table row, Day 12 puts three indexes under the table and the
  fourth index on top. After each read the program buries the entry and swaps the next index over
  the table.
- **Distinct values of a finished array:** a value counts once, at its first index. A search from
  index 0 for the value at index x stops at x at the latest, so the search needs no bounds test.
  Day 5 part 1 keeps each value of V whose search stops at the value's own index, following
  `first_copies()` in `Day-05/Python/solution_bare.py`. Each step of the search reads V[y] and
  V[x] and runs a dummy `0 < 0`, which keeps orange in its lane.
- **Do-nothing choice:** Day 5 part 1 adds a `[*1]` button, which leaves the display alone, so
  each level of presses keeps every value of the level before it, and three levels of one press
  each cover every sequence of at most three presses.
- **Merge sort:** a bottom-up merge sort keeps to one array in progress. Each pass reads the
  finished array, whose runs of width w are sorted, and appends runs of width 2w to the array in
  progress, so log2(n) passes sort n values. Day 5 part 2 runs the passes and the merges as one
  loop. The pair of runs R[i:mid] and R[mid:hi] is kept as na = i - mid and nb = j - hi, so the
  pair ends when na + nb == 0, and the finish of a pass sits inside the branch for the end of a
  pair. `merge_sort()` in `Day-05/Python/solution2_bare.py` is the Python model, and its merge
  test guards both reads with a flag (see Control flow).
- **Seen table over a bounded range:** no command changes a finished array, so a table of seen
  values can't flip one entry. Day 5 part 2 keeps a table of 10,000 entries of 0 or 1 and
  rebuilds the table once per level of a breadth-first search, following `solve2()` in
  `Day-05/Python/solution2_bare.py`. The press loop reads the old table, so only values the table
  lacks join the array that the merge sort sorts. The level's new values, sorted and without
  repeats, merge with the old table in one walk from 0 to 9,999. The Day 5 puzzle input takes 13
  levels, so the rebuilds append 130,000 entries.
- **Neighbor table from a wire list:** no command changes a finished array, so a table indexed by
  light can't gain one wire at a time. Day 6 appends each wire a-b twice, as a * 4096 + b and
  b * 4096 + a, merge-sorts the 6,561 keys, and walks the sorted keys once. Each pass of the walk
  appends the 4 entries of one light ID: the light's neighbors, then zeros. With
  nt = -4096 * (light + 1), a key belongs to the light when key + nt < 0, and the entry is
  key + nt + 4096, so the walk only adds. `adjacency()` in `Day-06/Python/solution_bare.py` is the
  Python model.
- **Stop key:** Day 6 appends 4096 * 4096 before the sort. The stop key sorts last, so the walk
  can read the key after the last wire of any light, and the walk's loop test compares the key
  index with 2e, the index of the stop key, with no read.
- **Light 0 as the missing neighbor:** no light has ID 0, so the 4 entries of light 0 are zeros.
  A zero entry used as a light reads those zeros, and the Day 6 walk along the edge of the grid
  adds a missing neighbor as 0 with no test.

### Grids from neighbor sums

Day 6 lays out a square grid of lights from a table of each light's neighbors, one row at a time,
with no search and no table of visited lights. `first_row()` and `next_row()` in
`Day-06/Python/solution_bare.py` are the Python models.

- **Row rule:** the light below x is the sum of x's 4 entries, minus the lights above, west and
  east of x. The rule takes one `-` per light and no comparison.
- **Zero border:** each row has a 0 at both ends, and a row of n + 2 zeros sits above row 0, so
  the row rule needs no test at the edges of the grid.
- **Edge walk:** row 0 runs from a corner, a light with 2 wires. The next light of row 0 is the sum
  of the current light's neighbors with fewer than 4 wires, minus the light before. At the corner,
  the corner's first neighbor stands in as the light before, so row 0 takes the other neighbor.
- **Side from the walk:** the edge walk stops at the next corner and counts the lights of row 0,
  which gives the side n with no square root.

### Frames of a depth-first walk

- **Frame stack:** a Day 12 walk keeps its frames, two values each (a distance and an INFO index),
  directly under INFO and the table. Taking up a frame needs a roll of depth 2 and a swap, and
  pushing a child frame sinks its two values under at most 8 working values. On the puzzle input
  at most 58 frames sit on the stack at once, and the whole stack never holds more than 137
  values.
- **Sentinel frames:** each Day 12 walk starts with a bottom frame, a sentinel frame and the first
  frame, the middle cell of the starting side at distance 0.
  - **Sentinel frame:** the sentinel has distance 0 and points at an INFO entry that holds the row
    offset of the walk's target. A walk that runs out of frames takes up the sentinel, the
    stopping test fires, and the walk's result is 0, the value for "no passage". The walk loop
    needs a single stopping test.
  - **Bottom frame:** the bottom frame's index is 9^8 (`9 dup * dup * dup *`, 7 commands), above
    every INFO index. The drain loop after the walk pops frames until the drain loop pops the
    bottom frame, so the first pass of the drain loop always has a frame to pop.
- **Child order:** the walk pushes the child through the target side last, so the walk takes up
  that child first.
- **Trees:** the walk keeps no record of the nodes it has visited, so the passages have to form a
  tree. A walk on passages that form a loop would never end. `shape()` in
  `Day-12/Python/solution_stones.py` checks the passages from every middle doorway for loops
  before stones reads the input.
- **Walk results under the arrays:** each walk leaves its result on top, and one roll puts the
  result under INFO and the table. After a room's six walks, the 16 appends copy each result
  twice, once per direction, and append a 0 for each side to itself.

### Keys and rankings

- **Pair encoding:** count * 1024 + ID packs two numbers into one, so a single comparison orders
  by count, then by ID. A mod at the end recovers the ID.
- **Packed positions:** Day 6 part 2 keeps g = 4096 r + c for the row r and column c of each light
  it needs. A counter gains 1 per column and 4096 - n at the end of each row, so each match copies
  the counter, and the program splits each g into r and c once, after the last row.
- **Reversed ranking:** Day 1 part 2 turns each count c above 0 into 4096 - c before packing, so
  the same "bigger key wins" insert finds the least common IDs, and IDs with a count of 0 never
  win. The `-` is paired with a `c / 1` inside the same branch.
- **Top three:** a compare-and-swap (`over over >`, then an if that swaps) puts the larger of the
  top two values underneath. Inserting y into sorted `A B C` takes three compare-and-swaps, one
  number drop and three roll 2s.

### Input and output

- **End marker:** for Day 1 the shell appends a `-1` line, and the program treats a negative number
  as the end of input. Day 11's numbers end with a 0 where the next instruction's sign would be,
  and a sign is 1 or -1. `Day-02/Stones/shape.awk` prints a `-1` after the last color, and colors
  are 0 to 5.
- **Counts first:** Day 12's numbers start with the room count and the grid size, so the program
  reads exactly `ROOMS * 882` cells and needs no end marker. Day 6's numbers start with the wire
  count, and the programs read exactly two light IDs per wire.
- **Last pass as an instruction:** on the end marker Day 11 part 2 runs one more turn with a
  made-up instruction (`side = 1`, `limit = 2027`), and the count that turn produces is the
  answer, so the program needs no second loop over the ring.
- **Bad input:** printing the value, then `0 1 /`, stops the program with a divide-by-zero error.
  Day 1 stops this way on an ID of 1000 or more, and Day 12 stops this way on a grid size other
  than 21.
- **Newline:** `blue left` prints a character but moves blue horizontally. Day 1 prints the answer
  with `blue up`, moves green one column west, then prints character 10.
- **Character between numbers:** `blue right` swaps the top two values and moves blue one column
  east. Day 6 part 2 prints x, moves green to column 10, and prints a comma with `blue left`,
  which takes blue to column 11. A 0 and a `blue right` bring blue back to column 0 with y on top,
  and the program prints y and character 10.

## Checking a program

- **Syntax:** `stones -v program.stn` parses and compiles without running.
- **Collisions:** `stones -o` logs `pushed` or `blocked` whenever stones meet; counting those
  lines with `grep -c -E 'pushed|blocked'` on a full run should give 0.
- **Comments:** stones runs every whitespace-separated keyword, comments included, so
  `Program.emit` rejects any comment that contains a keyword (`one`, `up` and color names are the
  usual slips). A comment glued to a command also breaks the command: `green upnew` loses its
  `up`, so `Program.write` puts two spaces before every comment.
- **Reference answers:** a random test that feeds the same input to the stones program and to a
  Python version catches arithmetic slips the trace check misses.
  - **Day 1:** both programs passed 29 random cases, including IDs 0 to 4 (a single packed word)
    and 999.
  - **Day 2:** the program matched `Day-02/Python/solution_stones.py` on 400 random programs of 0
    to 1,000 colors, some of them split across lines.
  - **Day 11:** both programs matched `Day-11/Python/solution.py` on 1,500 random programs of 1 to
    60 lines.
  - **Day 12:** the program matched `Day-12/Python/solution_stones.py` with each of the 36 rooms
    as the start room after 2, 5 and 10 levels.
  - **Day 6:** part 1 matched `Day-06/Python/solution_bare.py` on 43 random grids with odd sides
    from 3 to 21. Part 2 matched `Day-06/Python/solution2_bare.py` on 37 random grids, each with a
    random rotation, flip, scale from 1 to 3 and offset, from programs that `build2()` wrote with
    each grid's placed lights and target.
- **Overflow check:** stones wraps on overflow without an error (see Interpreter facts), so the
  largest integer a Python model holds tells whether a port fits in 64 bits. A `sys.settrace`
  function that recorded every integer local and return value of the Day 5 Python models found
  the answer itself as the largest integer: 22,644 for part 1 and 39,659,180 for part 2, far
  below 2^63. The same trace on the Day 6 Python models found the stop key, 16,777,216, as the
  largest integer.
- **Named values:** `Frame` in `stones_lib.py` keeps a name for each value near the top of the
  stack. Each `Frame` method (`push`, `pop`, `op`, `dup`, `swap`, `bury`, `sink`, `lift`, `copy`)
  returns commands and updates the names, so `gen.py` asks for a value by name and `Frame` works
  out the roll depth.
- **Names at the end of a block:** `Day-11/Stones/gen.py` and `Day-12/Stones/gen.py` save the
  names at an `if`, start each branch from the saved names, and assert that the two branches end
  with equal lists of names. Both files also assert the names at the end of a loop body, so a body
  that leaves the stack in another order stops `gen.py` before any stones program runs.

## Composing algorithms

### Program shapes

The programs so far take five shapes. Values that a program changes at every step and visits in a
fixed order sit in a ring on the stack. Values that a program writes once and reads in any order
sit in an array.

- **Running values over a stream (Day 2, Day 11 part 1):** the stack holds a few numbers, one
  loop reads the input, and each `blue down` sits inside the arithmetic that uses the number, so
  no input waits on the stack. `Day-11/Stones/shape.awk` prints the four numbers of an instruction
  in the order in which the program uses the four numbers. Day 11 part 1 computes the new `acc`
  before the test, and each branch of the `if` drops either the old `acc` or the new `acc`.
- **Ring with a fixed length (Day 1):** 200 packed words of counters stay on the stack for the
  whole run. Each input line spins the ring to the word for that line's ID, so the cost is the
  number of spins times the length of the ring.
- **Ring visited in full (Day 11 part 2):** each instruction changes every pair, so the program
  turns the whole ring once per instruction: the program works on the pair on top, then buries
  that pair under the ring. The ring grows from 2 pairs to 172 pairs on the puzzle input.
- **Arrays over a stack of frames (Day 12):** values that the program writes once and reads in
  any order sit in arrays, and work still to do sits in frames under the arrays. The stack never
  holds more than 137 values on the puzzle input, while INFO holds 254,024 values.
- **Arrays in a chain (Day 6):** each array fills while the program reads the array before it:
  the keys, each pass of the merge sort, the neighbor table, and then each row of the grid while
  the program reads the two rows above. A few scalars sit on the stack under the arrays.

### Costs

- **Command and roll costs:** on the release build a command other than a roll takes about 27
  nanoseconds, and a roll takes about 90 nanoseconds plus about 5.5 nanoseconds for each value of
  depth. Timing loops with rolls of depth 0 to 1000 gave the first and third rates, and the three
  long runs below gave the 90 nanoseconds. A swap is a push and a roll of depth 1 and takes as
  long as 4 or 5 other commands, and a roll of depth 200 takes as long as about 45 other commands.
- **Three long runs:** on the puzzle inputs the three rates give 0.43 seconds for Day 1 part 1,
  0.13 seconds for Day 11 part 2 and 0.94 seconds for Day 12.
  - **Day 1 part 1:** 5.8 million commands, 671,000 rolls with a total depth of 41 million, and a
    measured 0.45 seconds. Roll depth takes about half of the run time.
  - **Day 11 part 2:** 1.8 million commands, 449,000 rolls with a total depth of 10 million, and a
    measured 0.14 seconds. Roll depth takes about two fifths of the run time.
  - **Day 12:** 22.6 million commands, 4.3 million rolls with a total depth of 11 million, and a
    measured 0.91 seconds. Roll depth takes about 6% of the run time, and the number of rolls
    takes about two fifths of the run time.
- **Deep rolls:** a roll of depth d moves d values. With a circle of 1000 values, one Day 1 spin
  took about 6.5 microseconds (6.6 seconds over about 1 million spins). Trimming a spin from 35
  commands to 25, while the circle grew from 1000 to 1023 values, made the run 9% slower, so the
  moving outweighs the commands around the roll. Packing the circle down to 200 values cut the run
  to 0.44 seconds. In a program that rolls a ring, total roll depth (spins times depth) is the
  number to shrink.
- **Shallow rolls:** no roll in Day 12 goes deeper than 14, and 1.7 million of the 4.3 million
  rolls are swaps. Each roll takes as long as about 4 other commands, so in a program with a
  shallow stack the numbers to shrink are the commands per frame and, among those commands, the
  rolls.
- **Work per pair:** Day 11 part 2 spends 95 commands on a pair that stays and 112 commands on a
  pair that moves, whatever the ring's length, and rolls a value under the whole ring twice per
  pair. A 167-line input with a ring of up to 172 pairs takes 168 turns, 16,502 pairs, 1.8 million
  commands and 0.14 seconds.
- **Sort cost:** on the Day 6 puzzle input part 1 runs 18.2 million commands in 1.3 seconds, and
  the merge sort of 6,561 keys takes 17.1 million of those commands: 13 passes at about 200
  commands per key per pass. The walk that builds the neighbor table takes 670,000 commands, and
  the 20 rows down to the middle row take about 250,000.
- **Work per frame:** a Day 12 walk spends about 65 commands on a border cell's frame, and 145
  commands plus about 40 per child frame on a room cell's frame with its four table reads. Both
  counts include the 8 commands of the continue test and the nudge. The puzzle input takes 864
  walks, 102,385 frames, 22.6 million commands and about 0.9 seconds in stones, after about 0.5
  seconds in `shape.py`.

### Stack layout

- **Working set:** macros such as the top-three insert touch only the top 4 values, so state parked
  deeper survives the insert. Day 1's final pass parks the next ID and the rest of the current word
  under `A B C` with rolls of depth 5 and 6, runs the insert, then rotates them back up with three
  rolls of depth 4.
- **Several structures on one stack:** only the top structure is cheap to reach, because digging
  a value out from depth k takes k rolls of depth k. The structure the program spins on goes on
  top, with scalars parked directly above the spinning structure.
- **Layers by loop:** Day 12 stacks its values in the order of its loops. From the top down, the
  stack holds the working values of the frame in hand, the table and INFO, the frames of the walk,
  the room's walk results and counters, `ROOMS` and `T16`, and the old tables. A loop works on its
  own layer and the arrays, so no roll in Day 12 goes deeper than 14.

### Program size

- **Small lookups:** an if-chain on a small index replaces a lookup table; Day 1 builds 4096^j
  with an if-chain.
- **Unrolled levels:** `Day-12/Stones/gen.py` writes its 10 levels one after another. A loop over
  the levels would need a fifth column for purple, and the Day 12 layout has no empty column. Each
  level also uses its own constants and its own code: level 0 walks the mundane grids and runs
  every walk, and levels 1 to 9 walk the diagrams and test the previous table before each walk.
  The program is 5,746 lines and 41,209 commands.
- **Unrolled entries:** Day 6's walk over the sorted keys writes out the 4 entries of a light one
  after another inside the loop over the light IDs, so the walk needs no inner loop.

### Arithmetic

- **Multipliers in place of branches:** `Day-11/Stones/shape.awk` turns signs and comparison
  directions into 1, -1 and 0, so the program multiplies where the puzzle text branches:
  `acc = sign * acc + add if side * acc < limit` covers every instruction.
- **Offset from a sign:** `(1 - s) / 2` is 0 for s = 1 and 1 for s = -1, and the `-` and the `/`
  pair up for yellow. Day 11 part 2 uses the formula on `sign` and on `side`.
- **Next multiple:** Day 2's robot moves from waypoint p to the next waypoint of color c, the
  smallest number above p that is c more than a multiple of 6: `c + 6 * ((p + 6 - c) / 6)`. Adding
  6 before the division keeps the dividend above 0, so the truncating division rounds down, and
  the one `-` pairs with the one `/`. The robot starts on waypoint 0, so p is also the distance.
- **Mod:** stones has no mod command, so `v mod m` for v of at least 0 is `v - v / m * m`, the
  arithmetic inside Day 1's `DIVMOD_SLOT`. Day 5's `[oct]` button peels base-8 digits with that
  mod and writes each digit at the next power of 10: `out += (v - v / 8 * 8) * place`,
  `place *= 10` and `v /= 8`, until v is 0.
- **Appending digits:** `v * 10^len(A) + A` appends the digits of A to v, and a v of 0 becomes A
  with no separate case. Day 5's `[A]` button works this way.
- **Digits from the left:** with p the smallest power of 10 above v (10 for v = 0, which shows
  one digit), the top k digits of v are `v / (p / 10^k)` while p is at least 10^k. Subtracting
  those digits times `p / 10^k` and dividing p by 10^k steps past the k digits, and p keeps
  counting any zeros that lead the remaining digits. Day 5's `[A->B]` button walks v this way,
  tests the top `len(A)` digits against A, and builds its result with `out * 10^len(B) + B` on a
  match and `out * 10 + d` for a single digit d otherwise.
- **Exact division:** Day 6 part 2 solves for the target by Cramer's rule (the formula for a 2 by
  2 system from cross products). The determinant divides each sum exactly, so the truncating
  division of stones gives the same result as the floor division of the Python model, below 0 as
  well.

### Input shaping

- **One number per line:** stones reads one integer or bool per line, so `Day-11/Stones/shape.awk`
  turns each puzzle line into four numbers before stones reads the input.
  `Day-02/Stones/shape.awk` turns each character of the input into a number, one per line: the
  character's place in `roygbv`.
- **Grid input:** `Day-12/Stones/shape.py` checks the Day 12 input with
  `Day-12/Python/solution_stones.py`, pads every grid with a ring of border cells, and prints the
  counts first. The stones program itself checks only the grid size.
- **Fixed-width records:** `shape()` in `Day-05/Python/solution_bare.py` prints five numbers per
  button whatever the button's kind: kind, A, 10^len(A), B and 10^len(B), with 0 and 1 in the
  fields that a kind leaves unused. Button k starts at index 5k of one array, and the powers of 10
  come from the label text, so stones never counts digits and a label such as `[05]` keeps its
  leading zero.
- **Python version first:** `Day-02/Python/solution_stones.py` and
  `Day-12/Python/solution_stones.py` solve the puzzle with what stones has: a stream of integers,
  arrays that the program fills once and then reads by index, and a list of frames in place of
  recursion. The stones program follows that Python version, and the random tests compare the
  stones program with that Python version.

## Untested strategies

No stones program here has tested these strategies:

- **Counting sort:** after counting, walk the labels in order and print each label as many times as
  its count, with a balanced inner loop per label.
- **Insertion sort:** spin a sorted circle to the insertion point, bury the new value there, and
  keep spinning to the starting point, at about N spins per insertion.
