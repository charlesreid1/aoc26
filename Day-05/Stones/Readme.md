# Day 5 in Stones

`solution.stn` and `solution2.stn` solve Day 5 parts 1 and 2 in
[stones](https://github.com/zphixon/stones), an esoteric language whose commands move colored
stones around a 12 by 6 field. `solution_comments.stn` and `solution2_comments.stn` are the same
programs with a comment on each line. `gen.py` writes all four `.stn` files from the helpers in
`stones/stones_lib.py`; edit `gen.py`, then run `gen.py` to regenerate all four `.stn` files.
[`stones/Readme.md`](../../stones/Readme.md) covers building the interpreter, the debugging flags,
and the patterns the helpers implement.

Part 1 follows `solve()` in [`Day-05/Python/solution_bare.py`](../Python/solution_bare.py): three
levels, each pressing every button on every value seen so far and keeping the first copy of each
value. Part 2 follows `solve2()` in [`Day-05/Python/solution2_bare.py`](../Python/solution2_bare.py):
a breadth-first search over the values below 10,000, one level per pass of the search loop.

## Input numbers

`shape.py` prints the numbers that `shape()` in `solution_bare.py` gives, one per line: the button
count n, then five numbers per button: kind, A, 10^(digits of A), B and 10^(digits of B), with 0
and 1 in the fields that a kind leaves unused. Both programs read exactly 5n numbers after the
count, so the numbers need no end marker. Button k starts at B[5k] in the array B of both programs.

## Press step

Both programs press with the same code. Each pass of a press loop reads the value v and all five
numbers of button k, so every pass makes six reads whatever the kind of the button. An if chain
on the kind then computes the new value r:

- **`[A]`, `[*A]`, `[/A]` and `[bksp]`:** one formula each. The fields that a kind leaves unused
  hold 0 or 1, so each formula folds those fields in with `- B`, `/ pB` or `* pA` in place of a
  drop. `[A]` computes `(v * pA + A - B) / pB`.
- **`[oct]`:** a loop peels octal digits off nv = -v. With nv at most 0, `nq = nv / 8` is
  -(v / 8) and `8 * nq - nv` is the last octal digit of v, so the loop divides before the loop
  subtracts (see Stone lanes).
- **`[A->B]`:** one loop finds p, the smallest power of 10 above v, and a second loop walks the
  digits of v from the left, following the walk in `press()`, with nested ifs for the test of
  p >= pA.

The pass then hands r to the program, steps k, and moves to the next value after the last button.

## Part 1 program

- **B:** the 5n input numbers, then 1, 1, 1, 0, 1, the record that `shape()` gives the label `*1`.
  Button n is `[*1]`, so each level keeps the values of the level before it, and the distinct
  values of the third level are every number reachable in at most three presses.
- **S:** the values seen so far, without repeats. S starts as [0].
- **V:** the presses of one level: each button pressed on S[0], then each button pressed on S[1],
  and so on.

Each level fills V while the level reads S and B, then fills the new S while the level reads V, so
only one array is in progress at a time. The scan that fills the new S follows `first_copies()`.
For each x, a search loop reads V[y] from y = 0 until V[y] equals V[x], which happens at y = x at
the latest, so the search needs no bounds test. When the search stops at x, V[x] joins the new S
and tot gains V[x]. After the third level, tot is the answer.

## Part 2 program

- **T:** 10,000 entries of 0 or 1, with T[v] = 1 once some presses reach v. T starts with T[0] = 1.
- **F:** the values that the last level reached first, in increasing order. F starts as [0].
- **R:** the presses of one level that fit the screen and that T lacks, sorted before the level
  walks R.

Each pass of the search loop runs four loops, each filling one array while reading others:

- **Press loop:** presses each button on each value of F. A value r joins R when r is below 10,000
  and T[r] is 0.
- **Merge sort:** follows `merge_sort()`, with the passes and the merges in one loop. Each pass
  merges runs of width w into runs of width 2w. The pair of runs R[i:mid] and R[mid:hi] is kept
  as na = i - mid and nb = j - hi, both counting to 0, so the pair ends when na + nb == 0 and a
  pass ends when that pair ends at the end of R. The merge test guards both reads with a take
  flag.
- **Frontier walk:** the first copy of each value of the sorted R joins the new F, and total gains
  that value.
- **Table walk:** walks v from 0 to 9,999 and appends T[v] + hit to the new T, with hit 1 when v
  is the next value of the new F.

The search ends after the level whose new F is empty, and the program prints total. A value of F
stays below 10,000, so `[oct]` needs at most 5 digits and each loop of `[A->B]` at most 4 passes.
Part 2 writes those loops out as if chains of that many passes, which keeps every loop of part 2
inside the search loop at most one level deep.

## Stone lanes

The stones keep the columns of Days 4 and 12: blue in 0, red in 1, yellow in 2 and 3, orange in 4
to 6, purple in 7 to 10 and green in 11.

- **Orange:** a read moves orange one column east, and `<` moves orange two columns west, so each
  loop body pairs its reads with `<` tests. A press step twice reads two numbers of the button and
  runs a dummy `0 < 0`, then reads v and the kind, and the loop test `i < ns` brings orange back
  to column 4. In part 2 the read of T[r] adds a dummy `0 < 0` and a dummy read to the press step.
  One extra read comes before each finish of an array, so each finish brings orange back to
  column 4.
- **Yellow:** the formulas run each `-` before the `/` that pairs with the `-`. The `[oct]` and
  `[A->B]` branches run one `-` before their loops, so yellow sits in column 2 inside those loops,
  where each `/` comes before its `-`. One `/` after the loops brings yellow back to column 3.
- **Purple:** every loop is nudged and followed by an east shift, so loops nest two deep in
  columns 7 to 10. The last loop of each program has no east shift, which leaves column 10 free
  for the step west that green takes before the newline.

## Generating the solution

From this folder:

```
python3 gen.py
stones -v solution.stn
stones -v solution2.stn
```

`gen.py` stops with an error if a comment contains a stones keyword, if red, green or blue could
move sideways inside an `if` or loop, if yellow or orange could leave its lane there, or if the
stack names at the end of a branch or loop body differ from the names at its start.

## Running

Run from this folder:

```
python3 shape.py ../example | stones solution.stn
python3 shape.py ../input | stones solution.stn
python3 shape.py ../example | stones solution2.stn
python3 shape.py ../input | stones solution2.stn
```

On the example part 1 prints 4268 after about 77,000 commands. The puzzle input, 9 buttons,
takes about 863,000 commands in part 1, and part 1 prints 22644, the answer of `solution.py` and
`solution_bare.py`. Part 1 printed the answer of `solution_bare.py` on 300 random inputs of 1 to 8
buttons of every kind, with labels such as `[05]`, `[00->1]` and `[345->12]`.

On the example part 2 prints 35332647 in 4.0 seconds. The puzzle input takes 13 levels and 4.8
seconds, and part 2 prints 39659180, the answer of `solution2.py` and `solution2_bare.py`. Part 2
printed the answer of both Python versions on 40 random inputs of 1 to 6 buttons of the same kind.

## Collision check

To check a run for stone collisions, count the push and block messages; a count of 0 means no
stone ever ran into another stone:

```
python3 shape.py ../input | stones -o solution.stn | grep -c -E 'pushed|blocked'
python3 shape.py ../input | stones -o solution2.stn | grep -c -E 'pushed|blocked'
```

Part 1 gave 0 on the example, on the puzzle input, and on two random inputs with every kind of
button. Part 2 gave 0 on the example, on the puzzle input, and on a random input with every kind
of button.
