# Day 1 in Stones

`solution.stn` and `solution2.stn` solve Day 1 parts 1 and 2 in [stones](https://github.com/zphixon/stones),
an esoteric language whose commands move colored stones around a 12 by 6 field.
`solution_comments.stn` and `solution2_comments.stn` are the same programs with a comment on each line.
`gen.py` writes all four `.stn` files from the helpers in `stones/stones_lib.py`; edit `gen.py`,
then run `gen.py` to regenerate all four `.stn` files. [`stones/Readme.md`](../../stones/Readme.md)
covers building the interpreter, the debugging flags, and the patterns the helpers implement.

Both programs keep 1000 counters, one per ID, packed 5 to a stack value (12 bits each, so up to
4095 per ID) in a circle of 200 values. For each ID the program rotates the circle until that
ID's value is on top, then adds 1 to that ID's 12 bits. A final pass unpacks every counter, keeps
the three best, and prints the product of their IDs. Part 1 ranks IDs by count; part 2 first turns
each count c above 0 into 4096 - c, so the same ranking puts the least common IDs first.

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

Run from this folder, feeding the input followed by a `-1` end marker:

```
{ cat ../example; echo -1; } | stones solution.stn
{ cat ../input; echo -1; } | stones solution.stn
{ cat ../example; echo -1; } | stones solution2.stn
{ cat ../input; echo -1; } | stones solution2.stn
```

On the example, part 1 prints 186276 and part 2 prints 193050. The real input takes under half a
second for each part.

IDs must be 0 to 999. A larger ID makes either program print that ID and stop with a
divide-by-zero error (exit code 101).

## Collision check

On the example, `-o` prints about 180,000 lines for part 1, and far more lines on the real input.
To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
{ cat ../example; echo -1; } | stones -o solution.stn | grep -c -E 'pushed|blocked'
```

## Glass-box viewer

[`html/day1/index.html`](../../html/day1/index.html) at the repo root has three tabs. The problem
tab summarizes both parts of the puzzle. The example input tab replays either program
on `../example`, one frame per executed command: 180,383 frames for part 1 and 186,452 for part 2.
The larger input tab replays either program on `../larger-input`, 260 lines with 100 distinct IDs in
100 of the 200 ring words: 896,945 frames for part 1 and 903,898 for part 2. Open the file in a
browser. The page needs no server and no build.

From `html/day1/`, `node tool.js larger --ids N --write` rewrites `Day-01/larger-input` with N
distinct IDs, and `node tool.js embed --write` then copies the new list into `data.js`.

- **Deck:** play or reverse at 2 to 200,000 commands per second, step by command or by source
  line, jump to a program section, or drag either strip.
- **Panels:** the command and the stone that ran it, the six stones on the field, input and
  output, the counter ring drawn as a circle of 200 words, the stack, the loops and branches around
  the command, and the program listing.
- **Colors:** each stone has one color, used for its commands and for every stack value the stone
  computed. Rose is the deck and the playhead. Aqua is the reading of the program: sections, value
  names and the ring layout.
- **Keys:** `Space` play or pause; `J` `K` `L` reverse, pause, play; `,` `.` one command; `Left`
  `Right` one source line; `1` to `5` jump to a section; `-` `=` speed; `T` other part.
- **Link:** the address bar keeps the part, frame and speed, so a link reopens the frame.

`html/day1/stones.js` is a JavaScript port of the interpreter. `html/day1/tape.js` runs a program
once and keeps a full snapshot of the machine every 64 frames, so any frame is at most 64 commands
from a snapshot and the deck plays backward as fast as forward. `html/day1/lens.js` reads the Day 1
stack: which values are the ring, which word is at the head, what each working value is called, and
which section is running. Each rule in `lens.js` hangs on a comment that `gen.py` writes on a
program line, and `lens.js` stops with an error naming the comment when that comment is missing. In
the browser console, `StonesConsole.tape.seek(f)` returns the machine at frame `f`.

`html/day1/data.js` embeds `solution_comments.stn`, `solution2_comments.stn` and `Day-01/example`,
so the page works from a `file://` address. After `python3 gen.py` changes a program, rewrite
`data.js`:

```
cd ../../html/day1
node tool.js embed --write
```

In `html/day1`, `node tool.js check` tests the port without the Rust build: `data.js` is current,
the collision rules give the results that the tests in the interpreter's `src/field.rs` expect, both
programs print the product that the rule in `Day-01/Python/solution.py` gives, a backward seek
equals a straight run, and the ring counters equal a recount of the input at every frame. With the
interpreter built, `--stones` also compares every frame with the Rust interpreter (commands and
field), and `--deep` adds the whole stack:

```
node tool.js check --stones /path/to/stones/target/release/stones --deep
```

The page's look follows `prototype3` of the control-panel-aesthetics repo. `html/day1/fonts.css`
embeds Michroma, Chakra Petch and Share Tech Mono under the SIL Open Font License;
`html/day1/LICENSE-FONTS.txt` has the license text.
