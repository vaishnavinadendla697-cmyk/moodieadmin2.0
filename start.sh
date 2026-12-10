#!/bin/sh
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
echo "Starting the MoodieFoodie ADMIN app on http://localhost:3001"
node backend.js
