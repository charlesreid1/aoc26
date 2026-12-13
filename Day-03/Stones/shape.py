"""Prints the Day 3 input as stones reads it, one integer per line: the map count, then for each map
its row count h, its column count w and its h * w cells, 1 for a tree and 0 for ground.

Run from this folder: python3 shape.py ../input | stones solution.stn
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Python"))
from solution_bare import shape  # checks the map text, then turns it into integers

print("\n".join(str(x) for x in shape(sys.argv[1])))
