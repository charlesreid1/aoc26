# Stones patterns

Patterns for writing [stones](https://github.com/zphixon/stones) programs, for the interpreter at
commit 5bbcf39. The facts below come from reading `src/lib.rs`, `src/vm.rs` and `src/field.rs`,
and from small test programs run on a release build. `stones_lib.py` implements most patterns as

Python helpers. `Day-01/Stones/gen.py`, `Day-02/Stones/gen.py` and `Day-11/Stones/gen.py` build
the Day 1, Day 2 and Day 11 solutions from those helpers. The last section lists separately the
strategies that no stones program here has tested.

Stack pictures list values bottom to top, so in `a b` the value `b` is on top.

## Interpreter facts

- **Operand order:** math and comparisons pop the top value as the left operand. On `a b`,
  `yellow left` gives `b - a`, `yellow right` gives `b / a`, `orange down two` gives `b > a`, and
  `orange left two` gives `b < a`.
- **Roll:** `green up` pops a depth `d` and buries the new top value `d` places down, so `1 roll`
  swaps the top two values and `2 roll` turns `a b c` into `c a b`. A depth of 0 or less pops `d`
  and changes nothing else.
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
- **Arrays:** `orange up one` starts an array in progress, `orange down one` pops the top value
  and appends it to the array in progress, and `orange left one` pushes the finished array. Only
  one array is in progress at a time, and starting an array drops the one in progress.
  `orange right one` pops an index and pushes that element, leaving the array under the element;
  an index out of range crashes the interpreter. A roll moves an array without copying it, while
  `dup` copies the whole array.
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
  is `1 ==` (2 commands), so no branch has to build a bool.
- **Read-ahead loop:** Day 2 reads the first number before the loop and tests the number for the
  entry condition, then reads the next number at the end of the body and runs the same test as
  the continue test. An input with only the end marker skips the body, and the `orange up one`
  after the loop is the command the false entry condition skips.

## Field lanes

The field is 12 columns by 6 rows and wraps at the edges. Stones collide when a move enters an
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
  where the order of moves is fixed. Day 1's setup sends green east to column 11 with three nots
  and orange west to column 1 with two `<` comparisons plus a start and finish of an empty array.
  The leftover bools and array stay at the bottom of the stack and are never popped.
- **Day 1 layout:** blue in column 0, orange 1, red 2, yellow 3 to 5, purple 6 to 10, green 11.
- **Day 2 layout:** the same columns as Day 11 part 1: blue in column 0, orange 1, red 2,
  yellow 3 to 4, purple 8 to 10, green 11. Each color runs one `-` and then one `/`.
- **Paired horizontal moves:** a horizontal command is safe inside a loop when an empty column sits
  next to the lane and every branch undoes the move. Day 1 pairs each `-` with a `/` (`t / 1`
  or `w - 0` when the arithmetic needs only one of the two), so yellow steps one column east or
  west and straight back to column 4.
- **Day 11 layout:** blue in column 0, orange 1, red 2, yellow 3 to 4, purple 7 to 10, green 11.
  Every `-` in Day 11 comes before the `/` paired with that `-`, so yellow never enters column 5.
- **Day 12 layout:** blue in column 0, red 1, yellow 2 to 3, orange 4 to 6, purple 7 to 10, green
  11. Day 12 reads arrays inside loops: every two reads (`orange right one`, one column east each)
  come before a `<` (`orange left two`), either a real comparison or a dummy `0 < 0`, so orange
  stays in columns 4 to 6. Finishing INFO and the first table moves orange from column 6 to 4.
- **Lane check:** `Program.check_lanes` in `stones_lib.py` runs on every `write`. It fails if red,
  orange, green or blue moves horizontally inside an `if` or loop, if yellow strays more than one
  column from home, or if a branch or loop body leaves yellow away from where the block started.
  A branch that ends in `Program.halt` is exempt.

## Purple drift

Purple's vertical moves never matter, because no other stone enters purple's columns. Purple's
horizontal moves need tracking:

- **West moves:** a loop's `purple left` moves purple one column west, once, on entry.
- **East moves:** a loop's `purple right` moves purple one column east each time the loop goes
  around again, and never on the pass that leaves the loop.
- **Nudge:** `red up one red down one orange up two purple left purple right orange up one` is a
  `while` on `false` (0 == 1). Purple moves one column west, the empty body never runs, and the
  skip after the false entry condition swallows the trailing `orange up one`.
- **Nudged loop:** Day 1 puts the nudge inside the loop exit, so every pass that goes around again
  moves purple west once and east once. A whole loop then moves purple one column west, and purple
  visits two columns while the loop runs.
- **Nesting:** an outer loop whose body runs exactly one nudged inner loop per pass leaves out its
  own nudge, since the inner loop's step west cancels the outer loop's step east. Day 1's main
  loop works this way around the ring-spinning loop.
- **East shift:** `Program.east_shift` moves purple one column east: four bools (false, then
  three trues) feed a loop with an empty body that goes around twice without a nudge. A nudged
  loop followed by an east shift leaves purple in the column where the loop started; a test with `stones -f`
  showed purple back in its starting column.
- **Column budget:** every nudged loop leaves purple one column west of where the loop started,
  and purple visits one more column west while the loop goes around. Day 1 runs three loops in a
  row, with the spin loop nested inside the main loop, and an east shift after the first loop, so
  purple uses columns 6 to 10. Day 11 part 1 runs a single nudged loop in columns 8 to 10, and
  part 2 runs a main loop around a nudged loop over the ring in columns 7 to 10.

## Stack idioms

Costs are in commands.

- **Constants:** 0, 1, 4, 5, 8 and 9 cost 1 command each. Others combine those with `+`, `*` and
  dup: 2 is `1 1 +` (3), 3 is `1 1 + 1 +` (5), 10 is `1 9 +` (3), 1000 is `5 5 * 5 * 8 *` (7),
  1024 is `4 8 * dup *` (5). `const(n)` in `stones_lib.py` finds the shortest chain of this kind
  by breadth-first search. A negative number needs a `-`, paired with a `/`.
- **Swap:** `1 roll` (2).
- **Roll 2:** `1 dup + roll` (4), turning `a b c` into `c a b`.
- **Dig:** k rolls of depth k bring the value at depth k to the top. Depths 1, 4 and 5 are cheap
  because their constants cost 1 command; depth 3 costs 18 commands.
- **Lift:** `lift(d)` in `stones_lib.py` brings the value at depth d to the top by the shorter of
  two routes: the dig, or d rolls of depth d + 1, a swap, and another roll of depth d + 1. The
  second route needs a value below depth d. Depth 3 costs 10 commands and depth 7 costs 18.
- **Over:** swap, dup, roll 2 (7), turning `a b` into `a b a`.
- **Copy:** a lift, a dup and a roll of depth d + 1 put a copy of the value at depth d on top.
  Depth 4 costs 11 commands.
- **Number drop:** `0 * +` (3) adds `top * 0` to the value below. Bools need the bool drop from
  the control flow section.
- **Zero drop:** a value known to be 0 goes away with a single `+` into the number below. Day 11
  drops the pair counter with a `+` after the counter reaches 0.
- **True and false:** `0 dup ==` and `0 1 ==` (3 each).
- **At least 0:** `dup 0 swap 1 + >` (7) leaves `c` and the bool `c + 1 > 0`, using only vertical
  commands, since `<` and not are horizontal. Day 2 uses this test for the `-1` end marker.

## Data structures

- **Counter ring:** Day 1 keeps its counters on the stack as a circle of 200 values, with 2 state
  values above the top of the circle. One spin digs the top value out from under the state and
  buries it at the bottom with a roll of depth 201 (199 other values plus the 2 state values).
  The program tracks the label p of the value on top; reaching label w takes (w - p) mod 200
  spins.
- **Packed words:** each circle value holds 5 counters of 12 bits, so counter j of a word is
  (word / 4096^j) mod 4096, and adding 4096^j adds 1 to counter j. An if-chain builds 4096^j
  (`if j > k` for k from 0 to 3, each multiplying by 4096), so no loop is needed. The final pass peels
  counters off with a divide-and-mod macro (`DIVMOD_SLOT` in `Day-01/Stones/gen.py`).
- **Spin counter:** Day 1 starts t at minus the number of spins needed and adds 1 per spin, so the
  loop test is `0 > t` (3 commands).
- **Pair encoding:** count * 1024 + ID packs two numbers into one, so a single comparison orders
  by count, then by ID. A mod at the end recovers the ID.
- **Reversed ranking:** Day 1 part 2 turns each count c above 0 into 4096 - c before packing, so
  the same "bigger key wins" insert finds the least common IDs, and IDs with a count of 0 never
  win. The `-` is paired with a `c / 1` inside the same branch.
- **Top three:** a compare-and-swap (`over over >`, then an if that swaps) puts the larger of the
  top two values underneath. Inserting y into sorted `A B C` takes three compare-and-swaps, one
  number drop and three roll 2s.
- **End marker:** for Day 1 the shell appends a `-1` line, and the program treats a negative number
  as the end of input. Day 11's numbers end with a 0 where the next instruction's sign would be,
  and a sign is 1 or -1. `Day-02/Stones/shape.awk` prints a `-1` after the last color, and colors
  are 0 to 5.
- **Growing ring:** Day 11 part 2 keeps a ring of pairs whose length changes. The stack holds
  D = 2 * pairs + 6, the roll depth that puts a value under the whole ring. The program hands D to
  `green up` and adds 4 to D when the ring gains two pairs.
- **Sinking scalars:** while Day 11 part 2 turns the ring, the pair in hand sits on top, the 7
  scalars of the turn sit under the pair, and the next pair sits under the scalars. Each pair uses
  each scalar once, in a fixed order, and then rolls the scalar under the next pair (depth 8 to
  12). After the pair in hand goes to the bottom of the ring, the next pair is on top with the
  scalars under that pair, so no dig crosses the scalars.
- **Spare pairs:** the Day 11 ring starts with two pairs of zeros. A pair of zeros changes no
  count, the ring always has a next pair for the scalars to sink under, and the loop over the ring
  runs at least once.
- **Last pass as an instruction:** on the end marker Day 11 part 2 runs one more turn with a
  made-up instruction (`side = 1`, `limit = 2027`), and the count that turn produces is the
  answer, so the program needs no second loop over the ring.
- **Read-only arrays:** Day 12 keeps INFO (8 entries per cell of every grid) and the current table
  of distances as arrays on top of the stack, and reads them with `orange right one`. Each level's
  new table builds up as the array in progress, one `orange down one` per entry, while the walks
  read the previous table.
- **Frame stack:** a Day 12 walk keeps its frames, two values each, directly under INFO and the
  table. Taking up a frame needs a roll of depth 2 and a swap, and pushing a child frame sinks its
  two values under at most 8 working values.
- **Sentinel frames:** each Day 12 walk starts with a bottom frame and a sentinel frame whose INFO
  entry matches the walk's target, so the walk loop needs a single stopping test, and a drain loop
  that stops at the bottom frame always runs at least once.
- **Zero for no link:** Day 12 stores each distance plus 1 and uses 0 for "no passage", so the test
  for a passage is `> 0` with a 1-command constant, and the final answer subtracts the 1.
- **Bad input:** printing the value, then `0 1 /`, stops the program with a divide-by-zero error.
- **Newline:** `blue left` prints a character but moves blue horizontally. Day 1 prints the answer
  with `blue up`, moves green one column west, then prints character 10.

## Checking a program

- **Syntax:** `stones -v program.stn` parses and compiles without running.
- **Collisions:** `stones -o` logs `pushed` or `blocked` whenever stones meet; counting those
  lines with `grep -c -E 'pushed|blocked'` on a full run should give 0.
- **Comments:** stones runs every whitespace-separated keyword, comments included, so
  `Program.emit` rejects any comment that contains a keyword (`one`, `up` and color names are the
  usual slips). A comment glued to a command also breaks the command: `green upnew` loses its
  `up`, so `Program.write` puts two spaces before every comment.
- **Reference answers:** a random test that feeds the same input to the stones program and to a
  Python version catches arithmetic slips the trace check misses. Both Day 1 programs passed 29
<<<<<<< HEAD
  random cases, including IDs 0 to 4 (a single packed word) and 999. The Day 12 program matched
  `Day-12/Python/solution_stones.py` with each of the 36 rooms as the start room after 2, 5 and 10
  levels. Both Day 11 programs matched
  `Day-11/Python/solution.py` on 1,500 random programs of 1 to 60 lines.
=======
  random cases, including IDs 0 to 4 (a single packed word) and 999. Both Day 11 programs matched
  `Day-11/Python/solution.py` on 1,500 random programs of 1 to 60 lines. The Day 2 program
  matched `Day-02/Python/solution_stones.py` on 400 random programs of 0 to 1,000 colors, some of
  them split across lines.
>>>>>>> 9a58b30 (add notes on day 2 and day 11 to stones patterns)
- **Named values:** `Frame` in `stones_lib.py` keeps a name for each value near the top of the
  stack. Each `Frame` method returns commands and updates the names, so `gen.py` asks for a value
  by name and `Frame` works out the roll depth. `Day-11/Stones/gen.py` asserts that both branches
  of an `if` leave the same names.

## Composing algorithms

- **Cost model:** a roll of depth d copies d values. With a circle of 1000 values, one Day 1 spin
  took about 6.5 microseconds (6.6 seconds over about 1 million spins). Trimming a spin from 35
  commands to 25, while the circle grew from 1000 to 1023 values, made the run 9% slower, so the
  copying outweighs the commands around the roll. Packing the circle down to 200 values cut the run to
  0.44 seconds. Total roll depth (spins times depth) is the number to shrink.
- **Balanced loops:** a nudged loop plus an east shift moves purple nowhere, so balanced loops
  nest and repeat freely, including several inner loops in one outer pass. Each nesting level
  takes purple about 1 column further west.
- **Working set:** macros such as the top-three insert touch only the top 4 values, so state parked
  deeper survives the insert. Day 1's final pass parks the next ID and the rest of the current word
  under `A B C` with rolls of depth 5 and 6, runs the insert, then rotates them back up with three
  rolls of depth 4.
- **Several structures on one stack:** only the top structure is cheap to reach, because digging
  a value out from depth k takes k rolls of depth k. The structure the program spins on goes on
  top, with scalars parked directly above the spinning structure.
- **Small lookups:** an if-chain on a small index replaces a lookup table; Day 1 builds 4096^j
  with an if-chain.
- **Input shaping:** stones reads one integer or bool per line, so `Day-11/Stones/shape.awk` turns
  each puzzle line into four numbers before stones reads the input. Signs and comparison
  directions become 1, -1 and 0, so the program multiplies where the puzzle text branches:
<<<<<<< HEAD
  `acc = sign * acc + add if side * acc < limit` covers every instruction.
- **Grid input:** `Day-12/Stones/shape.py` checks the Day 12 input with
  `Day-12/Python/solution_stones.py`, pads every grid with a ring of border cells, and prints the
  counts first, so the program reads exactly that many numbers and needs no end marker.
- **Unrolled levels:** `Day-12/Stones/gen.py` writes its 10 levels one after another, which saves
  purple a column of drift and lets each level use its own constants. The program is 5,746 lines.
- **Work per frame:** a Day 12 walk spends about 70 commands on a border cell's frame, and about
  170 commands plus about 40 per child frame on a frame with four table reads. The real input takes
  864 walks, 18.7 million commands and about 1.5 seconds.
=======
  `acc = sign * acc + add if side * acc < limit` covers every instruction. `Day-02/Stones/shape.awk`
  turns each character of the input into a number, one per line: the character's place in
  `roygbv`.
- **Next multiple:** Day 2's robot moves from waypoint p to the next waypoint of color c, the
  smallest number above p that is c more than a multiple of 6: `c + 6 * ((p + 6 - c) / 6)`. Adding
  6 before the division keeps the dividend above 0, so the truncating division rounds down, and
  the one `-` pairs with the one `/`. The robot starts on waypoint 0, so p is also the distance.
>>>>>>> 9a58b30 (add notes on day 2 and day 11 to stones patterns)
- **Work per pair:** Day 11 part 2 spends 100 to 115 commands on each pair, whatever the ring's
  length, and rolls a value under the whole ring twice per pair. A 167-line input with a ring of
  up to 172 pairs takes 1.8 million commands and 0.14 seconds.

No stones program here has tested these strategies:

<<<<<<< HEAD
=======
- **Grid input:** grid puzzles need converting outside stones (with `awk` or `tr`) into one
  number per line: grid cells as 0 or 1, with sizes first so the program can build its structures
  before the data arrives.
>>>>>>> 9a58b30 (add notes on day 2 and day 11 to stones patterns)
- **Several passes over the input:** store the input in a second circle and spin through it once
  per pass, at N spins of depth N per pass.
- **Counting sort:** after counting, walk the labels in order and print each label as many times as
  its count, with a balanced inner loop per label.
- **Insertion sort:** spin a sorted circle to the insertion point, bury the new value there, and
  keep spinning to the starting point, at about N spins per insertion.
