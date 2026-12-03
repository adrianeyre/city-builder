#!/bin/sh
# Downloads the MakeHuman base data the people are built from (CC0 assets: the base mesh, morph
# targets and the default skeleton with its weights) into tools/people/.cache. Not committed.
set -eu
cd "$(dirname "$0")"
mkdir -p .cache
if [ ! -d .cache/makehuman-src/.git ]; then
  git clone -q --depth 1 --filter=blob:none --sparse \
    https://github.com/makehumancommunity/makehuman.git .cache/makehuman-src
  git -C .cache/makehuman-src sparse-checkout set \
    makehuman/data/3dobjs makehuman/data/targets makehuman/data/rigs
fi
mkdir -p .cache/makehuman
[ -e .cache/makehuman/data ] || ln -s ../makehuman-src/makehuman/data .cache/makehuman/data
echo "MakeHuman data in $(pwd)/.cache/makehuman/data"
