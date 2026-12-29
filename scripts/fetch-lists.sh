#!/bin/sh
# Refresh the community lists in raw/ (then `yarn ingest`).
set -e
cd "$(dirname "$0")/.."
mkdir -p raw
curl -sfL -m 60 https://raw.githubusercontent.com/public-apis/public-apis/master/README.md -o raw/public-apis.md
curl -sfL -m 60 https://raw.githubusercontent.com/public-api-lists/public-api-lists/master/README.md -o raw/public-api-lists.md
curl -sfL -m 120 https://api.apis.guru/v2/list.json -o raw/apis-guru.json
wc -c raw/*
