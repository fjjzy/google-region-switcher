#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
PKG_NAME="google-region-switcher-v1.5.2.zip"

echo "==> 1. 运行自动化测试与语法校验..."
node --test "$ROOT_DIR"/tests/*.test.mjs

echo "==> 2. 打包扩展分发包..."
mkdir -p "$DIST_DIR"
rm -f "$DIST_DIR/$PKG_NAME"
(
  cd "$ROOT_DIR"
  zip -rq "$DIST_DIR/$PKG_NAME" manifest.json icons src README.md -x "*.DS_Store"
)

echo "==> 打包完成：$DIST_DIR/$PKG_NAME"
ls -lh "$DIST_DIR/$PKG_NAME"
