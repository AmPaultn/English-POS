# English Center Management — Native Offline Linux Cashbox (Rust)

Native Linux desktop Cashbox POS built with **Rust**, **`eframe` / `egui`**, **SQLite** (local persistence + sync queue), and **Firebase Auth + Firestore REST API v1** sync.

## Features
- **Works Offline:** Products, members, business receipt settings, recent sales, and your Firebase session are cached per site in local SQLite (`~/.local/share/english-center-pos-linux/pos_<site>.db` with `0600` file permissions).
- **Direct Silent Receipt Printing (No Preview):** Completing a sale prints straight to your configured CUPS thermal printer via `lp` without popping up a preview modal (`Auto-print on sale (no preview)` enabled by default). Supports choosing any discovered CUPS printer (`lpstat -e` / `lpstat -a`) or System Default, a `Test Print` button, optional **Raw ESC/POS cut** (`lp -o raw` with ESC `@` + `GS V 66 3` cut), and direct `Print` or optional `Preview` from **Sales & Queue**.
- **Atomic Firestore Sync Queue:** Sales completed offline save instantly to SQLite, deduct local stock, update local member points/passes, and flush atomically via Firestore `documents:commit` (idempotent `currentDocument.exists = false`, `REQUEST_TIME` server timestamps, stock `increment` transforms, loyalty point transforms).
- **Multi-Site Ready:** Switch cleanly between configured sites with separate local SQLite databases while keeping machine printer settings shared in `~/.local/share/english-center-pos-linux/printer.json`.
- **Omada Wi-Fi Codes:** Automatically generates a 6-character `wifiCode` on Day/Hourly/Week/Month/Flex passes when `settings/omada.isEnabled` is true and includes it on the thermal receipt.

## Option A — Install Prebuilt Release Directly from Settings (Recommended)
Whenever changes are pushed to `main`, GitHub Actions builds and publishes `english-center-pos-linux-x86_64.tar.gz` directly to **Settings -> Mobile & Desktop Apps -> Linux Offline Desktop POS (Rust)** in your English Center Management web app.

Extract the downloaded archive and run without needing Rust installed:
```bash
chmod +x install-prebuilt.sh
./install-prebuilt.sh
```
Or copy and run the 1-line installer/updater command shown on the Settings card.

## Option B — Build from Source on Linux Mint / Ubuntu
Run inside this repo on your Linux Mint PC:
```bash
chmod +x desktop-pos/install-linux-mint.sh
./desktop-pos/install-linux-mint.sh
```
That installs required X11/Wayland/OpenGL dev libraries, installs Rust if needed, runs `cargo test`, builds `--release`, and installs `~/.local/bin/english-center-pos-linux` plus an Applications menu entry (**Office -> English Center Management (Offline Cashbox)**).

## Build Manually
```bash
cd desktop-pos
cargo test
cargo run --release
```
