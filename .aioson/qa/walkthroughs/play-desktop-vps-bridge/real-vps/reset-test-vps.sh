#!/bin/bash
# Returns the owner's test VPS (200.234.218.14, Locaweb) to the state of its
# pristine measurement (measurement-2026-11-29.txt) without reinstalling the
# system: removes everything install-docker-engine.sh put there. Test VPS only.
# Run as root: ssh root@<vps> 'bash -s' < reset-test-vps.sh
set -u
log() { printf '== %s\n' "$*"; }

log "stop the update unit and the platform"
systemctl disable --now aioson-play-online-update.path aioson-play-online-update.service >/dev/null 2>&1 || true
if command -v docker >/dev/null 2>&1; then
  docker ps -aq | xargs -r docker rm -f >/dev/null 2>&1 || true
  docker volume ls -q | xargs -r docker volume rm -f >/dev/null 2>&1 || true
  docker system prune -af --volumes >/dev/null 2>&1 || true
fi
systemctl stop docker.service docker.socket containerd.service fail2ban.service >/dev/null 2>&1 || true

log "purge the packages the installer added (it holds the Docker version)"
apt-mark unhold docker-ce docker-ce-cli containerd.io >/dev/null 2>&1 || true
DEBIAN_FRONTEND=noninteractive apt-get purge -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin fail2ban python3-pyasyncore >/dev/null 2>&1 || true
getent group docker >/dev/null && groupdel docker || true

log "remove the installer's files"
rm -rf /var/lib/docker /var/lib/containerd /opt/containerd /etc/docker \
       /opt/aioson /etc/aioson-play-online /var/lib/aioson-play-online /var/lib/aioson-play-install \
       /run/aioson /run/aioson-play-api /root/.aioson-play-install /etc/fail2ban \
       /var/log/aioson-play-install.log /var/log/aioson-play-update.log /usr/local/sbin/aioson-play-online
rm -f /etc/apt/sources.list.d/docker.list /etc/apt/keyrings/docker.asc \
      /etc/systemd/system/aioson-play-online-update.path /etc/systemd/system/aioson-play-online-update.service \
      /etc/systemd/journald.conf.d/aioson-play-online.conf
if grep -q '^/swapfile' /etc/fstab; then swapoff /swapfile 2>/dev/null || true; sed -i '\#^/swapfile#d' /etc/fstab; rm -f /swapfile; fi
systemctl daemon-reload
systemctl restart systemd-journald

log "firewall back to the image default (installed, inactive)"
ufw --force reset >/dev/null 2>&1 || true
ufw --force disable >/dev/null 2>&1 || true
rm -f /etc/ufw/*.rules.[0-9]* 2>/dev/null || true

log "the Play key leaves authorized_keys"
[ -f /root/.ssh/authorized_keys ] && sed -i '/aioson-play-desktop/d' /root/.ssh/authorized_keys

log "apt lists without the docker repository"
apt-get update -qq >/dev/null 2>&1 || true
log done
