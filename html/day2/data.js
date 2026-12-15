// Written by "node tool.js embed --write" from these files. Edit them, then run the command again.
//   Day-02/example
//   Day-02/larger-input
//   Day-02/Stones/solution_comments.stn
//   Day-02/Stones/solution2_comments.stn
(function (root) {
  const S = root.Stones || (root.Stones = {});
  S.DATA = {
   "inputs": {
    "example": [
     "obbvb"
    ],
    "larger": [
     "vvovrrvgvbboyrbvvvbbbbgyyovvbgvogbrrvvvvbybvygbgovyybrbyrogvorroyvrrvygboorvgoyryoyrggvbyyrborgyyorvyvrvgvobybovgrygbvrv"
    ]
   },
   "tapes": [
    {
     "id": "part1",
     "part": 1,
     "file": "solution_comments.stn",
     "title": "Part 1",
     "sub": "distance the robot travels",
     "lines": [
      "                                                                        Day 2 part 1 in stones. The numbers come from shape.awk:",
      "                                                                        awk -f shape.awk ../input | stones solution.stn",
      "",
      "red up one green right green right green right                          stone G to column 11; junk bool",
      "red down one red up one orange left two red down one orange left two    stone O 4 columns west",
      "orange up one orange left one                                           stone O to column 1; junk array",
      "red up one                                                              p = 0, the robot's waypoint and the distance so far",
      "blue down green down red up one red down one green up red down one yellow down orange down two  read c; is c at least 0?",
      "purple left                                                             each color c",
      "    green down red down one green down yellow down green up red down one green up red down one red down two yellow down yellow down yellow left  c, x = p + 6 - c",
      "    red down one red down two yellow down red down one green up yellow right red down one red down two yellow down yellow up yellow down  p = c + 6 * (x / 6), the next waypoint of color c",
      "    blue down                                                           read c",
      "    green down red up one red down one green up red down one yellow down orange down two  continue?",
      "    purple up",
      "    red up one red down one orange up two purple left purple right orange up one  nudge stone P west; NOOP never runs",
      "    purple right",
      "purple right                                                            end loop",
      "orange up one                                                           skipped when the first number is the end marker",
      "red up one yellow up yellow down                                        drop the end marker",
      "blue up red up one green left                                           print; stone G steps aside",
      "red down three red down one yellow down blue left                       newline",
      ""
     ]
    },
    {
     "id": "part2",
     "part": 2,
     "file": "solution2_comments.stn",
     "title": "Part 2",
     "sub": "distance of the rearranged program",
     "lines": [
      "                                                                        Day 2 part 2 in stones. The numbers come from shape.awk:",
      "                                                                        awk -f shape.awk ../input | stones solution2.stn",
      "",
      "red up one green right green right green right                          stone G to column 11; junk bool",
      "red down one red up one orange left two red down one orange left two    stone O 4 columns west",
      "orange up one orange left one                                           stone O to column 1; junk array",
      "red up one red down one red down two yellow down                        n = 0 colors so far; k = 6, the lowest color number above 0 so far",
      "blue down green down red up one red down one green up red down one yellow down orange down two  read c; is c at least 0?",
      "purple left                                                             each color c",
      "    green down red up one red down one green up orange down two         is c above 0?",
      "    purple up                                                           then",
      "        red down one green up green down red down one green down yellow down green up red down one green up green down red down one green down yellow down green up orange down two  is c above k?",
      "        purple up                                                       then",
      "            red up one yellow up yellow down                            drop c",
      "        purple down                                                     else",
      "            red down one green up red up one yellow up yellow down      k = c",
      "        purple right                                                    end if",
      "    purple down                                                         else",
      "        red up one yellow up yellow down                                drop c",
      "    purple right                                                        end if",
      "    red down one green up red down one yellow down red down one green up  n += 1",
      "    blue down                                                           read c",
      "    green down red up one red down one green up red down one yellow down orange down two  continue?",
      "    purple up",
      "    red up one red down one orange up two purple left purple right orange up one  nudge stone P west; NOOP never runs",
      "    purple right",
      "purple right                                                            end loop",
      "orange up one                                                           skipped when the first number is the end marker",
      "red up one yellow up yellow down                                        drop the end marker",
      "red down one green up red down one red down two yellow down yellow up yellow down  6 * n + k",
      "red down one red down two yellow down red down one green up yellow left  minus 6, the distance",
      "blue up red up one green left                                           print; stone G steps aside",
      "red down three red down one yellow down blue left                       newline",
      ""
     ]
    }
   ]
  };
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
