#!/usr/bin/env bash
set -euo pipefail

# English Center Management — Omada OC300 Cloudflare Tunnel Setup Wizard (Linux Mint / Ubuntu)
DEFAULT_OC300_URL="${OC300_URL:-https://192.168.0.1:443}"

# Terminal colors (when stdout is a TTY)
if [ -t 1 ]; then
  C_RESET='\033[0m'
  C_BOLD='\033[1m'
  C_BLUE='\033[1;34m'
  C_GREEN='\033[1;32m'
  C_YELLOW='\033[1;33m'
  C_RED='\033[1;31m'
  C_CYAN='\033[1;36m'
else
  C_RESET='' C_BOLD='' C_BLUE='' C_GREEN='' C_YELLOW='' C_RED='' C_CYAN=''
fi

info()  { printf "${C_BLUE}[INFO]${C_RESET} %s\n" "$*"; }
ok()    { printf "${C_GREEN}[OK]${C_RESET}   %s\n" "$*"; }
warn()  { printf "${C_YELLOW}[WARN]${C_RESET} %s\n" "$*"; }
err()   { printf "${C_RED}[ERR]${C_RESET}  %s\n" "$*" >&2; }
step()  { printf "\n${C_CYAN}${C_BOLD}=== %s ===${C_RESET}\n" "$*"; }

trim_ws() {
  local val="$1"
  val="${val#"${val%%[![:space:]]*}"}"
  val="${val%"${val##*[![:space:]]}"}"
  printf '%s' "$val"
}

extract_json_field() {
  local json="$1"
  local key="$2"
  printf '%s' "$json" | grep -oE "\"${key}\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" | head -n1 | sed -E 's/^[^:]*:[[:space:]]*"([^"]*)"$/\1/' || true
}

format_host_port() {
  local raw_url="$1"
  local proto="https"
  local rest="$raw_url"
  if [[ "$rest" == http://* ]]; then
    proto="http"
    rest="${rest#http://}"
  elif [[ "$rest" == https://* ]]; then
    proto="https"
    rest="${rest#https://}"
  fi
  rest="${rest%%/*}"
  if [[ "$rest" != *:* ]]; then
    if [[ "$proto" == "https" ]]; then
      rest="${rest}:443"
    else
      rest="${rest}:80"
    fi
  fi
  printf '%s' "$rest"
}

detect_arch() {
  local arch=""
  if command -v dpkg >/dev/null 2>&1; then
    arch="$(dpkg --print-architecture 2>/dev/null || true)"
  fi
  if [ -z "$arch" ]; then
    case "$(uname -m)" in
      x86_64|amd64) arch="amd64" ;;
      aarch64|arm64) arch="arm64" ;;
      armv7l|armhf) arch="armhf" ;;
      i386|i686) arch="386" ;;
      *) arch="" ;;
    esac
  fi
  case "$arch" in
    amd64|arm64|armhf|386) printf '%s' "$arch" ;;
    *)
      err "Unsupported CPU architecture: '${arch:-$(uname -m)}'. Supported: amd64, arm64, armhf, 386."
      exit 1
      ;;
  esac
}

preflight_checks() {
  step "Preflight Checks"
  if [ "$(uname -s)" != "Linux" ]; then
    err "This setup wizard is designed for Linux Mint / Debian / Ubuntu systems."
    exit 1
  fi
  for cmd in curl sudo systemctl; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
      err "Required command '$cmd' was not found. Please install it first."
      exit 1
    fi
  done
  ARCH="$(detect_arch)"
  ok "Linux environment detected (arch: $ARCH)."
}

verify_oc300() {
  step "Step 1 — Verify Local Omada OC300 Connection"
  while true; do
    printf "Local OC300 LAN URL [%s]: " "$DEFAULT_OC300_URL"
    read -r input_url
    input_url="$(trim_ws "$input_url")"
    OC300_URL="${input_url:-$DEFAULT_OC300_URL}"
    OC300_URL="${OC300_URL%/}"

    if [[ ! "$OC300_URL" =~ ^https?:// ]]; then
      warn "Adding https:// prefix..."
      OC300_URL="https://${OC300_URL}"
    fi

    info "Checking ${OC300_URL}/api/info ..."
    local body=""
    if body="$(curl -sk --connect-timeout 5 "${OC300_URL}/api/info" 2>/dev/null)" && [ -n "$body" ]; then
      local ver oid
      ver="$(extract_json_field "$body" "controllerVer")"
      oid="$(extract_json_field "$body" "omadacId")"
      if [ -n "$oid" ] || printf '%s' "$body" | grep -q '"errorCode"[[:space:]]*:[[:space:]]*0'; then
        ok "OC300 reachable! Firmware: ${ver:-unknown} | Omada ID: ${oid:-detected}"
        break
      fi
    fi

    warn "Could not reach ${OC300_URL}/api/info from this computer."
    warn "Make sure this Linux Mint PC is connected to your Staff/Main LAN (NOT the Guest Wi-Fi SSID)."
    printf "Choose: [r] Retry URL  [c] Continue anyway  [q] Quit [r]: "
    read -r retry_choice
    case "${retry_choice:-r}" in
      c|C)
        warn "Continuing with ${OC300_URL} (verify LAN connectivity before starting traffic)."
        break
        ;;
      q|Q)
        exit 0
        ;;
    esac
  done
}

