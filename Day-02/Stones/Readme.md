# Day 2 in Stones

`solution.stn` and `solution2.stn` solve Day 2 parts 1 and 2 in [stones](https://github.com/zphixon/stones),
an esoteric language whose commands move colored stones around a 12 by 6 field.
`solution_comments.stn` and `solution2_comments.stn` are the same programs with a comment on each
line. `gen.py` writes all four `.stn` files from the helpers in `stones/stones_lib.py`; edit
`gen.py`, then run `gen.py` to regenerate all four `.stn` files.
[`stones/Readme.md`](../../stones/Readme.md) covers building the interpreter, the debugging flags,
and the patterns the helpers implement.

Part 1 does the arithmetic of [`Day-02/Python/solution_stones.py`](../Python/solution_stones.py),
and part 2 does the arithmetic of [`Day-02/Python/solution_bare.py`](../Python/solution_bare.py).

## Input numbers

Stones reads one integer per line, so `shape.awk` turns each color into its place in `roygbv`:
r is 0, o is 1, y is 2, g is 3, b is 4 and v is 5. A `-1` after the last color ends the numbers.
`shape.awk` skips spaces and line breaks, and stops with an error, without printing the `-1`, on
any other character. Both programs read these numbers.

## Part 1 program

Waypoint `p` has color `p mod 6`, and the robot starts on waypoint 0, so the robot's waypoint is
also the distance the robot has traveled. The stack holds `p`. For each color `c` the program
moves the robot to the next waypoint of color `c`:

```
p = c + 6 * ((p + 6 - c) / 6)
```

`p + 6 - c` is never negative, so stones' division, which truncates toward zero, rounds down.
The program reads the first number before the loop and the next number at the end of each pass,
and goes around again while the number is at least 0. An input with no colors skips the loop and
prints 0.

## Part 2 program

The rearranged program uses up the colors in the order r, v, b, g, y, o. Every move in that order
is 6 steps except the first move onto each new color, which falls short of 6 by the steps back
through `roygbv` from the previous color. The shortfalls add up to the steps from red back to the
last color used, so for `n` colors the distance is

```
6 * n - 6 + k
```

where `k` is the lowest color number above 0 in the program, or 6 when every color is red. The
stack holds `n` and `k`, starting at 0 and 6. For each color `c` above 0 the program tests
`c > k`, then either drops `c` or makes `c` the new `k`; the program drops a red `c` (0) untested.
Then `n` goes up by 1. The loop reads its numbers in the same order as the part 1 loop, and an
input with no colors prints 0.

## Generating the solution

From this folder:

```
python3 gen.py
stones -v solution.stn
stones -v solution2.stn
```

`gen.py` stops with an error if a comment contains a stones keyword, or if a stone other than
purple could leave its column inside an `if` or loop.

## Running

Run from this folder:

```
awk -f shape.awk ../example | stones solution.stn
awk -f shape.awk ../input | stones solution.stn
awk -f shape.awk ../example | stones solution2.stn
awk -f shape.awk ../input | stones solution2.stn
```

On the example, part 1 prints 16 and part 2 prints 25. Part 1's loop runs 40 commands per color,
and a random program of 20,000 colors takes 0.15 seconds. Part 2's loop runs 29 commands for a red
color and 47 or 48 commands for any other color.

Every waypoint number has to fit a 64-bit integer, which holds for any program under 10^18 colors.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
awk -f shape.awk ../example | stones -o solution.stn | grep -c -E 'pushed|blocked'
awk -f shape.awk ../example | stones -o solution2.stn | grep -c -E 'pushed|blocked'
```

## Glass-box viewer

[`html/day2/index.html`](../../html/day2/index.html) at the repo root has three tabs. The problem
tab summarizes both parts of the puzzle. The example input tab replays `solution_comments.stn`
(212 frames) and `solution2_comments.stn` (279 frames) on `../example`, one frame per executed
command. The larger input tab replays both programs on `../larger-input`, 120 colors: 4,467 frames
for part 1 and 5,341 for part 2. Open the file in a browser. The page needs no server and no
build.

From `html/day2/`, `node tool.js larger --colors N --write` rewrites `Day-02/larger-input` with N
seeded random colors, and `node tool.js embed --write` then copies the new input into `data.js`.

- **Deck:** pick part 1 or part 2, play or reverse at 2 to 20,000 commands per second, step by command, by source line
  or by color, jump to the setup, the colors or the print, or drag either strip.
- **Panels:** the command and the stone that ran it, the six stones on the field, the color
  letters with the steps each color took, the output, the waypoint chart, the color in progress,
  the hops by length, the stack, the loops and branches around the command, and the program
  listing.
- **Waypoint chart:** six waypoints to a row, so waypoint `p` sits in row `p / 6` and column
  `p mod 6`, in its color. The robot's last 10 hops arc over the waypoints they skip, and a hop
  that stays in one column bows out to the left of the waypoints. While a pass works, the chart
  marks the column of the color `c` on the stack, then `x = p + 6 - c`, which lies in the row of
  the next stop, then the next stop `c + 6 * (x / 6)`.
- **Waypoint chart, part 2:** the chart draws the rearranged program of the `n` colors counted so
  far, red first, then violet, blue, green, yellow and orange, as one line with each hop in the
  color it lands on. The rows stretch or shrink so every row the run reaches fills the chart, on
  the example and on the larger input alike. The robot stands at the end of the program, waypoint
  `6 * n - 6 + k`: row `n - 1` and column `k`, or the start of row `n` while every color is red.
  A box marks the head of column `k`. Once a pass settles `k`, a diamond marks the new end,
  `6 * n + k` with the new `k`. The steps under each color letter add up to the distance so far.
- **Colors:** each stone has one color, used for its commands and for every stack value the
  stone computed, and the same six colors paint the waypoints r, o, y, g, b and v. Rose is the
  deck and the playhead. Aqua is the reading of the program: sections, value names and the marks
  on the waypoint chart.
- **Keys:** `Space` play or pause; `J` `K` `L` reverse, pause, play; `,` `.` one command; `Left`
  `Right` one source line; `[` `]` one color; `1` to `3` jump to a section; `-` `=` speed; `T` the
  other part.
- **Link:** the address bar keeps the tab, part, frame and speed, so a link reopens the frame.

`html/day2/stones.js` is a JavaScript port of the interpreter, and `html/day2/tape.js` runs a
program once and keeps a full snapshot of the machine every 256 frames, so the deck plays backward
as fast as forward; both files match the files of the same name in `html/day1/`.
`html/day2/lens.js` reads the Day 2 stack: what each value is called, and the robot's waypoint
after each color in part 1 or `k` after each color in part 2. Each rule in `lens.js` hangs on a comment that `gen.py` writes on a program
line, and `lens.js` stops with an error naming the comment when that comment is missing.
`lens.js` also turns the puzzle text into numbers the way `shape.awk` turns the text into numbers.
In the browser console, `StonesConsole.tape.seek(f)` returns the machine at frame `f`.

`html/day2/data.js` embeds both commented programs, `Day-02/example` and `Day-02/larger-input`,
so the page works from a `file://` address. After `python3 gen.py` changes a program, rewrite
`data.js`:

```
cd ../../html/day2
node tool.js embed --write
```

In `html/day2`, `node tool.js check` tests the port without the Rust build. The check passes when:

- `data.js` is current, and `Day-02/larger-input` equals the program that `node tool.js larger`
  gives for its color count.
- The collision rules give the results that the tests in the interpreter's `src/field.rs` expect.
- `lens.js` and `shape.awk` print the same numbers, for `../input` too when that file exists.
- The rules in `Day-02/Python/solution.py` and `Day-02/Python/solution_stones.py` give the
  puzzle's example distances and agree on every input, and so do the part 2 rules in
  `Day-02/Python/solution2.py` and `Day-02/Python/solution_bare.py`. On every input, the
  rearranged first `n` colors end at waypoint `6 * n - 6 + k`.
- For each part, 60 random programs of 0 to 199 colors print the distance that the rule in
  `solution_stones.py` (part 1) or `solution_bare.py` (part 2) gives.
- On the example, the larger input and `../input`, each program prints the distance of its rule,
  `p` (part 1) or `n` and `k` (part 2) equal that rule at every frame, and no stone runs into
  another stone.
- A backward seek equals a straight run.

With the interpreter built, `--stones` also compares every frame of the example with the Rust
interpreter (commands and field), and `--deep` adds the whole stack:

```
node tool.js check --stones /path/to/stones/target/release/stones --deep
```

The page's look follows `prototype3` of the control-panel-aesthetics repo. `html/day2/fonts.css`
embeds Michroma, Chakra Petch and Share Tech Mono under the SIL Open Font License;
`html/day2/LICENSE-FONTS.txt` has the license text.
