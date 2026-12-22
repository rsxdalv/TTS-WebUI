#!/bin/sh
# Start the app as an unprivileged user.
#
# The image used to run as root, so the folders docker compose bind-mounts from the
# host (./data, ./outputs, ./favorites) hold files that root created. An app that
# no longer is root could not write to them after an update. This script runs as
# root only long enough to hand the root-owned entries of those folders to the
# app's user, then drops root for good.
#
#   TTS_WEBUI_RUN_AS_ROOT=1   skip all of this and run as root, as the image used to
#
# Only entries owned by root are changed. A folder that belongs to another host user
# is left alone (taking over a host user's files would lock them out of their own
# folder); the script says so, and the folder has to be made writable for the app's
# user (uid 1000) by whoever owns it.
set -eu

APP_USER=appuser
APP_ROOT=${TTS_WEBUI_ROOT:-/app/tts-webui}

# config.json, .env and .env.user are kept in data/config, so they survive a recreated container (an image
# update). The files the app opens are links to them; the Go core writes through the link.
keep_in_data() {
  [ -w "$APP_ROOT" ] && mkdir -p "$APP_ROOT/data/config" 2>/dev/null || return 0
  for f in config.json .env .env.user; do
    src=$APP_ROOT/$f
    [ -L "$src" ] && continue
    if [ -e "$src" ]; then
      # A file mounted there on its own stays where it is.
      awk -v p="$src" '$5 == p { found = 1 } END { exit !found }' /proc/self/mountinfo && continue
      if [ -e "$APP_ROOT/data/config/$f" ]; then
        echo "tts-webui: warning: $src is used and data/config/$f is ignored; remove one of them" >&2
        continue
      fi
      mv "$src" "$APP_ROOT/data/config/$f" || continue
    fi
    ln -s "data/config/$f" "$src" || true
  done
}
keep_in_data

if [ "$(id -u)" != 0 ] || [ "${TTS_WEBUI_RUN_AS_ROOT:-}" = 1 ]; then
  exec "$@"
fi

uid=$(id -u "$APP_USER")
gid=$(id -g "$APP_USER")

as_app() { setpriv --reuid="$uid" --regid="$gid" --init-groups -- "$@"; }

# The last four are the optional volumes of docker-compose.yml: a new volume belongs to root.
for p in "$APP_ROOT/data" "$APP_ROOT/outputs" "$APP_ROOT/favorites" "$APP_ROOT/voices" "$APP_ROOT/collections" \
  "$APP_ROOT/.venvs" "$APP_ROOT/platforms" "/home/$APP_USER/.local" "/home/$APP_USER/.cache"; do
  if [ ! -d "$p" ] || [ -L "$p" ]; then
    continue
  fi
  if [ -n "$(find "$p" -xdev -user 0 -print -quit 2>/dev/null || true)" ]; then
    echo "tts-webui: handing the root-owned files in $p to $APP_USER (uid $uid); this happens once, after an update from an image that ran as root" >&2
    if ! find "$p" -xdev -user 0 -exec chown -h "$uid:$gid" {} + 2>/dev/null; then
      echo "tts-webui: warning: could not change the owner of everything in $p (a network or Windows-backed mount does not allow it)" >&2
    fi
  fi
  if ! as_app test -w "$p"; then
    echo "tts-webui: warning: $p is not writable by $APP_USER (uid $uid); make it writable for that uid, or set TTS_WEBUI_RUN_AS_ROOT=1 to run as root" >&2
  fi
done

export HOME="/home/$APP_USER" USER="$APP_USER" LOGNAME="$APP_USER"
exec setpriv --reuid="$uid" --regid="$gid" --init-groups --no-new-privs -- "$@"
