# Day 1 in Stones

`solution.stn` and `solution2.stn` solve Day 1 parts 1 and 2 in [stones](https://github.com/zphixon/stones),
an esoteric language whose commands move colored stones around a 12 by 6 field.
`solution_comments.stn` and `solution2_comments.stn` are the same programs with a comment on each line.
`gen.py` writes all four `.stn` files from the macros in `stones_lib.py` at the repo root; edit
`gen.py`, then run `gen.py` to regenerate all four `.stn` files.

Both programs keep 1000 counters, one per ID, packed 5 to a stack value (12 bits each, so up to
4095 per ID) in a circle of 200 values. For each ID the program rotates the circle until that
ID's value is on top, then adds 1 to that ID's 12 bits. A final pass unpacks every counter, keeps
the three best, and prints the product of their IDs. Part 1 ranks IDs by count; part 2 first turns
each count c above 0 into 4096 - c, so the same ranking puts the least common IDs first.

## Building the interpreter

The interpreter is a Rust program. With `cargo` installed, clone and build it anywhere outside
this repo:

```
git clone https://github.com/zphixon/stones.git
cd stones
cargo build --release
```

The binary lands at `stones/target/release/stones`. The commands below call it `stones`; use the
full path or put `target/release` on your `PATH`.

## Generating the solution

From this folder:

```
python3 gen.py
stones -v solution.stn
stones -v solution2.stn
```

`gen.py` stops with an error if a comment contains a stones keyword, or if a stone other than
purple could leave its column inside an `if` or loop (`check_lanes` in `stones_lib.py`). `-v`
parses and compiles a program without running it, so it catches syntax errors.

## Running

Run from this folder, feeding the input followed by a `-1` line:

```
{ cat ../example; echo -1; } | stones solution.stn
{ cat ../input; echo -1; } | stones solution.stn
{ cat ../example; echo -1; } | stones solution2.stn
{ cat ../input; echo -1; } | stones solution2.stn
```

The `-1` line marks the end of the input. The interpreter crashes if a program reads past the last
line, so both programs stop reading when they see a negative number.

On the example, part 1 prints 186276 and part 2 prints 193050. The real input takes under half a
second for each part.

IDs must be 0 to 999. A larger ID makes either program print that ID and stop with a
divide-by-zero error (exit code 101).

## Debugging flags

- **`-c`:** prints the compiled bytecode.
- **`-o`:** prints each operation as it runs, and every time one stone pushes or blocks another.
- **`-f`:** prints the field after every operation.
- **`-s`:** prints the stack after every operation.

On the example, `-o` prints about 180,000 lines for part 1; on the real input it prints far more. To check a
run for stone collisions, count the push and block messages:

```
{ cat ../example; echo -1; } | stones -o solution.stn | grep -c -E 'pushed|blocked'
```

A count of 0 means no stone ever ran into another.
