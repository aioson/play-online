#!/usr/bin/env bash
# Whether the owner's token is anywhere in an app's repository. Never prints it.
# Usage: remote-check.sh <slug>
set -uo pipefail
DIR="/opt/aioson/play-online/apps/$1"
remote="$(git -C "$DIR" config --get remote.origin.url)"
echo "remote: $(printf '%s' "$remote" | sed -E 's#//[^/@]+@#//<CREDENTIAL>@#')"
total=0
while read -r token; do
  [ -n "$token" ] || continue
  hits="$(grep -rlF -- "$token" "$DIR/.git" 2>/dev/null | wc -l)"
  total=$((total + hits))
done < <(mysql -N -B -e "select access_token from aioson_play_online.github_connections")
echo "files in .git holding a connected token: $total"
