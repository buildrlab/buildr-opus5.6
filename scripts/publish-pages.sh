#!/usr/bin/env bash
# Builds the game and puts it on the gh-pages branch, which GitHub Pages serves.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
tree="$(mktemp -d)"
git fetch origin gh-pages
git worktree add --detach "$tree" origin/gh-pages
trap 'git worktree remove --force "$tree"' EXIT
cp dist/index.html "$tree/index.html"
# What puts it on a home screen and opens it with no signal.
cp public/* "$tree/"
# The picture that shows when somebody shares the link.
cp docs/screenshots/cover.jpg "$tree/cover.jpg"
for film in trailer trailer-case; do
  if [ -f "docs/$film.mp4" ]; then cp "docs/$film.mp4" "$tree/$film.mp4"; fi
done
touch "$tree/.nojekyll"
git -C "$tree" add -A
if git -C "$tree" diff --cached --quiet; then
  echo "Nothing new to publish."
  exit 0
fi
git -C "$tree" commit -m "Publish $(git rev-parse --short HEAD)${1:+

$1}"
git -C "$tree" push origin HEAD:gh-pages
