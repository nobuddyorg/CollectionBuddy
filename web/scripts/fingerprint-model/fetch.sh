#!/usr/bin/env bash
# DINOv2 ViT-S/14 (Apache-2.0), onnx-community's int8 (dynamically quantised) export at a pinned revision, into public/models/: docs/how-to/developer-guide.md#the-photo-lookup-model.
set -euo pipefail

cd "$(dirname "$0")"
REVISION=8b1f705a3a7f6f062f6bdd21986c1583d3ef105d
SOURCE_URL=https://huggingface.co/onnx-community/dinov2-small/resolve/$REVISION/onnx/model_quantized.onnx
MODEL_SHA256=c179f8f7f592449c4c1bca4cd124a7538021428c5ffb89afde9503935b197efb
# Renamed with the model: the file name is what retires the copy browsers cached (src/app/lib/fingerprint.ts).
TARGET=../../public/models/dinov2-small-int8.onnx

if [ -f "$TARGET" ] && echo "$MODEL_SHA256  $TARGET" | sha256sum --check --status; then
  echo "The fingerprint model is already in place."
  exit 0
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

curl --fail --location --silent --show-error --retry 3 --output "$work/model.onnx" "$SOURCE_URL"
echo "$MODEL_SHA256  $work/model.onnx" | sha256sum --check --quiet

mkdir -p "$(dirname "$TARGET")"
mv "$work/model.onnx" "$TARGET"
echo "The fingerprint model is in place: $(du -h "$TARGET" | cut -f1)."
