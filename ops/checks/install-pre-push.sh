#!/bin/sh
# Installs the pre-push check in this clone. It changes nothing outside the hooks folder of the clone.
set -eu
cd "$(dirname "$0")/../.."
if [ -n "$(git config core.hooksPath || :)" ]; then
  echo "private-data gate: core.hooksPath is set, so the hooks are not those of this clone alone. Nothing was changed." >&2
  exit 1
fi
hook=$(git rev-parse --git-path hooks)/pre-push
if [ -e "$hook" ] && ! grep -q "Aidar private-data gate" "$hook"; then
  echo "private-data gate: $hook exists and is not ours. Nothing was changed." >&2
  exit 1
fi
mkdir -p "$(dirname "$hook")"
cp ops/checks/pre-push "$hook"
chmod +x "$hook"
