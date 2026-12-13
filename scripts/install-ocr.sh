#!/usr/bin/env bash
# Install the OCR engine used for scanned images and scanned PDFs.
set -euo pipefail

if command -v tesseract >/dev/null 2>&1; then
  echo "Tesseract is already installed: $(tesseract --version | head -1)"
  exit 0
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "Install Tesseract with your system package manager, then restart the AI service." >&2
  exit 1
fi

SUDO=""
if [ "$(id -u)" -ne 0 ]; then
  SUDO="sudo"
fi

$SUDO apt-get update
$SUDO DEBIAN_FRONTEND=noninteractive apt-get install -y \
  tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin tesseract-ocr-mar poppler-utils

echo "Installed: $(tesseract --version | head -1)"
