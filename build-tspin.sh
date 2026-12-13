#!/bin/sh
# Build T-spin Keeper (tools/tspin-bot) into dist/tspin-keeper.js, an outside-AI package like dist/butter.js.
# esbuild when installed (npm install), else the small bundler next to the bot.
set -e
cd "$(dirname "$0")"
mkdir -p dist
if [ -x node_modules/.bin/esbuild ]; then
  npx esbuild tools/tspin-bot/package-entry.js --bundle --format=iife --platform=browser --log-level=warning --outfile=dist/tspin-keeper.js
else
  node tools/tspin-bot/bundle.mjs tools/tspin-bot/package-entry.js dist/tspin-keeper.js
fi
ls -la dist/tspin-keeper.js
