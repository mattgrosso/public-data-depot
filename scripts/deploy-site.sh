#!/bin/sh
# Publish dist/ to mattgrosso.com/data/ (the site's bucket; the portfolio's own
# deploy leaves data/* alone). v1/ belongs to the Lambda's nightly check: never
# overwritten or deleted here. Afterwards the Lambda republishes v1/ from its
# kept standings and the catalog just deployed.
set -e
cd "$(dirname "$0")/.."
A="$HOME/aws-cli/aws --profile personal-deploy"
$A s3 sync dist/ s3://mattgrosso-com/data/ --delete --exclude 'v1/*' --cache-control 'no-cache' >/dev/null
$HOME/aws-cli/aws --profile personal lambda invoke --function-name data-index --payload '{"job":"publish"}' --cli-binary-format raw-in-base64-out /dev/null >/dev/null
$A cloudfront create-invalidation --distribution-id E3ETNBYOFAD0IZ --paths '/data/*' --query 'Invalidation.Status' --output text
echo "deployed: https://mattgrosso.com/data/"
