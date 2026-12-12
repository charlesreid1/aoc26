# Day 2 in Stones

`solution.stn` solves Day 2 in [stones](https://github.com/zphixon/stones), an esoteric language
whose commands move colored stones around a 12 by 6 field. `solution_comments.stn` is the same
program with a comment on each line. `gen.py` writes both `.stn` files from the helpers in
`stones/stones_lib.py`; edit `gen.py`, then run `gen.py` to regenerate both `.stn` files.
[`stones/Readme.md`](../../stones/Readme.md) covers building the interpreter, the debugging flags,
and the patterns the helpers implement.

The program does the arithmetic of [`Day-02/Python/solution_stones.py`](../Python/solution_stones.py).

## Input numbers

Stones reads one integer per line, so `shape.awk` turns each color into its place in `roygbv`:
r is 0, o is 1, y is 2, g is 3, b is 4 and v is 5. A `-1` after the last color ends the numbers.
`shape.awk` skips spaces and line breaks, and stops with an error, without printing the `-1`, on
any other character.

## Program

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

## Generating the solution

From this folder:

```
python3 gen.py
stones -v solution.stn
```

`gen.py` stops with an error if a comment contains a stones keyword, or if a stone other than
purple could leave its column inside an `if` or loop.

## Running

Run from this folder:

```
awk -f shape.awk ../example | stones solution.stn
awk -f shape.awk ../input | stones solution.stn
```

On the example the program prints 16. The loop runs 40 commands per color, and a random program
of 20,000 colors takes 0.15 seconds.

Every waypoint number has to fit a 64-bit integer, which holds for any program under 10^18 colors.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
awk -f shape.awk ../example | stones -o solution.stn | grep -c -E 'pushed|blocked'
```

## Glass-box viewer

[`html/day2/index.html`](../../html/day2/index.html) at the repo root has three tabs. The problem
tab summarizes both parts of the puzzle. The example input tab replays `solution_comments.stn` on
`../example`, one frame per executed command: 212 frames. The larger input tab replays the program
on `../larger-input`, 120 colors: 4,467 frames. Open the file in a browser. The page needs no
server and no build.

From `html/day2/`, `node tool.js larger --colors N --write` rewrites `Day-02/larger-input` with N
seeded random colors, and `node tool.js embed --write` then copies the new program into `data.js`.

- **Deck:** play or reverse at 2 to 20,000 commands per second, step by command, by source line
  or by color, jump to the setup, the colors or the print, or drag either strip.
- **Panels:** the command and the stone that ran it, the six stones on the field, the color
  letters with the steps each color took, the output, the waypoint chart, the color in progress,
  the hops by length, the stack, the loops and branches around the command, and the program
  listing.
- **Waypoint chart:** six waypoints to a row, so waypoint `p` sits in row `p / 6` and column
  `p mod 6`, in its color. The robot's last 10 hops arc over the waypoints they skip. While a
  pass works, the chart marks the column of the color `c` on the stack, then `x = p + 6 - c`,
  which lies in the row of the next stop, then the next stop `c + 6 * (x / 6)`.
- **Colors:** each stone has one color, used for its commands and for every stack value the
  stone computed, and the same six colors paint the waypoints r, o, y, g, b and v. Rose is the
  deck and the playhead. Aqua is the reading of the program: sections, value names and the marks
  on the waypoint chart.
- **Keys:** `Space` play or pause; `J` `K` `L` reverse, pause, play; `,` `.` one command; `Left`
  `Right` one source line; `[` `]` one color; `1` to `3` jump to a section; `-` `=` speed.
- **Link:** the address bar keeps the tab, frame and speed, so a link reopens the frame.

`html/day2/stones.js` is a JavaScript port of the interpreter, and `html/day2/tape.js` runs a
program once and keeps a full snapshot of the machine every 256 frames, so the deck plays backward
as fast as forward; both files match the files of the same name in `html/day1/`.
`html/day2/lens.js` reads the Day 2 stack: what each value is called, and the robot's waypoint
after each color. Each rule in `lens.js` hangs on a comment that `gen.py` writes on a program
line, and `lens.js` stops with an error naming the comment when that comment is missing.
`lens.js` also turns the puzzle text into numbers the way `shape.awk` turns the text into numbers.
In the browser console, `StonesConsole.tape.seek(f)` returns the machine at frame `f`.

`html/day2/data.js` embeds `solution_comments.stn`, `Day-02/example` and `Day-02/larger-input`, so
the page works from a `file://` address. After `python3 gen.py` changes the program, rewrite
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
  puzzle's example distances and agree on every input.
- 60 random programs of 0 to 199 colors print the distance that the rule in
  `solution_stones.py` gives.
- On the example, the larger input and `../input`, the program prints the distance of that rule,
  `p` equals that rule at every frame, and no stone runs into another stone.
- A backward seek equals a straight run.

With the interpreter built, `--stones` also compares every frame of the example with the Rust
interpreter (commands and field), and `--deep` adds the whole stack:

```
node tool.js check --stones /path/to/stones/target/release/stones --deep
```

The page's look follows `prototype3` of the control-panel-aesthetics repo. `html/day2/fonts.css`
embeds Michroma, Chakra Petch and Share Tech Mono under the SIL Open Font License;
`html/day2/LICENSE-FONTS.txt` has the license text.
