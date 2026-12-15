"""Prints the Day 4 input as stones reads it, one integer per line: the barcode count, then for each
barcode its length L and its L cells, ? as 0 and red to violet as 1 to 6.

Run from this folder: python3 shape.py ../input | stones solution.stn
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Python"))
from solution_bare import shape  # checks the barcode text, then turns it into integers

print("\n".join(str(x) for x in shape(sys.argv[1])))
