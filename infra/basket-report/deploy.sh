#!/usr/bin/env bash
# Build + deploy the basket-report Lambda (container image).
#   SERVICE_ROLE_KEY=... bash infra/basket-report/deploy.sh
# Reads SUPABASE_DB_PASSWORD from the repo .env; needs docker + aws CLI.
set -euo pipefail
cd "$(dirname "$0")"

REGION="ap-northeast-1"
ACCOUNT="906548967323"
REPO="basket-report"
FN="basket-report"
IMAGE="$ACCOUNT.dkr.ecr.$REGION.amazonaws.com/$REPO:latest"
ROLE="arn:aws:iam::$ACCOUNT:role/basket-report-lambda-role"

SUPABASE_DB_PASSWORD="$(grep '^SUPABASE_DB_PASSWORD=' ../../.env | cut -d= -f2- | tr -d '\r')"
export SUPABASE_DB_PASSWORD
: "${SERVICE_ROLE_KEY:?set SERVICE_ROLE_KEY in the environment}"
DB_URL="postgresql://postgres.smzpnariieghorlkiyhf:${SUPABASE_DB_PASSWORD}@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres"

aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"
# --provenance/--sbom off: Lambda rejects OCI manifest lists (attestations)
docker build --platform linux/amd64 --provenance=false --sbom=false -t "$REPO" .
docker tag "$REPO:latest" "$IMAGE"
docker push "$IMAGE"

ENV_VARS="Variables={SUPABASE_URL=https://smzpnariieghorlkiyhf.supabase.co,SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY,SUPABASE_DB_URL=$DB_URL}"
if aws lambda get-function --function-name "$FN" --region "$REGION" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$FN" --image-uri "$IMAGE" --region "$REGION" >/dev/null
  aws lambda wait function-updated --function-name "$FN" --region "$REGION"
  aws lambda update-function-configuration --function-name "$FN" --region "$REGION" \
    --timeout 900 --memory-size 3008 --environment "$ENV_VARS" >/dev/null
else
  aws lambda create-function --function-name "$FN" --region "$REGION" \
    --package-type Image --code "ImageUri=$IMAGE" --role "$ROLE" \
    --timeout 900 --memory-size 3008 --environment "$ENV_VARS" >/dev/null
fi
aws lambda wait function-active-v2 --function-name "$FN" --region "$REGION"

# Daily schedule: 02:40 UTC Tue–Sat (after the 02:10 breadth/bars cron), i.e.
# 10:40 HKT covering the just-closed US session.
aws events put-rule --name basket-report-daily --region "$REGION" \
  --schedule-expression "cron(40 2 ? * TUE-SAT *)" >/dev/null
aws lambda add-permission --function-name "$FN" --region "$REGION" \
  --statement-id events-basket-report --action lambda:InvokeFunction \
  --principal events.amazonaws.com \
  --source-arn "arn:aws:events:$REGION:$ACCOUNT:rule/basket-report-daily" 2>/dev/null || true
aws events put-targets --rule basket-report-daily --region "$REGION" \
  --targets "Id=basket-report,Arn=arn:aws:lambda:$REGION:$ACCOUNT:function:$FN" >/dev/null

echo "Deployed: $FN (schedule basket-report-daily, cron 02:40 UTC Tue-Sat)"
