#!/usr/bin/env bash
# Puts the English OCR model where a release's build packs it: apps/web/ocr-model/eng.traineddata.gz
# (next.config.ts). The masking step reads it from the folder OCR_LANG_PATH names, never from the
# internet; without it no scanned page and no photo is taken. It is the model CI's masking tests read
# (ci.yml): the package's version and the file's checksum are the same.
set -euo pipefail
cd "$(dirname "$0")/../../apps/web"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
(cd "$work" && npm pack --silent @tesseract.js-data/eng@1.0.0 > /dev/null)
mkdir -p ocr-model
tar -xzf "$work/tesseract.js-data-eng-1.0.0.tgz" -C ocr-model --strip-components=2 \
  package/4.0.0_best_int/eng.traineddata.gz
if ! echo "45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91  ocr-model/eng.traineddata.gz" |
  sha256sum -c - > /dev/null; then
  rm -f ocr-model/eng.traineddata.gz
  echo 'The OCR model downloaded is not the one that is pinned.'
  exit 1
fi
echo 'The OCR model is in apps/web/ocr-model.'
