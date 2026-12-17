#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
exec /bin/python3 -I -B server.py --origin "$(cat ./origin.txt)" --db ./shares.sqlite --port 3031 --sb 3030