install_cloudflared() {
  step "Step 2 — Install / Verify cloudflared"
  if command -v cloudflared >/dev/null 2>&1; then
    ok "cloudflared already installed: $(cloudflared --version | head -n1)"
    return 0
  fi

  local deb_url tmp_deb
  deb_url="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${ARCH}.deb"
  tmp_deb="$(mktemp /tmp/cloudflared-XXXXXX.deb)"

  info "Downloading official Cloudflare .deb (${ARCH}) from GitHub..."
  if ! curl -fsSL "$deb_url" -o "$tmp_deb"; then
    rm -f "$tmp_deb"
    err "Download failed from $deb_url"
    exit 1
  fi

  info "Installing cloudflared package (sudo password may be requested)..."
  if ! sudo dpkg -i "$tmp_deb"; then
    warn "Resolving dependencies via apt..."
    sudo apt-get update -qq
    sudo apt-get install -f -y
  fi
  rm -f "$tmp_deb"

  if ! command -v cloudflared >/dev/null 2>&1; then
    err "cloudflared installation did not succeed."
    exit 1
  fi
  ok "Installed: $(cloudflared --version | head -n1)"
}

verify_public_tunnel() {
  local public_url="$1"
  public_url="$(trim_ws "$public_url")"
  public_url="${public_url%/}"
  if [ -z "$public_url" ]; then
    warn "Skipped public verification."
    return 0
  fi

  info "Testing ${public_url}/api/info ..."
  local body=""
  if body="$(curl -s --connect-timeout 8 "${public_url}/api/info" 2>/dev/null)" && printf '%s' "$body" | grep -q '"controllerVer"'; then
    local ver
    ver="$(extract_json_field "$body" "controllerVer")"
    ok "Public Cloudflare Tunnel works! OC300 responded (Firmware: ${ver:-detected})."
  else
    warn "No valid OC300 /api/info JSON returned yet from ${public_url}."
    warn "Double-check in Cloudflare Zero Trust: Public Hostname Type, Service URL, and TLS -> No TLS Verify = ON."
  fi

  printf "\n${C_BOLD}Next step in English Center Management:${C_RESET}\n"
  printf "  1. Open Settings -> Integrations -> Guest Wi-Fi Captive Portal (Omada OC300)\n"
  printf "  2. Set OC300 Controller URL to: %s\n" "$public_url"
  printf "  3. Turn OFF 'Allow self-signed HTTPS certificate' (Cloudflare provides valid HTTPS)\n"
  printf "  4. Click 'Test & Discover Sites', pick your site, enable Portal, and Save.\n"
}

