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
