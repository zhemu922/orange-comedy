#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/orange-comedy}"
REPO_URL="${REPO_URL:-https://github.com/zhemu922/orange-comedy.git}"
BRANCH="${BRANCH:-feat/business}"
ACCESS_PASSWORD="${ORANGECOMEDY_ACCESS_PASSWORD:-}"
SUPERADMIN_PASSWORD="${ORANGECOMEDY_SUPERADMIN_PASSWORD:-$ACCESS_PASSWORD}"
DEPLOY_USER="${SUDO_USER:-${USER:-ubuntu}}"
DEPLOY_HOME="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)"
DEPLOY_HOME="${DEPLOY_HOME:-/home/$DEPLOY_USER}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root: sudo ORANGECOMEDY_ACCESS_PASSWORD='...' bash deploy/bootstrap.sh"
  exit 1
fi

if [[ -z "$ACCESS_PASSWORD" || ${#ACCESS_PASSWORD} -lt 12 ]]; then
  echo "Set ORANGECOMEDY_ACCESS_PASSWORD to at least 12 characters before running."
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

if ! swapon --show | grep -q .; then
  if [[ ! -f /swapfile ]]; then
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile || true
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

apt-get update
apt-get install -y git nginx build-essential curl ca-certificates

if [[ ! -s "$DEPLOY_HOME/.nvm/nvm.sh" ]]; then
  sudo -u "$DEPLOY_USER" bash -lc 'curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash'
fi
sudo -u "$DEPLOY_USER" bash -lc 'source "$HOME/.nvm/nvm.sh" && nvm install 22 && nvm alias default 22'

mkdir -p "$APP_DIR"
chown "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR"
if [[ ! -d "$APP_DIR/.git" ]]; then
  sudo -u "$DEPLOY_USER" git clone -b "$BRANCH" "$REPO_URL" "$APP_DIR"
else
  sudo -u "$DEPLOY_USER" git -C "$APP_DIR" fetch origin "$BRANCH"
  sudo -u "$DEPLOY_USER" git -C "$APP_DIR" checkout "$BRANCH"
  sudo -u "$DEPLOY_USER" git -C "$APP_DIR" pull --ff-only origin "$BRANCH"
fi

cd "$APP_DIR"
if [[ -f package-lock.json ]]; then
  sudo -u "$DEPLOY_USER" bash -lc 'source "$HOME/.nvm/nvm.sh" && cd /opt/orange-comedy && npm ci'
else
  sudo -u "$DEPLOY_USER" bash -lc 'source "$HOME/.nvm/nvm.sh" && cd /opt/orange-comedy && npm install'
fi

cat > "$APP_DIR/.env.production" <<EOF
NODE_ENV=production
ORANGECOMEDY_ACCESS_PASSWORD=${ACCESS_PASSWORD}
ORANGECOMEDY_COOKIE_SECURE=false
ORANGECOMEDY_DATA_DIR=${APP_DIR}/data
ORANGECOMEDY_SUPERADMIN_USERNAME=owner
ORANGECOMEDY_SUPERADMIN_PASSWORD=${SUPERADMIN_PASSWORD}
ORANGECOMEDY_SMS_PROVIDER=mock
ORANGECOMEDY_MAIL_PROVIDER=mock
EOF
chown "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR/.env.production"
chmod 600 "$APP_DIR/.env.production"

sudo -u "$DEPLOY_USER" bash -lc 'source "$HOME/.nvm/nvm.sh" && set -a && source /opt/orange-comedy/.env.production && set +a && cd /opt/orange-comedy && npm run build'

sed \
  -e "s|User=ubuntu|User=${DEPLOY_USER}|" \
  -e "s|Group=ubuntu|Group=${DEPLOY_USER}|" \
  -e "s|Environment=HOME=/home/ubuntu|Environment=HOME=${DEPLOY_HOME}|" \
  -e "s|/home/ubuntu/.nvm/nvm.sh|${DEPLOY_HOME}/.nvm/nvm.sh|" \
  "$APP_DIR/deploy/orange-comedy.service" >/etc/systemd/system/orange-comedy.service
systemctl daemon-reload
systemctl enable orange-comedy
systemctl restart orange-comedy

# map must live in http context; include snippet then server site
install -m 644 /dev/null /etc/nginx/conf.d/orange-comedy-map.conf
awk '/^map /,/^}/' "$APP_DIR/deploy/nginx-orange-comedy.conf" >/etc/nginx/conf.d/orange-comedy-map.conf
awk '/^server /,/^}/' "$APP_DIR/deploy/nginx-orange-comedy.conf" >/etc/nginx/sites-available/orange-comedy
rm -f /etc/nginx/sites-enabled/default
ln -sfn /etc/nginx/sites-available/orange-comedy /etc/nginx/sites-enabled/orange-comedy
nginx -t
systemctl enable nginx
systemctl reload nginx

sleep 2
echo "Deploy complete. Health: $(curl -fsS http://127.0.0.1:3000/api/health || echo FAILED)"
echo "Open http://SERVER_PUBLIC_IP/ on your phone."
