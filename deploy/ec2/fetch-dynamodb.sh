#!/usr/bin/env bash
set -euo pipefail
target=${1:?Usage: fetch-dynamodb.sh EMPTY_TARGET_DIRECTORY}
mkdir -p "$target"
[[ -z "$(ls -A "$target")" ]] || { echo 'DynamoDB download target is not empty.' >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
base=https://d1ni2b6xgvw0s0.cloudfront.net/v2.x/dynamodb_local_latest.tar.gz
curl -fLsS --retry 2 --max-time 90 "$base" -o "$work/dynamo.tar.gz"
curl -fLsS --retry 2 --max-time 30 "$base.sha256" -o "$work/dynamo.sha256"
digest=$(awk 'NR==1{print $1}' "$work/dynamo.sha256")
[[ $digest =~ ^[[:xdigit:]]{64}$ ]] || { echo 'AWS checksum has an unexpected format.' >&2; exit 1; }
printf '%s  %s\n' "$digest" "$work/dynamo.tar.gz" | sha256sum -c -
tar --no-same-owner --no-same-permissions -xzf "$work/dynamo.tar.gz" -C "$target"
test -r "$target/DynamoDBLocal.jar"
