#!/usr/bin/env bash
set -euo pipefail

# English Center Management (Offline Rust Cashbox) — Linux Mint / Ubuntu Installer
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_NAME="english-center-pos-linux"
BIN_DIR="${HOME}/.local/bin"
DESKTOP_DIR="${HOME}/.local/share/applications"

echo "=== 1. Checking OS & installing native GTK/X11/Wayland/OpenGL build dependencies ==="
if ! command -v apt-get >/dev/null 2>&1; then
  echo "Error: apt-get not found. This installer targets Linux Mint / Ubuntu / Debian." >&2
  exit 1
fi

sudo apt-get update -qq || echo "Warning: apt-get update reported a third-party repository error (e.g. Docker); continuing with available Ubuntu/Mint package lists..."
sudo apt-get install -y \
  build-essential \
  pkg-config \
  libxcb-render0-dev \
  libxcb-shape0-dev \
  libxcb-xfixes0-dev \
  libxkbcommon-dev \
  libgl1-mesa-dev \
  libwayland-dev \
  curl

echo "=== 2. Checking Rust toolchain ==="
if [ -f "${HOME}/.cargo/env" ]; then
  # shellcheck source=/dev/null
  source "${HOME}/.cargo/env"
fi

if ! command -v cargo >/dev/null 2>&1; then
  echo "Installing rustup (stable toolchain)..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
  # shellcheck source=/dev/null
  source "${HOME}/.cargo/env"
fi

rustup default stable >/dev/null 2>&1 || true

echo "=== 3. Running unit tests & compiling release binary ==="
cd "$SCRIPT_DIR"
cargo test
cargo build --release

echo "=== 4. Installing binary & desktop launcher ==="
mkdir -p "$BIN_DIR" "$DESKTOP_DIR"
install -m 755 "target/release/${APP_NAME}" "${BIN_DIR}/${APP_NAME}"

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

echo ""
echo "Installation complete!"
echo "  Binary  : ${BIN_DIR}/${APP_NAME}"
echo "  Launcher: Applications -> Office -> English Center Management (Offline Cashbox)"
echo "  Run now : ${BIN_DIR}/${APP_NAME}"
