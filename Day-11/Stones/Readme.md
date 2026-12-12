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
