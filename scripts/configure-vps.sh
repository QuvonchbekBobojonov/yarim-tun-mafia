#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")/.."

if [[ -e .env ]]; then
  printf '%s\n' '.env already exists. Its current configuration was preserved.' >&2
  exit 1
fi

printf '%s\n' 'BotFather bergan oddiy bot API tokenini kiriting.'
read -rsp 'Bot tokeni: ' TELEGRAM_BOT_TOKEN
printf '\n'
export TELEGRAM_BOT_TOKEN
trap 'unset TELEGRAM_BOT_TOKEN' EXIT
node scripts/configure-vps.js "${1:?Pass the public HTTPS URL.}"
