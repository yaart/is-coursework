#!/usr/bin/env bash
# Build the React frontend, put it into the Spring Boot static resources and
# package a single runnable jar.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root/frontend"

if [ -f package-lock.json ]; then
  npm ci --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi
npm run build

cd "$root"
rm -rf backend/src/main/resources/static
mkdir -p backend/src/main/resources/static
cp -a frontend/dist/. backend/src/main/resources/static/

cd "$root/backend"
mvn -DskipTests package

echo
echo "Jar: $root/backend/target/polyclinic-backend-0.0.1-SNAPSHOT.jar"