mode_token_install() {
  step "Permanent Tunnel — Cloudflare Zero Trust Token"
  cat <<'EOF'
In your browser:
  1. Go to https://one.dash.cloudflare.com/ -> Networks -> Tunnels -> Create a tunnel
  2. Choose 'Cloudflared', name it (e.g. center-oc300), and save
  3. On 'Install and run a connector' -> Debian / Linux, copy the token or full install command

EOF

  local raw_input token
  while true; do
    printf "Paste the full 'sudo cloudflared service install ...' command OR just the token: "
    read -r raw_input
    raw_input="$(trim_ws "$raw_input")"
    raw_input="${raw_input//\"/}"
    raw_input="${raw_input//\'/}"

    # Strip optional leading command prefixes
    token="$raw_input"
    token="${token#sudo }"
    token="$(trim_ws "$token")"
    token="${token#cloudflared }"
    token="$(trim_ws "$token")"
    token="${token#service }"
    token="$(trim_ws "$token")"
    token="${token#install }"
    token="$(printf '%s' "$token" | tr -d '[:space:]')"

    if [ "${#token}" -ge 20 ]; then
      break
    fi
    warn "That does not look like a valid Cloudflare tunnel token. Please try again."
  done

  info "Removing any previous cloudflared systemd service (if present)..."
  sudo cloudflared service uninstall >/dev/null 2>&1 || true

  info "Installing cloudflared systemd service..."
  sudo cloudflared service install "$token"
  sudo systemctl enable --now cloudflared
  sudo systemctl status cloudflared --no-pager -l | head -n 12 || true

  local svc_type="HTTPS"
  [[ "$OC300_URL" == http://* ]] && svc_type="HTTP"
  local host_port
  host_port="$(format_host_port "$OC300_URL")"

  cat <<EOF

${C_GREEN}${C_BOLD}Configure your Public Hostname in Cloudflare Zero Trust now:${C_RESET}
  - Subdomain / Domain : e.g. oc300.yourdomain.com
  - Service Type       : ${svc_type}
  - Service URL        : ${host_port}
  - Additional application settings -> TLS -> No TLS Verify : ON  (REQUIRED for OC300 self-signed SSL!)

EOF

  printf "After saving the Public Hostname, enter its full URL (e.g. https://oc300.yourdomain.com) [Enter to skip test]: "
  read -r pub_url
  verify_public_tunnel "$pub_url"
}

mode_cli_login_install() {
  step "Permanent Tunnel — CLI Login + /etc/cloudflared/config.yml"
  info "Launching 'cloudflared tunnel login' (approve your domain in the browser)..."
  cloudflared tunnel login

  local tunnel_name hostname
  printf "Tunnel name [center-oc300]: "
  read -r tunnel_name
  tunnel_name="$(trim_ws "${tunnel_name:-center-oc300}")"
  tunnel_name="${tunnel_name:-center-oc300}"

  while true; do
    printf "Full Cloudflare hostname for OC300 (e.g. oc300.yourdomain.com): "
    read -r hostname
    hostname="$(trim_ws "$hostname")"
    hostname="${hostname#https://}"
    hostname="${hostname#http://}"
    hostname="${hostname%%/*}"
    if [[ "$hostname" == *.* ]]; then
      break
    fi
    warn "Please enter a valid domain/subdomain (e.g. oc300.yourdomain.com)."
  done

  local create_out tunnel_uuid cred_src
  info "Creating tunnel '$tunnel_name'..."
  create_out="$(cloudflared tunnel create "$tunnel_name" 2>&1 || true)"
  printf '%s\n' "$create_out"

  tunnel_uuid="$(printf '%s' "$create_out" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -n1 || true)"
  if [ -z "$tunnel_uuid" ]; then
    tunnel_uuid="$(cloudflared tunnel list 2>/dev/null | awk -v name="$tunnel_name" '$2 == name { print $1; exit }' || true)"
  fi

  if [ -z "$tunnel_uuid" ]; then
    err "Could not determine Tunnel UUID. Inspect 'cloudflared tunnel list'."
    exit 1
  fi

  cred_src="${HOME}/.cloudflared/${tunnel_uuid}.json"
  if [ ! -f "$cred_src" ]; then
    err "Credentials file not found at $cred_src"
    exit 1
  fi

  info "Routing DNS '${hostname}' -> tunnel '${tunnel_name}'..."
  cloudflared tunnel route dns --overwrite-dns "$tunnel_name" "$hostname" || cloudflared tunnel route dns "$tunnel_name" "$hostname"

  info "Writing /etc/cloudflared/config.yml (noTLSVerify: true)..."
  sudo install -d -m 755 /etc/cloudflared
  sudo install -m 600 "$cred_src" "/etc/cloudflared/${tunnel_uuid}.json"

  sudo tee /etc/cloudflared/config.yml >/dev/null <<EOF
tunnel: ${tunnel_uuid}
credentials-file: /etc/cloudflared/${tunnel_uuid}.json

ingress:
  - hostname: ${hostname}
    service: ${OC300_URL}
    originRequest:
      noTLSVerify: true
  - service: http_status:404
EOF

  info "Installing and starting cloudflared systemd service..."
  sudo cloudflared service uninstall >/dev/null 2>&1 || true
  sudo cloudflared --config /etc/cloudflared/config.yml service install
  sudo systemctl enable --now cloudflared
  sleep 2
  verify_public_tunnel "https://${hostname}"
}

mode_quick_test_tunnel() {
  step "Temporary Quick Test Tunnel (trycloudflare.com)"
  info "Starting temporary tunnel to ${OC300_URL} (--no-tls-verify)..."
  info "Watch for the https://....trycloudflare.com URL below. Press Ctrl+C to stop."
  echo ""
  exec cloudflared tunnel --url "${OC300_URL}" --no-tls-verify
}

mode_service_tools() {
  step "cloudflared Service Maintenance"
  printf "  1) Check service status\n"
  printf "  2) View last 30 log lines\n"
  printf "  3) Uninstall cloudflared service\n"
  printf "  4) Back / Exit\n"
  printf "Select [1-4]: "
  read -r sub
  case "$sub" in
    1) sudo systemctl status cloudflared --no-pager -l || true ;;
    2) sudo journalctl -u cloudflared -n 30 --no-pager || true ;;
    3)
      sudo cloudflared service uninstall || true
      ok "Service uninstalled (if it was installed)."
      ;;
    *) ;;
  esac
}

main() {
  preflight_checks
  verify_oc300
  install_cloudflared

  step "Step 3 — Choose Cloudflare Tunnel Mode"
  printf "  1) Permanent Tunnel via Zero Trust Token  [Recommended — runs on boot]\n"
  printf "  2) Permanent Tunnel via CLI Login         [Creates /etc/cloudflared/config.yml]\n"
  printf "  3) Temporary Quick Test Tunnel            [trycloudflare.com, no account]\n"
  printf "  4) Service Status / Logs / Uninstall\n"
  printf "\nSelect an option [1-4] (default 1): "
  read -r choice

  case "${choice:-1}" in
    1) mode_token_install ;;
    2) mode_cli_login_install ;;
    3) mode_quick_test_tunnel ;;
    4) mode_service_tools ;;
    *)
      err "Invalid option: $choice"
      exit 1
      ;;
  esac
}

main "$@"
