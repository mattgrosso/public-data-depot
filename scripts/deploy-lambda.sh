#!/bin/sh
# Ship the Lambda (lambda/, lib/, the catalog). The worker token comes from
# ~/.config/data-index/config.json and goes straight into the function's
# environment; it is never printed.
set -e
cd "$(dirname "$0")/.."
AWS="$HOME/aws-cli/aws --profile personal"
F=data-index
HIT=$(grep -o "https://[a-z0-9.-]*/api/hit" web/usage.js | head -1)
TOKEN=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(require("os").homedir()+"/.config/data-index/config.json","utf8")).workerToken)')
rm -f lambda.zip && zip -q lambda.zip package.json lambda/index.mjs lib/catalog.mjs lib/check.mjs lib/mcp.mjs lib/tools.mjs lib/report.mjs lib/pages.mjs lib/guide.mjs web/render.js data/sources.json data/findings.json
$AWS lambda update-function-code --function-name $F --zip-file fileb://lambda.zip >/dev/null
$AWS lambda wait function-updated --function-name $F
$AWS lambda update-function-configuration --function-name $F --environment "Variables={BUCKET=data-index-mjg,SITE_BUCKET=publicdatadepot-com,SITE_PREFIX=v1/,HIT_URL=$HIT,WORKER_TOKEN=$TOKEN}" >/dev/null
$AWS lambda wait function-updated --function-name $F
rm -f lambda.zip
echo "lambda deployed"
