# Turns each Day 11 line into four numbers, each on its own line: sign, add, side, limit, for
# "acc = sign * acc + add if side * acc < limit". A single 0 ends the list.
NF {
    if ($3 == "acc") { print 1; print $5 } else { print -1; print $3 }
    if (NF == 5) { print 0; print 1 }
    else if ($8 == "<") { print 1; print $9 }
    else if ($9 ~ /^-/) { print -1; print substr($9, 2) }
    else if ($9 ~ /^0+$/) { print -1; print 0 }
    else { print -1; print "-" $9 }
}
END { print 0 }
