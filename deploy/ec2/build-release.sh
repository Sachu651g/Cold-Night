#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/../.." && pwd)
out=${1:?Usage: bash deploy/ec2/build-release.sh EMPTY_OUTPUT_DIRECTORY}
mkdir -p "$out"
out=$(cd "$out" && pwd)
[[ -z "$(ls -A "$out")" ]] || { echo 'Use an empty release directory.' >&2; exit 1; }
cd "$root"
npm ci
mvn -B -f backend/pom.xml package
VITE_API_MODE=ec2 VITE_API_URL= ./node_modules/.bin/vite build --outDir "$out/public" --emptyOutDir
install -m 0644 backend/target/coldnight.jar "$out/"
install -m 0644 deploy/ec2/{coldnight-app.service,coldnight-dynamo.service,install-release.sh,fetch-dynamodb.sh} "$out/"
install -m 0644 deploy/ec2/README.md "$out/README.md"
