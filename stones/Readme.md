# Stones

[Stones](https://github.com/zphixon/stones) is an esoteric language whose commands move six
colored stones around a 12 by 6 field. Each move runs one stack command. A day with a `Stones/`
folder solves that day's puzzle in stones, and the programs there come from Python generators
built on the files in this folder.

The work in this folder is crafting patterns: small recipes for control flow, stone movement and
stack handling that each day's programs combine.

- **[`stones_patterns.md`](stones_patterns.md):** the patterns so far: interpreter facts, control flow, column lanes
  that keep stones from colliding, stack idioms, data structures, program checks, and ways to
  compose algorithms.
- **[`stones_lib.py`](stones_lib.py):** Python helpers that implement most of the patterns. Each day's
  `Stones/gen.py` imports the helpers and writes that day's `.stn` programs.

## Building the interpreter

The interpreter is a Rust program. With `cargo` installed, clone and build it anywhere outside
this repo:

```
git clone https://github.com/zphixon/stones.git
cd stones
cargo build --release
```

The binary lands at `stones/target/release/stones`. The commands below call it `stones`; use the
full path or put `target/release` on your `PATH`. `stones_patterns.md` describes interpreter
commit 5bbcf39.

## Generating a program

Each day's `gen.py` builds its programs with the helpers in `stones_lib.py` and writes every
program twice, as plain commands and with a comment on each line. Run `gen.py` from the day's
`Stones/` folder, then check each `.stn` file with `stones -v`:

```
python3 gen.py
stones -v solution.stn
```

`Program.emit` stops with an error if a comment contains a stones keyword, and `Program.write`
runs `Program.check_lanes`, which stops with an error if a stone other than purple could leave its
column inside an `if` or loop. `stones -v` parses and compiles a program without running it, so it
catches syntax errors.

## Running a program

Stones reads one integer per line, and the interpreter crashes if a program reads past the last
line, so every program in this repo knows when to stop reading. 

Day 1's programs stop reading when they see a negative number, so feed the input followed by a `-1` line:

```
{ cat ../input; echo -1; } | stones solution.stn
```

Day 2's input is a string of color letters, so `Day-02/Stones/shape.awk` turns each letter into a
number from 0 to 5 and ends the numbers with a `-1`, the end marker for Day 2's program:

```
awk -f shape.awk ../input | stones solution.stn
```

Day 3's input is a list of maps, so `Day-03/Stones/shape.py` turns the maps into numbers with the
counts first, and the Day 3 program reads exactly that many numbers:

```
python3 shape.py ../input | stones solution.stn
```

Day 4's input is a list of barcodes, so `Day-04/Stones/shape.py` turns the barcodes into numbers
with the counts first, and the Day 4 programs read exactly that many numbers:

```
python3 shape.py ../input | stones solution.stn
```

Day 5's input is a list of buttons, so `Day-05/Stones/shape.py` turns each button into five
numbers with the button count first, and the Day 5 programs read exactly that many numbers:

```
python3 shape.py ../input | stones solution.stn
```

...

Day 6's input is a list of wires, so `Day-06/Stones/shape.py` turns each wire into its two light
IDs with the wire count first, and the Day 6 programs read exactly that many numbers:

```
python3 shape.py ../input | stones solution.stn
```

Day 11's input is text, so `Day-11/Stones/shape.awk` turns each line into numbers and ends the
numbers with a `0`, the end marker for Day 11's programs:

```
awk -f shape.awk ../input | stones solution.stn
```

Day 12's input is a schematic of grids, so `Day-12/Stones/shape.py` turns the schematic into
numbers with the counts first, and the Day 12 program reads exactly that many numbers:

```
python3 shape.py input | stones solution.stn
```


## Debugging flags

- **`-c`:** prints the compiled bytecode.
- **`-o`:** prints each operation as it runs, and every time one stone pushes or blocks another.
- **`-f`:** prints the field after every operation.
- **`-s`:** prints the stack after every operation.

To check a run for stone collisions, count the push and block messages:

```
{ cat ../example; echo -1; } | stones -o solution.stn | grep -c -E 'pushed|blocked'
```

A count of 0 means no stone ever ran into another stone.

## Acknowledgments

- **Stones language:** the [Stones page on the Esolang wiki](https://esolangs.org/wiki/Stones), the
  wiki for esoteric programming languages, credits the language to User:Zackh, who created it in
  late 2016 to early 2017.
- **Stones interpreter:** [zphixon/stones](https://github.com/zphixon/stones) on GitHub is the Rust
  interpreter this repo builds and runs, by Zack (GitHub user zphixon), under the MIT license. The
  Specification section of its README is the
  [language specification](https://github.com/zphixon/stones#specification).
