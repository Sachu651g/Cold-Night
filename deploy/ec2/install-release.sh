#!/usr/bin/env bash
set -euo pipefail
test "$EUID" = 0 || { echo 'Run sudo bash install-release.sh on the intended EC2 instance.' >&2; exit 1; }
kit=$(cd -- "$(dirname -- "$0")" && pwd)
for file in coldnight.jar public/index.html coldnight-app.service coldnight-dynamo.service fetch-dynamodb.sh; do test -s "$kit/$file"; done
[[ $(uname -m) = x86_64 ]] || { echo 'This verified release targets x86_64 Linux.' >&2; exit 1; }
for binary in java curl tar sha256sum systemctl; do command -v "$binary" >/dev/null || { echo "Install $binary before continuing." >&2; exit 1; }; done
/usr/bin/java -version 2>&1 | grep -q 'version "21\.' || { echo 'Set /usr/bin/java to Java 21 before continuing.' >&2; exit 1; }
base=/opt/coldnight
if ! getent passwd coldnight >/dev/null; then useradd --system --user-group --no-create-home --shell /usr/sbin/nologin coldnight; fi
install -d -m 0755 "$base" "$base/releases"
install -d -m 0750 -o coldnight -g coldnight /var/lib/coldnight
stage=$(mktemp -d "$base/.setup.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
if [[ ! -r "$base/dynamodb/DynamoDBLocal.jar" ]]; then
  bash "$kit/fetch-dynamodb.sh" "$stage/dynamodb"
  mv -T "$stage/dynamodb" "$base/dynamodb"
fi
revision="$(date -u +%Y%m%dT%H%M%SZ)-$(basename "$stage" | cut -d. -f3)"
next="$base/releases/$revision"
install -d -m 0755 "$next"
install -m 0644 "$kit/coldnight.jar" "$next/"
cp -R "$kit/public" "$next/public"
chmod -R a+rX "$next"
old=$(readlink "$base/current" || true)
ln -s "$next" "$stage/current"
mv -Tf "$stage/current" "$base/current"
[[ -z "$old" ]] || { ln -s "$old" "$stage/previous"; mv -Tf "$stage/previous" "$base/previous"; }
install -m 0644 "$kit/coldnight-app.service" "$kit/coldnight-dynamo.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now coldnight-dynamo.service
systemctl enable coldnight-app.service
systemctl restart coldnight-app.service
for i in $(seq 1 45); do
  if curl --noproxy '*' -fsS --max-time 1 http://127.0.0.1:8080/ >/dev/null; then
    echo 'ColdNight is responding on this instance at 127.0.0.1:8080. Use the SSH tunnel, not a public 8080/8000 rule.'
    exit 0
  fi
  sleep 1
done
if [[ -n "$old" ]]; then
  ln -s "$old" "$stage/rollback"; mv -Tf "$stage/rollback" "$base/current"
  systemctl restart coldnight-app.service
fi
journalctl -u coldnight-app -n 25 --no-pager >&2 || true
exit 1
