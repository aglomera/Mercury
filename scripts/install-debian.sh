#!/usr/bin/env bash
set -euo pipefail

echo "=== Mercury — Preparação de ambiente Linux (Debian) ==="

if ! command -v apt-get >/dev/null 2>&1; then
  echo "Aviso: apt-get não encontrado. Instale manualmente as equivalentes na sua distro."
  exit 0
fi

SESSION_TYPE="${XDG_SESSION_TYPE:-unknown}"
echo "Sessão gráfica detectada: ${SESSION_TYPE}"

PACKAGES=(
  xdotool
  wmctrl
  scrot
  xclip
  ethtool
  python3
  curl
)

if [[ "${SESSION_TYPE}" == "wayland" ]]; then
  echo "Wayland detectado — adicionando ferramentas opcionais (ydotool, grim, wl-clipboard)..."
  PACKAGES+=(ydotool grim wl-clipboard)
fi

echo "Instalando pacotes: ${PACKAGES[*]}"
sudo apt-get update
sudo apt-get install -y "${PACKAGES[@]}"

echo ""
echo "Pacotes instalados com sucesso!"
echo "Próximos passos:"
echo "  1. Para X11: controle de tela, mouse, teclado e janelas já está pronto."
echo "  2. Para Wayland: configure o daemon ydotoold se desejar controle de mouse/teclado via ydotool."
echo "  3. Para Wake-on-LAN: consulte docs/wake-on-lan-debian.md"
echo "  4. Para iniciar o host Electron:"
echo "     cd desktop-electron && npm install && npm run build && npm start"
