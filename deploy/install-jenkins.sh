#!/usr/bin/env bash
# Install Jenkins on the same Baidu Cloud VPS as OrangeComedy (Ubuntu).
# Manual "Build Now" deploys feat/business via the repo Jenkinsfile.
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root: sudo bash deploy/install-jenkins.sh"
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
JENKINS_HOME="${JENKINS_HOME:-/var/lib/jenkins}"
JENKINS_PORT="${JENKINS_PORT:-8080}"
JENKINS_HEAP="${JENKINS_HEAP:-256m}"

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
apt-get install -y curl ca-certificates gnupg fontconfig git

if ! command -v java >/dev/null 2>&1 || ! java -version 2>&1 | grep -q 'version "17'; then
  mkdir -p /opt/java
  ARCH="$(uname -m)"
  case "$ARCH" in
    x86_64) JAVA_ARCH=x64 ;;
    aarch64) JAVA_ARCH=aarch64 ;;
    *) echo "Unsupported arch: $ARCH"; exit 1 ;;
  esac
  JAVA_TGZ="OpenJDK17U-jdk_${JAVA_ARCH}_linux_hotspot_17.0.13_11.tar.gz"
  curl -fsSL "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.13%2B11/${JAVA_TGZ}" \
    -o "/tmp/${JAVA_TGZ}"
  tar -xzf "/tmp/${JAVA_TGZ}" -C /opt/java
  JAVA_HOME="$(echo /opt/java/jdk-17.*)"
  ln -sfn "$JAVA_HOME" /opt/java/current
  update-alternatives --install /usr/bin/java java /opt/java/current/bin/java 1
  update-alternatives --set java /opt/java/current/bin/java
fi

install -d -m 755 /usr/share/keyrings
curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key \
  | gpg --dearmor -o /usr/share/keyrings/jenkins-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/jenkins-keyring.gpg] https://pkg.jenkins.io/debian-stable binary/" \
  >/etc/apt/sources.list.d/jenkins.list
apt-get update
apt-get install -y jenkins || {
  echo "apt jenkins failed (common on Ubuntu 18.04). Falling back to jenkins.war"
  mkdir -p /opt/jenkins "$JENKINS_HOME"
  useradd --system --home-dir "$JENKINS_HOME" --shell /bin/bash jenkins 2>/dev/null || true
  chown -R jenkins:jenkins "$JENKINS_HOME"
  curl -fsSL https://get.jenkins.io/war-stable/2.479.3/jenkins.war -o /opt/jenkins/jenkins.war
  cat >/etc/systemd/system/jenkins.service <<EOF
[Unit]
Description=Jenkins (war)
After=network.target

[Service]
Type=simple
User=jenkins
Environment=JENKINS_HOME=${JENKINS_HOME}
Environment=JAVA_HOME=/opt/java/current
ExecStart=/opt/java/current/bin/java -Xmx${JENKINS_HEAP} -jar /opt/jenkins/jenkins.war --httpPort=${JENKINS_PORT}
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now jenkins
}

# Prefer small heap on 2G VPS when package install succeeded
if [[ -f /etc/default/jenkins ]]; then
  if grep -q '^JAVA_OPTS=' /etc/default/jenkins; then
    sed -i "s|^JAVA_OPTS=.*|JAVA_OPTS=\"-Xmx${JENKINS_HEAP} -Djava.awt.headless=true\"|" /etc/default/jenkins
  else
    echo "JAVA_OPTS=\"-Xmx${JENKINS_HEAP} -Djava.awt.headless=true\"" >>/etc/default/jenkins
  fi
  systemctl restart jenkins
fi

# Personal single-VPS: Jenkins may sync/build as ubuntu and restart the unit.
# Tighten later if this host is shared.
cat >/etc/sudoers.d/jenkins-orange-comedy <<'EOF'
jenkins ALL=(root) NOPASSWD: /bin/systemctl restart orange-comedy, /bin/systemctl status orange-comedy, /bin/systemctl is-active orange-comedy
jenkins ALL=(ubuntu) NOPASSWD: ALL
EOF
chmod 440 /etc/sudoers.d/jenkins-orange-comedy


# Jenkins must read/write the app tree owned by ubuntu
usermod -aG ubuntu jenkins 2>/dev/null || true
chmod 755 /home/ubuntu
if [[ -d /opt/orange-comedy ]]; then
  chmod -R g+rwX /opt/orange-comedy
  chgrp -R ubuntu /opt/orange-comedy || true
fi

systemctl is-active --quiet jenkins || systemctl start jenkins
sleep 5

echo
echo "Jenkins install finished."
echo "1) Security group: allow TCP ${JENKINS_PORT} (and 80 for the app)."
echo "2) Open http://SERVER_PUBLIC_IP:${JENKINS_PORT}/"
if [[ -f ${JENKINS_HOME}/secrets/initialAdminPassword ]]; then
  echo "3) Initial admin password:"
  cat "${JENKINS_HOME}/secrets/initialAdminPassword"
else
  echo "3) initialAdminPassword not ready yet; run:"
  echo "   sudo cat ${JENKINS_HOME}/secrets/initialAdminPassword"
fi
echo "4) Create a Pipeline job -> Pipeline script from SCM -> this Git repo, branch feat/business, script path Jenkinsfile"
echo "5) Click Build Now to deploy."
