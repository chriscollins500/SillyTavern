#!/usr/bin/env bash

# Make sure pwd is the directory of the script
cd "$(dirname "$0")"

node src/check-node.js || exit 1

if ! command -v npm &> /dev/null
then
    echo -e "\033[0;31mnpm was not found in PATH. Install Node.js from https://nodejs.org/\033[0m"
    exit 1
fi

echo "Installing Node Modules..."
export NODE_ENV=production
npm install --no-save --no-audit --no-fund --loglevel=error --no-progress --omit=dev --ignore-scripts || exit 1

echo "Entering SillyTavern..."
node "server.js" "$@"
