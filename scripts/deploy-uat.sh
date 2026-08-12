#!/usr/bin/env bash
# Deploy Stock Journal to UAT (S3 + CloudFront default domain).
#   bash scripts/deploy-uat.sh
# URL: https://d2lrjywrzled5u.cloudfront.net
set -euo pipefail
cd "$(dirname "$0")/.."

BUCKET="stock-journal-uat-x7k9m"
DISTRIBUTION_ID="E21ALPLFQ9NOEP"

npm run build

# Hashed assets cache forever; index.html revalidates every load.
aws s3 sync dist/ "s3://$BUCKET/" --delete \
  --cache-control "public,max-age=31536000,immutable" \
  --exclude "index.html"
aws s3 cp dist/index.html "s3://$BUCKET/index.html" \
  --cache-control "no-cache" --content-type "text/html"

# "/*" — the SPA serves index.html under "/", "/auth", etc., and each path is
# its own CloudFront cache key, so invalidating only /index.html misses them.
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*" >/dev/null
echo "Deployed: https://d2lrjywrzled5u.cloudfront.net"
