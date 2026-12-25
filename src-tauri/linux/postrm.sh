#!/bin/sh
# Полная очистка данных приложения при удалении пакета (не при обновлении).
set -e

case "$1" in
  remove|purge)
    for home in /home/* /root; do
      [ -d "$home" ] || continue
      rm -rf \
        "$home/.local/share/io.github.zoom1fy.lcd-character-generator" \
        "$home/.cache/io.github.zoom1fy.lcd-character-generator" \
        "$home/.config/io.github.zoom1fy.lcd-character-generator"
    done
    ;;
esac

exit 0
