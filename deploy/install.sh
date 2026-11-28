#!/usr/bin/env bash
# Kursxona serverini shu kompyuterga o'rnatish (systemd foydalanuvchi xizmati, sudo shart emas):
#   • kursxona.service        — server; kompyuter yoqilganda o'zi ishga tushadi, yiqilsa qayta turadi
#   • kursxona-backup.timer   — har kuni soat 21:00 da pg_dump zaxira (o'tkazib yuborilsa — keyingi yoqilishda)
#
#   bash deploy/install.sh            — o'rnatish / yangilash (qayta ishga tushirsa bo'ladi)
#   bash deploy/install.sh --remove   — o'chirish (ma'lumotlar va zaxiralar qoladi)
#
# Sozlash: PORT (standart 8080), PGDATABASE (kursxona_app), BACKUP_TIME (21:00)
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
PORT="${PORT:-8080}"
DB="${PGDATABASE:-kursxona_app}"
BACKUP_TIME="${BACKUP_TIME:-21:00}"
NODE="$(command -v node || true)"

if [[ "${1:-}" == "--remove" ]]; then
  systemctl --user disable --now kursxona.service kursxona-backup.timer 2>/dev/null || true
  rm -f "$UNIT_DIR/kursxona.service" "$UNIT_DIR/kursxona-backup.service" "$UNIT_DIR/kursxona-backup.timer"
  systemctl --user daemon-reload
  echo "Kursxona xizmati o'chirildi. Ma'lumotlar ($DB bazasi) va backups/ papkasi saqlanib qoldi."
  exit 0
fi

[[ -n "$NODE" ]] || { echo "Xato: node topilmadi (Node 20+ kerak)"; exit 1; }
"$NODE" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' || { echo "Xato: Node 20+ kerak, hozir: $("$NODE" -v)"; exit 1; }
psql -d "$DB" -Atc 'select 1' >/dev/null || { echo "Xato: PostgreSQL'dagi '$DB' bazasiga ulanib bo'lmadi"; exit 1; }

echo "1/4 Frontend yig'ilmoqda (npm run build)…"
cd "$APP_DIR"
npm run build --silent >/dev/null

echo "2/4 systemd fayllari yozilmoqda: $UNIT_DIR"
mkdir -p "$UNIT_DIR"
cat > "$UNIT_DIR/kursxona.service" <<UNIT
[Unit]
Description=Kursxona — o'quv markazi serveri
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
Environment=PORT=$PORT
Environment=HOST=0.0.0.0
Environment=PGDATABASE=$DB
ExecStart=$NODE $APP_DIR/server/index.js
# PostgreSQL hali tayyor bo'lmasa yoki xato bo'lsa — 5 soniyadan keyin qayta urinadi
Restart=always
RestartSec=5
TimeoutStopSec=10

[Install]
WantedBy=default.target
UNIT

cat > "$UNIT_DIR/kursxona-backup.service" <<UNIT
[Unit]
Description=Kursxona — PostgreSQL zaxira nusxasi

[Service]
Type=oneshot
Environment=PGDATABASE=$DB
ExecStart=/usr/bin/env bash $APP_DIR/scripts/backup.sh
UNIT

cat > "$UNIT_DIR/kursxona-backup.timer" <<UNIT
[Unit]
Description=Kursxona — har kunlik zaxira

[Timer]
OnCalendar=*-*-* $BACKUP_TIME:00
# Kompyuter o'chiq bo'lgan bo'lsa — keyingi yoqilishda bajariladi
Persistent=true

[Install]
WantedBy=timers.target
UNIT

echo "3/4 Xizmatlar yoqilmoqda…"
systemctl --user daemon-reload
systemctl --user enable kursxona.service kursxona-backup.timer >/dev/null
systemctl --user restart kursxona.service
systemctl --user start kursxona-backup.timer

echo "4/4 Tekshirilmoqda…"
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
if ! curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  echo "Xato: server javob bermadi. Jurnal: journalctl --user -u kursxona -n 50"
  exit 1
fi

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "✅ Kursxona ishlayapti:"
echo "   Shu kompyuterda:   http://localhost:$PORT"
MDNS="$(hostname | tr '[:upper:]' '[:lower:]').local"
echo "   Wi-Fi'dagi boshqa qurilmalardan: http://$MDNS:$PORT  (o'zgarmaydigan nom)"
[[ -n "$IP" ]] && echo "                    yoki IP orqali: http://$IP:$PORT  (Wi-Fi qayta ulanganda o'zgarishi mumkin)"
echo "   Kunlik zaxira:     soat $BACKUP_TIME, backups/pg/ (oxirgi 14 kun)"
echo

if [[ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" != "yes" ]]; then
  if loginctl enable-linger "$USER" 2>/dev/null; then
    echo "Kompyuter yoqilishi bilan (hali hech kim kirmasdan) ishga tushadi."
  else
    echo "⚠️  Hozircha server faqat siz Ubuntu'ga kirgandan keyin ishga tushadi."
    echo "   Kompyuter yoqilishi bilan ishlashi uchun bir marta bajaring:"
    echo "     sudo loginctl enable-linger $USER"
  fi
fi
