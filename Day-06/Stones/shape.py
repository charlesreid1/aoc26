"""Prints the Day 6 input as stones reads it, one integer per line: the wire count e, then the two
light IDs of each wire.

Run from this folder: python3 shape.py ../input | stones solution.stn
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Python"))
from solution_bare import shape  # checks the wire text, then turns it into integers

print("\n".join(str(x) for x in shape(sys.argv[1])))
