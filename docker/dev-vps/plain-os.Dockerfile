# The Plain OS bench of play-desktop-vps-bridge: an entry VPS as a hosting
# company hands it over — Ubuntu 24.04 with systemd, sshd, root with a password
# and nothing else. No Docker, no database, no PM2: the installer refuses a
# server with any of those, so this bench must start as clean as a real one.
# The installer installs its own Docker Engine in here (Docker in Docker), so
# the container runs privileged with /var/lib/docker on a volume.
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive container=docker
RUN apt-get update -qq \
 && apt-get install -y --no-install-recommends systemd systemd-sysv dbus openssh-server ca-certificates curl iproute2 python3 cron rsyslog \
 && rm -rf /var/lib/apt/lists/* \
 && rm -f /etc/systemd/system/*.wants/* /lib/systemd/system/multi-user.target.wants/getty* 2>/dev/null || true
# Root logs in with the password the person typed into the Play.
ARG ROOT_PASSWORD=typed-by-the-person
RUN echo "root:${ROOT_PASSWORD}" | chpasswd \
 && mkdir -p /etc/ssh/sshd_config.d \
 && printf 'PermitRootLogin yes\nPasswordAuthentication yes\nKbdInteractiveAuthentication no\n' > /etc/ssh/sshd_config.d/00-plain-os.conf \
 && systemctl enable ssh cron rsyslog \
 && systemctl mask systemd-firstboot.service systemd-udevd.service systemd-modules-load.service sys-kernel-config.mount 2>/dev/null || true
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
