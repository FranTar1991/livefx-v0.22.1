#!/usr/bin/env bash
set -Eeuo pipefail
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[[ "$(uname -s)" == "Darwin" ]] || exit 0

SOURCE="$PROJECT_ROOT/native/macos/LiveFXMicrophoneHelper.swift"
INFO_PLIST="$PROJECT_ROOT/native/macos/Info.plist"
BUNDLE="$PROJECT_ROOT/native/build/LiveFXMicrophoneHelper.app"
CONTENTS="$BUNDLE/Contents"
EXECUTABLE="$CONTENTS/MacOS/LiveFXMicrophoneHelper"

SWIFT_COMPILER="$(xcrun --find swiftc 2>/dev/null || command -v swiftc || true)"
if [[ -z "$SWIFT_COMPILER" || ! -x "$SWIFT_COMPILER" ]]; then
  echo "[ERROR] Apple's Swift compiler was not found. Microphone acoustic detection cannot be built."
  echo "[INFO] Install or update Apple's Command Line Tools, then run bash start again."
  exit 1
fi

# xcrun --find swiftc returns the real compiler binary. Unlike the /usr/bin
# shim, that binary may not infer the active macOS SDK automatically. Pass
# the SDK explicitly so Swift can locate the platform standard library.
MACOS_SDK="$(xcrun --sdk macosx --show-sdk-path 2>/dev/null || true)"
if [[ -z "$MACOS_SDK" || ! -d "$MACOS_SDK" ]]; then
  echo "[ERROR] Apple's macOS SDK could not be located."
  echo "[DIAGNOSTIC] Active developer directory: $(xcode-select -p 2>/dev/null || echo unavailable)"
  echo "[INFO] Open System Settings → General → Software Update and install any available Command Line Tools update."
  exit 1
fi

if [[ ! -x "$EXECUTABLE" || "$SOURCE" -nt "$EXECUTABLE" || "$INFO_PLIST" -nt "$CONTENTS/Info.plist" ]]; then
  echo "[INFO] Building the native macOS microphone audio-detection helper..."
  echo "[INFO] Swift compiler: $SWIFT_COMPILER"
  echo "[INFO] macOS SDK: $MACOS_SDK"
  mkdir -p "$CONTENTS/MacOS"
  if ! "$SWIFT_COMPILER" -sdk "$MACOS_SDK" -O -swift-version 5 \
    -module-cache-path /tmp/livefx-swift-module-cache \
    -framework Foundation -framework AppKit -framework AVFoundation \
    -o "$EXECUTABLE" "$SOURCE"; then
    echo "[ERROR] Swift could not compile the native audio helper using the SDK above."
    echo "[DIAGNOSTIC] Swift version: $("$SWIFT_COMPILER" --version 2>&1 | head -n 1)"
    echo "[DIAGNOSTIC] SDK version: $(/usr/libexec/PlistBuddy -c 'Print :ProductVersion' "$MACOS_SDK/System/Library/CoreServices/SystemVersion.plist" 2>/dev/null || echo unknown)"
    rm -f "$EXECUTABLE"
    exit 1
  fi
  cp "$INFO_PLIST" "$CONTENTS/Info.plist"
  printf 'APPL????' > "$CONTENTS/PkgInfo"
  if command -v codesign >/dev/null 2>&1; then
    codesign --force --deep --sign - "$BUNDLE" >/dev/null 2>&1 || echo "[WARN] Ad-hoc signing failed; macOS may require additional permission approval."
  fi
  echo "[INFO] Native microphone detection helper built successfully."
else
  echo "[INFO] Native microphone detection helper is up to date."
fi
