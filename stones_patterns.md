# Stones patterns

Patterns for writing [stones](https://github.com/zphixon/stones) programs, for the interpreter at
commit 5bbcf39. The facts below come from reading `src/lib.rs`, `src/vm.rs` and `src/field.rs`,
and from small test programs run on a release build. `Day-01/Stones/gen.py` uses every pattern
on this page.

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
  has to become one number per line before stones sees it.
- **Numbers:** 64-bit integers. Division truncates toward zero, and overflow wraps without an
  error in the release build.
- **Exits:** stack underflow, a type mismatch, or division by zero stops the program with exit
  code 101. Running past the last command exits with code 0.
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
- **Day 1 layout:** blue in column 0, orange 1, red 2, yellow 3 and 4, purple 5 to 10, green 11.
- **Paired horizontal moves:** a horizontal command is safe inside a loop when an empty column sits
  next to the lane and every branch undoes the move. Inside loops, Day 1 follows each `-` with a
  `/` (`t / 1`), so yellow steps into column 3 and straight back to column 4. The mods after the
  last loop step yellow into column 5, which purple has left by then.

## Purple drift

Purple's vertical moves never matter, because no other stone enters purple's columns. Purple's
horizontal moves do:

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
- **Column budget:** every nudged loop leaves purple one column west of where the loop started,
  and purple visits one more column west while the loop goes around. Day 1 runs three loops in a
  row, with the spin loop nested inside the main loop, and purple uses columns 5 to 10.

## Stack idioms

Costs are in commands.

- **Constants:** 0, 1, 4, 5, 8 and 9 cost 1 command each. Others combine those with `+`, `*` and
  dup: 2 is `1 dup +` (3), 3 is `1 dup dup + +` (5), 10 is `9 1 +` (3), 1000 is `8 5 * 5 * 5 *`
  (7), 1024 is `4 dup * dup * 4 *` (7). A negative number needs a `-`, paired with a `/`.
- **Swap:** `1 roll` (2).
- **Roll 2:** `1 dup + roll` (4), turning `a b c` into `c a b`.
- **Dig:** k rolls of depth k bring the value at depth k to the top. Depths 1, 4 and 5 are cheap
  because their constants cost 1 command; depth 3 costs 18 commands.
- **Over:** swap, dup, roll 2 (7), turning `a b` into `a b a`.
- **Number drop:** `0 * +` (3) adds `top * 0` to the value below. Bools need the bool drop from
  the control flow section.
- **True and false:** `0 dup ==` and `0 1 ==` (3 each).

## Data structures

- **Counter ring:** Day 1 keeps 1000 counters on the stack as a circle, with a few state values
  above the top counter. One spin digs the top counter out from under the 2 state values and
  buries it at the bottom of the ring with a roll of depth 1001 (999 other counters plus the 2
  state values). The program tracks the
  label p of the counter on top; reaching label x takes (x - p) mod 1000 spins.
- **Spin counter:** Day 1 counts spins with t, which climbs to 1000, and the loop runs while
  1000 > t.
- **Pair encoding:** count * 1000 + label packs two numbers into one, so a single comparison
  orders by count, then by label. A mod at the end recovers the label.
- **Top three:** a compare-and-swap (`over over >`, then an if that swaps) puts the larger of the
  top two values underneath. Inserting y into sorted `A B C` takes three compare-and-swaps, one
  number drop and three roll 2s.
- **End marker:** the shell appends a `-1` line, and the program treats a negative number as the
  end of input.
- **Bad input:** printing the value, then `0 1 /`, stops the program with a divide-by-zero error.
- **Newline:** `blue left` prints a character but moves blue horizontally. Day 1 prints the answer
  with `blue up`, moves green one column west, then prints character 10.

## Checking a program

- **Syntax:** `stones -v program.stn` parses and compiles without running.
- **Collisions:** `stones -o` logs `pushed` or `blocked` whenever stones meet; counting those
  lines with `grep -c -E 'pushed|blocked'` on a full run should give 0.
- **Comments:** stones runs every whitespace-separated keyword, comments included, so `gen.py`
  asserts that no comment contains one (`one`, `up` and color names are the usual slips). A
  comment glued to a command also breaks it: `green upnew` loses its `up`.
