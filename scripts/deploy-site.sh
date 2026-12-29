#!/bin/sh
# Publish dist/ to publicdatadepot.com (bucket publicdatadepot-com, CloudFront
# E2I957LL36JT5Q). v1/ and report/ belong to the Lambda's nightly check: never overwritten
# or deleted here. Afterwards the Lambda republishes v1/ from its kept standings
# and the catalog just deployed.
set -e
cd "$(dirname "$0")/.."
A="$HOME/aws-cli/aws --profile personal"
$A s3 sync dist/ s3://publicdatadepot-com/ --delete --exclude 'v1/*' --exclude 'report/*' --cache-control 'no-cache' >/dev/null
$A lambda invoke --function-name data-index --payload '{"job":"publish"}' --cli-binary-format raw-in-base64-out /dev/null >/dev/null
$A cloudfront create-invalidation --distribution-id E2I957LL36JT5Q --paths '/*' --query 'Invalidation.Status' --output text
echo "deployed: https://publicdatadepot.com/"
