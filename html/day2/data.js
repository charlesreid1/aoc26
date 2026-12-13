// Written by "node tool.js embed --write" from these files. Edit them, then run the command again.
//   Day-02/example
//   Day-02/larger-input
//   Day-02/Stones/solution_comments.stn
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
    }
   ]
  };
  if (typeof module !== "undefined") module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
