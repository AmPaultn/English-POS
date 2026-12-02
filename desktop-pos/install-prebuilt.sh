#!/usr/bin/env bash
set -euo pipefail

# English Center Management (Offline Rust Cashbox) — Prebuilt Linux Binary Installer
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_NAME="english-center-pos-linux"
BIN_SRC="${SCRIPT_DIR}/${APP_NAME}"
BIN_DIR="${HOME}/.local/bin"
DESKTOP_DIR="${HOME}/.local/share/applications"

if [ ! -f "$BIN_SRC" ]; then
  echo "Error: Prebuilt binary not found at ${BIN_SRC}." >&2
  echo "Re-extract english-center-pos-linux-x86_64.tar.gz or run ./install-linux-mint.sh to build from source." >&2
  exit 1
fi

chmod +x "$BIN_SRC"

echo "=== 1. Checking Linux Mint / Ubuntu runtime libraries & CUPS printing ==="
NEEDS_APT=0
if ! command -v lp >/dev/null 2>&1 || ! command -v lpstat >/dev/null 2>&1; then
  NEEDS_APT=1
fi
if command -v ldd >/dev/null 2>&1 && ldd "$BIN_SRC" 2>/dev/null | grep -q "not found"; then
  NEEDS_APT=1
fi

if [ "$NEEDS_APT" -eq 1 ]; then
  if command -v apt-get >/dev/null 2>&1; then
    echo "Installing runtime dependencies (CUPS client / OpenGL / X11 / Wayland)..."
    sudo apt-get update -qq || echo "Warning: apt-get update reported a third-party repository error (e.g. Docker); continuing with available Ubuntu/Mint package lists..."
    sudo apt-get install -y \
      cups-client \
      libgl1 \
      libxkbcommon0 \
      libxcb-render0 \
      libxcb-shape0 \
      libxcb-xfixes0 \
      libwayland-client0 || echo "Warning: could not install all optional packages via apt; continuing binary installation..."
  else
    echo "Warning: apt-get not found; ensure CUPS (lp/lpstat), OpenGL, and X11/Wayland runtime libs are installed."
  fi
else
  echo "All runtime libraries and CUPS utilities are already present."
fi

echo "=== 2. Installing ${APP_NAME} & desktop launcher ==="
mkdir -p "$BIN_DIR" "$DESKTOP_DIR"
install -m 755 "$BIN_SRC" "${BIN_DIR}/${APP_NAME}"

cat > "${DESKTOP_DIR}/english-center-pos.desktop" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=English Center Management (Offline Cashbox)
Comment=Offline-first Cashbox POS synced with Firebase Firestore
Exec=${BIN_DIR}/${APP_NAME}
Terminal=false
Categories=Office;Finance;
StartupNotify=true
EOF

chmod 644 "${DESKTOP_DIR}/english-center-pos.desktop"
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
fi

if command -v ldd >/dev/null 2>&1; then
  MISSING_LIBS="$(ldd "${BIN_DIR}/${APP_NAME}" 2>/dev/null | grep "not found" || true)"
  if [ -n "$MISSING_LIBS" ]; then
    echo ""
    echo "Warning: some shared libraries were not found:"
    echo "$MISSING_LIBS"
  fi
fi

echo ""
echo "Installation complete!"
echo "  Binary  : ${BIN_DIR}/${APP_NAME}"
echo "  Launcher: Applications -> Office -> English Center Management (Offline Cashbox)"
echo "  Run now : ${BIN_DIR}/${APP_NAME}"
if command -v lpstat >/dev/null 2>&1; then
  echo ""
  echo "Detected CUPS printers:"
  lpstat -p -d 2>/dev/null || echo "  (None configured yet — configure your thermal printer in System Printers / http://localhost:631)"
fi
