"""Prints the Day 5 input as stones reads it, one integer per line: the button count, then for each
button its kind, A, 10^(digits of A), B and 10^(digits of B).

Run from this folder: python3 shape.py ../input | stones solution.stn
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Python"))
from solution_bare import shape  # checks the button labels, then turns them into integers

print("\n".join(str(x) for x in shape(sys.argv[1])))
