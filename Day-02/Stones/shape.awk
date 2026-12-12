# Turns each Day 2 color into its place in roygbv, one number per line: r = 0 to v = 5.
# A -1 ends the list. Any other character stops the script with an error and no -1.
{
    for (i = 1; i <= length($0); i++) {
        ch = substr($0, i, 1)
        if (ch ~ /[ \t\r]/) continue
        k = index("roygbv", ch)
        if (k == 0) { print "unknown color " ch > "/dev/stderr"; bad = 1; exit 1 }
        print k - 1
    }
}
END { if (!bad) print -1 }
