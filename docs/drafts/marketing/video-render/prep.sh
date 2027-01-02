#!/usr/bin/env bash
# Copies the real app screens and brand files the renders use into ./assets.
# Screens come from public/images/app (made from fictional demo data by scripts/app-screens.mjs: Today and Find time).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$here/../../../.."
mkdir -p "$here/assets" "$here/out"
cp "$root"/public/images/app/*.webp "$here/assets/"
mkdir -p "$here/assets/cs"
cp "$root"/public/images/app/cs/*.webp "$here/assets/cs/"
cp "$root"/public/brand/mark.svg "$root"/public/brand/logo-lockup.svg "$here/assets/"
echo "assets ready: $(find "$here/assets" -type f | wc -l) files"
