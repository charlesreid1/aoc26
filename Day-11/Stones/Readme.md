# Day 11 in Stones

`solution.stn` and `solution2.stn` solve Day 11 parts 1 and 2 in [stones](https://github.com/zphixon/stones),
an esoteric language whose commands move colored stones around a 12 by 6 field.
`solution_comments.stn` and `solution2_comments.stn` are the same programs with a comment on each line.
`gen.py` writes all four `.stn` files from the helpers in `stones/stones_lib.py`; edit `gen.py`,
then run `gen.py` to regenerate all four `.stn` files. [`stones/Readme.md`](../../stones/Readme.md)
covers building the interpreter, the debugging flags, and the patterns the helpers implement.

Both programs do the arithmetic of [`Day-11/Python/solution.py`](../Python/solution.py).

## Input numbers

Stones reads one integer per line, so `shape.awk` turns each puzzle line into four numbers, `sign`,
`add`, `side` and `limit`, which mean `acc = sign * acc + add if side * acc < limit`:

- **`acc = acc + X`:** sign 1, add X.
- **`acc = X - acc`:** sign -1, add X.
- **`if acc < Y`:** side 1, limit Y.
- **`if acc > Y`:** side -1, limit -Y.
- **No condition:** side 0, limit 1, and `0 < 1` always holds.

A single `0` where the next sign would be ends the numbers.

## Part 1

The stack holds `acc`, which starts at 2026. For each instruction the program computes
`sign * acc + add`, compares `side * acc` with `limit`, and keeps either the new value or the old
`acc`. At the end marker the program prints `acc`.

## Part 2

Part 2 counts the starting values that end at 2026. The stack holds a ring of pairs `d p`. A pair
says that `d` more starting values reach `acc = p` than reach `acc = p - 1`, and the count at any
`acc` is `1 + (sum of d for p <= acc, minus sum of d for p > acc) / 2`.

For each instruction the program turns the ring once:

- **Pairs with `side * p < limit`:** `p` becomes `sign * (p + u)` and `d` becomes `sign * d`, where
  `u = sign * (add + (1 - sign) / 2)`.
- **Balance:** `bal` adds up the `d` of the pairs that moved, minus the `d` of the pairs that stayed.
  After the turn, `c = 1 + side * bal / 2` starting values reach the `acc` just below the cut.
- **New pairs:** an instruction with a condition and `c` above 0 adds two pairs, `side * c` at the
  cut and `-sign * side * c` at the place the instruction moves the cut to.

At the end marker the program turns the ring once more with `side = 1` and `limit = 2027`, and
prints `c` from that turn.

During a turn the pair in hand sits on top of the stack, seven scalars sit under the pair, and the
next pair sits under the scalars. Each pair uses each scalar once and then rolls the scalar under
the next pair, so the next pair comes to the top with the scalars under that pair again.

- **`side`, `limit`, `u`, `sign`:** the instruction.
- **`bal`:** the balance of the turn.
- **`D`:** `2 * pairs + 6`, the roll depth that puts a value under the whole ring. `D` grows by 4
  when the ring gains two pairs.
- **`k`:** counts the pairs of a turn, from minus the number of pairs to 0.

The ring starts with two pairs of zeros, which change no count, so every pair has a next pair.

## Generating the solution

From this folder:

```
python3 gen.py
stones -v solution.stn
stones -v solution2.stn
```

`gen.py` stops with an error if a comment contains a stones keyword, if a stone other than purple
could leave its column inside an `if` or loop, or if the two branches of the `if` in the ring loop
leave different values on the stack.

## Running

Run from this folder:

```
awk -f shape.awk ../example | stones solution.stn
awk -f shape.awk ../input | stones solution.stn
awk -f shape.awk ../example | stones solution2.stn
awk -f shape.awk ../input | stones solution2.stn
```

On the example, part 1 prints 3545 and part 2 prints 40. The real input takes under a quarter of a
second for each part.

Every number in the input, every `acc` and every count has to fit a 64-bit integer.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
awk -f shape.awk ../example | stones -o solution2.stn | grep -c -E 'pushed|blocked'
```

## Glass-box viewer

[`html/day11/index.html`](../../html/day11/index.html) at the repo root has three tabs. The problem
tab summarizes both parts of the puzzle. The example input tab replays either program on
`../example`, one frame per executed command: 476 frames for part 1 and 14,741 for part 2. The
larger input tab replays either program on `../larger-input`, 60 instructions of which 38 have a
condition: 2,215 frames for part 1 and 229,363 for part 2. Open the file in a browser. The page
needs no server and no build.

From `html/day11/`, `node tool.js larger --lines N --write` rewrites `Day-11/larger-input` with N
instructions, and `node tool.js embed --write` then copies the new program into `data.js`.

- **Deck:** play or reverse at 2 to 200,000 commands per second, step by command, by source line
  or by instruction, jump to a program section, or drag either strip.
- **Panels:** the command and the stone that ran it, the six stones on the field, the instruction
  list with the four numbers of the instruction in progress, the output, one chart for the part,
  the stack, the loops and branches around the command, and the program listing.
- **Part 1 chart:** one row per instruction. A band covers the `acc` values for which the
  instruction runs, and a line follows `acc` from the item number down the rows.
- **Part 2 chart:** the number of starting values that reach each `acc` after the instructions
  done so far, a dashed outline of that number after the instruction in progress, the cut, and one
  mark per ring pair. Both axes fit the instruction in progress, and the `acc` axis compresses
  long stretches that hold no step. In the last turn each counted pair becomes `0 0`, because that
  turn's `sign` is the end marker.
- **Colors:** each stone has one color, used for its commands and for every stack value the stone
  computed. Rose is the deck and the playhead. Aqua is the reading of the program: sections, value
  names and both charts.
- **Keys:** `Space` play or pause; `J` `K` `L` reverse, pause, play; `,` `.` one command; `Left`
  `Right` one source line; `[` `]` one instruction; `1` to `4` jump to a section; `-` `=` speed;
  `T` other part.
- **Link:** the address bar keeps the tab, part, frame and speed, so a link reopens the frame.

`html/day11/stones.js` is a JavaScript port of the interpreter, and `html/day11/tape.js` runs a
program once and keeps a full snapshot of the machine every 256 frames, so the deck plays backward
as fast as forward; both files match the files of the same name in `html/day1/`.
`html/day11/lens.js` reads the Day 11 stack: what each value is called, where each ring pair sits
while a turn is under way, and what the stack held after each instruction. Each rule in `lens.js`
hangs on a comment that `gen.py` writes on a program line, and `lens.js` stops with an error naming
the comment when that comment is missing. `lens.js` also turns the puzzle text into numbers the way
`shape.awk` turns the text into numbers. In the browser console, `StonesConsole.tape.seek(f)`
returns the machine at frame `f`.

`html/day11/data.js` embeds `solution_comments.stn`, `solution2_comments.stn`, `Day-11/example` and
`Day-11/larger-input`, so the page works from a `file://` address. After `python3 gen.py` changes a
program, rewrite `data.js`:

```
cd ../../html/day11
node tool.js embed --write
```

In `html/day11`, `node tool.js check` tests the port without the Rust build: `data.js` is current,
the collision rules give the results that the tests in the interpreter's `src/field.rs` expect,
`lens.js` and `shape.awk` print the same numbers, both programs print the answer that the rule in
`Day-11/Python/solution.py` gives, a backward seek equals a straight run, `acc` in part 1 and every
ring pair in part 2 equal that rule at every frame, and the final ring gives the counts that a run
of every starting value gives. With the interpreter built, `--stones` also compares every frame
with the Rust interpreter (commands and field), and `--deep` adds the whole stack:

```
node tool.js check --stones /path/to/stones/target/release/stones --deep
```

The page's look follows `prototype3` of the control-panel-aesthetics repo. `html/day11/fonts.css`
embeds Michroma, Chakra Petch and Share Tech Mono under the SIL Open Font License;
`html/day11/LICENSE-FONTS.txt` has the license text.
