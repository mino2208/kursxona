#!/usr/bin/env bash
# PostgreSQL zaxira nusxasi (pg_dump, siqilgan format). Server ishlab turganda ham xavfsiz.
#   npm run backup                      — qo'lda
#   systemd taymer (deploy/install.sh)  — har kuni avtomatik
# Tiklash (server TO'XTATILGAN holda):
#   systemctl --user stop kursxona
#   pg_restore --clean --if-exists --no-owner -d kursxona_app backups/pg/<fayl>.dump
#   systemctl --user start kursxona
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB="${PGDATABASE:-kursxona_app}"
DIR="${BACKUP_DIR:-$APP_DIR/backups}/pg"
KEEP_DAYS="${KEEP_DAYS:-14}"

mkdir -p "$DIR"
chmod 700 "$DIR"
FILE="$DIR/$DB-$(date +%F_%H%M%S).dump"

# Avval vaqtinchalik faylga — yarim yozilgan zaxira hech qachon "tayyor" ko'rinmasin
pg_dump --format=custom --no-owner --dbname="$DB" --file="$FILE.tmp"
mv "$FILE.tmp" "$FILE"
chmod 600 "$FILE"

# Eski zaxiralarni o'chirish (oxirgi KEEP_DAYS kun saqlanadi)
find "$DIR" -name "$DB-*.dump" -type f -mtime +"$KEEP_DAYS" -delete

echo "Zaxira tayyor: $FILE ($(du -h "$FILE" | cut -f1))"
