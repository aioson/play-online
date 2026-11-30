#!/usr/bin/env bash
# AIOSON Play Online — standalone installer.
#
# Target: a fresh Ubuntu 22.04 LTS VPS (or Debian 12 / Ubuntu 24.04). Other
# distros work if their package manager is apt-compatible.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/aioson/play-online/main/scripts/install.sh \
#     | sudo bash
#
#   # or, locally:
#   sudo bash scripts/install.sh --db mariadb --release main
#
# Flags:
#   --db <mariadb|postgres>      operational DB (default: mariadb)
#   --root <path>                runtime data root (default: /opt/aioson/play-online)
#   --src  <path>                source clone path (default: /opt/aioson/play-online-src)
#   --release <ref>              git ref to check out (branch / tag / sha; default: main)
#   --repo <url>                 git remote (default: https://github.com/aioson/play-online.git)
#   --user <name>                system user (default: aioson)
#   --port <n>                   internal API port (default: 5181)
#   --caddy-release <tag>        Caddy release to download (default: caddy-v2.7.6)
#   --caddy-binary <path>        skip download and copy a pre-built binary from here
#   --skip-caddy                 do not install Caddy (panel-only mode; Phase 2 features disabled)
#   --skip-deps                  skip apt installs (assume Node/pnpm/PM2/DB already present)
#   --repair-heartbeat           only (re)install the heartbeat timer and service, then exit.
#                                Pass the same --root/--src/--user as the original install.
#   --repair-db-helper           only (re)install the database servers helper, its
#                                sockets and units, then exit. Pass the same
#                                --db/--src/--user as the original install.
#   --provision-token <t>        claim this install for a customer with an aioson.com
#                                provisioning token — no browser first run. Single use.
#                                Also read from PLAY_PROVISION_TOKEN, which keeps the
#                                secret out of the process list. Never written to .env.
#   --channels <list>            active install channels: 'catalog,repository' (default)
#                                or 'catalog' alone. Writes PLAY_CHANNELS.
#   --edge-target <host>         managed edge hostname customers point a CNAME at.
#                                Writes PLAY_EDGE_TARGET; absent = public IP as today.
#   --probe-token <t>            bearer for the authenticated health probe on
#                                /api/health (>= 32 chars). Writes PLAY_PROBE_TOKEN;
#                                absent = the probe stays off and answers 401.
#   --ai-gateway-url <url>       the AI gateway of the operator that serves platform
#                                AI to installed apps, e.g. https://ia.aioson.com.
#                                https:// only. Writes PLAY_AI_GATEWAY_URL; absent =
#                                DEFAULT_AI_GATEWAY_URL when set, else no platform AI.
#   --help
#
# Idempotency: every step is safe to re-run. The script detects an existing
# install and updates it in place when the same root is reused.

set -euo pipefail

# play-desktop-vps-bridge (CAP-pdvb-driven-install) — `--driven-by-play` runs
# the Docker engine install the Play desktop drives, and nothing below this
# block. From the tree the block is read from `scripts/vps/`; the installer a
# release publishes carries it inline, with the image digests and the measured
# lists pinned (`scripts/release/build-release.mjs`). The PM2 installer below
# stays the manual path until the manual install moves to the Docker engine.
# @@docker-engine:begin
# shellcheck shell=bash
# ===========================================================================
# Docker engine — the install the Play desktop drives (play-desktop-vps-bridge)
# ===========================================================================
#
# Contract: researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md
# (§1 manifest, §2 mark, §3 secrets/launch/status, §6 codes, §7 never logged).
#
# The Play launches this file detached from its SSH session:
#
#   systemd-run --unit=aioson-play-install --collect --property=Type=exec \
#     /bin/bash /root/.aioson-play-install/install.sh --driven-by-play \
#     --secrets-file /root/.aioson-play-install/secrets.env \
#     --status-file /var/lib/aioson-play-install/status.json \
#     --log-file /var/log/aioson-play-install.log [--resume-from <step>]
#
# Six named steps, rewritten whole into the status file at every change. The
# installer's own progress and the incomplete-install mark live outside it,
# because the Play deletes the status file before every launch (F14). Every
# step can run again without undoing what it did.
#
# This block is spliced into `scripts/install.sh` ahead of the PM2 installer
# by `scripts/release/build-release.mjs`, which also replaces the pins between
# the two `@@release-pins` markers with the digests and lists of the release.

# @@release-pins:begin
DK_PLAY_VERSION='0.1.0-rc.2'
DK_IMAGE_CORE='ghcr.io/aioson/play-online-core@sha256:69b8169d53d6254e98a269b72ae2826b94da4a1e04a157e02793c60d80af9f21'
DK_IMAGE_PANEL='ghcr.io/aioson/play-online-panel@sha256:a2435c40d2801b36cebc204e2be765a1a6737b79dd030cf477e33679fb6001b1'
DK_IMAGE_PROXY='ghcr.io/aioson/play-online-proxy@sha256:ba7defab41f9bd6310999b20e211182d84ac5f2dc32def791df7c84aacae5e6f'
DK_IMAGE_MARIADB='ghcr.io/aioson/mariadb@sha256:6ca0502bb1197446ec14046103e6db765868450ef3dbc4fccf6cde42940c87b7'
DK_IMAGE_AUTH='ghcr.io/aioson/play-online-auth@sha256:38f42e8341c53246989bcac58b0dfe40bd7b1da0e1fed8ccb4675eec9b7301bb'
DK_IMAGE_PORTAL='ghcr.io/aioson/play-online-portal@sha256:1cd8f102952053165739efdfcefa04b7959581667997aa7a9effb893c96c271a'
DK_AIOSON_COM_URL='https://aioson.com'
DK_RELEASE_MANIFEST_URL='https://github.com/aioson/play-online-releases/releases/latest/download/play-online-manifest.json'
DK_SYSTEMS='ubuntu:24.04 ubuntu:26.04 ubuntu:22.04 debian:12'
DK_ARCHITECTURES='x86_64'
DK_MIN_MEMORY_MB=900
DK_MIN_DISK_FREE_MB=15000
DK_SWAP_BELOW_MB=2048
DK_DOCKER_MAJOR=28
DK_APT_LOCK_TIMEOUT=300
DK_HOSTING_AGENTS='qemu-guest-agent cloud-init cloud-guest-utils cloud-initramfs-growroot open-vm-tools hyperv-daemons xe-guest-utilities'
DK_ALLOWED_SERVICES='ssh sshd cron rsyslog dbus polkit systemd-* user@* user-runtime-dir@* getty@* serial-getty@* console-getty qemu-guest-agent cloud-* networkd-dispatcher unattended-upgrades multipathd chrony irqbalance snapd packagekit udisks2 ModemManager xe-linux-distribution'
DK_ALLOWED_LISTEN_PORTS='22'
DK_ALLOWED_USERS='ubuntu debian'
DK_ALLOWED_CRON_FILES='.placeholder e2scrub_all popularity-contest sysstat'
dk_base_packages() {
  case "$1" in
    ubuntu-24.04) printf '%s\n' 'adduser' 'amd64-microcode' 'apparmor' 'apport' 'apport-core-dump-handler' 'apport-symptoms' 'appstream' 'apt' 'apt-utils' 'base-files' 'base-passwd' 'bash' 'bash-completion' 'bc' 'bcache-tools' 'bind9-dnsutils' 'bind9-host' 'bind9-libs' 'bolt' 'bpfcc-tools' 'bpftrace' 'bsdextrautils' 'bsdutils' 'btrfs-progs' 'busybox-initramfs' 'busybox-static' 'byobu' 'ca-certificates' 'cloud-guest-utils' 'cloud-init' 'cloud-initramfs-copymods' 'cloud-initramfs-dyn-netconf' 'command-not-found' 'console-setup' 'console-setup-linux' 'coreutils' 'cpio' 'cron' 'cron-daemon-common' 'cryptsetup' 'cryptsetup-bin' 'cryptsetup-initramfs' 'curl' 'dash' 'dbus' 'dbus-bin' 'dbus-daemon' 'dbus-session-bus-common' 'dbus-system-bus-common' 'dbus-user-session' 'debconf' 'debconf-i18n' 'debianutils' 'dhcpcd-base' 'diffutils' 'dirmngr' 'distro-info' 'distro-info-data' 'dmeventd' 'dmidecode' 'dmsetup' 'dosfstools' 'dpkg' 'dracut-install' 'e2fsprogs' 'e2fsprogs-l10n' 'eatmydata' 'ed' 'eject' 'ethtool' 'fdisk' 'file' 'finalrd' 'findutils' 'firmware-sof-signed' 'fontconfig-config' 'fonts-dejavu-core' 'fonts-dejavu-mono' 'fonts-ubuntu-console' 'friendly-recovery' 'ftp' 'fuse3' 'fwupd' 'fwupd-signed' 'gawk' 'gcc-14-base' 'gdisk' 'gettext-base' 'gir1.2-girepository-2.0' 'gir1.2-glib-2.0' 'gir1.2-packagekitglib-1.0' 'git' 'git-man' 'gnupg' 'gnupg-l10n' 'gnupg-utils' 'gpg' 'gpg-agent' 'gpg-wks-client' 'gpgconf' 'gpgsm' 'gpgv' 'grep' 'groff-base' 'grub-common' 'grub-gfxpayload-lists' 'grub-pc' 'grub-pc-bin' 'grub2-common' 'gzip' 'hdparm' 'hostname' 'htop' 'hwdata' 'ibverbs-providers' 'ieee-data' 'inetutils-telnet' 'info' 'init' 'init-system-helpers' 'initramfs-tools' 'initramfs-tools-bin' 'initramfs-tools-core' 'install-info' 'intel-microcode' 'iproute2' 'iptables' 'iputils-ping' 'iputils-tracepath' 'iso-codes' 'iucode-tool' 'jq' 'kbd' 'keyboard-configuration' 'keyboxd' 'klibc-utils' 'kmod' 'kpartx' 'krb5-locales' 'landscape-common' 'less' 'libacl1' 'libaio1t64' 'libaom3' 'libapparmor1' 'libappstream5' 'libapt-pkg6.0t64' 'libarchive13t64' 'libargon2-1' 'libassuan0' 'libatasmart4' 'libatm1t64' 'libattr1' 'libaudit-common' 'libaudit1' 'libblkid1' 'libblockdev-crypto3' 'libblockdev-fs3' 'libblockdev-loop3' 'libblockdev-mdraid3' 'libblockdev-nvme3' 'libblockdev-part3' 'libblockdev-swap3' 'libblockdev-utils3' 'libblockdev3' 'libbpf1' 'libbpfcc' 'libbrotli1' 'libbsd0' 'libbytesize-common' 'libbytesize1' 'libbz2-1.0' 'libc-bin' 'libc-dev-bin' 'libc-devtools' 'libc6' 'libc6-dev' 'libcap-ng0' 'libcap2' 'libcap2-bin' 'libcbor0.10' 'libclang-cpp18' 'libclang1-18' 'libcom-err2' 'libcrypt-dev' 'libcrypt1' 'libcryptsetup12' 'libcurl3t64-gnutls' 'libcurl4t64' 'libdb5.3t64' 'libdbus-1-3' 'libdbus-glib-1-2' 'libde265-0' 'libdebconfclient0' 'libdeflate0' 'libdevmapper-event1.02.1' 'libdevmapper1.02.1' 'libdrm-common' 'libdrm2' 'libduktape207' 'libdw1t64' 'libeatmydata1' 'libedit2' 'libefiboot1t64' 'libefivar1t64' 'libelf1t64' 'liberror-perl' 'libestr0' 'libevdev2' 'libevent-core-2.1-7t64' 'libexpat1' 'libext2fs2t64' 'libfastjson4' 'libfdisk1' 'libffi8' 'libfido2-1' 'libflashrom1' 'libfontconfig1' 'libfreetype6' 'libfribidi0' 'libftdi1-2' 'libfuse3-3' 'libfwupd2' 'libgcc-s1' 'libgcrypt20' 'libgd3' 'libgdbm-compat4t64' 'libgdbm6t64' 'libgirepository-1.0-1' 'libglib2.0-0t64' 'libglib2.0-bin' 'libglib2.0-data' 'libgmp10' 'libgnutls30t64' 'libgpg-error-l10n' 'libgpg-error0' 'libgpgme11t64' 'libgpm2' 'libgssapi-krb5-2' 'libgstreamer1.0-0' 'libgudev-1.0-0' 'libgusb2' 'libheif-plugin-aomdec' 'libheif-plugin-aomenc' 'libheif-plugin-libde265' 'libheif1' 'libhogweed6t64' 'libibverbs1' 'libicu74' 'libidn2-0' 'libimobiledevice6' 'libinih1' 'libintl-perl' 'libintl-xs-perl' 'libip4tc2' 'libip6tc2' 'libisns0t64' 'libjansson4' 'libjbig0' 'libjcat1' 'libjpeg-turbo8' 'libjpeg8' 'libjq1' 'libjson-c5' 'libjson-glib-1.0-0' 'libjson-glib-1.0-common' 'libk5crypto3' 'libkeyutils1' 'libklibc' 'libkmod2' 'libkrb5-3' 'libkrb5support0' 'libksba8' 'libldap-common' 'libldap2' 'liblerc4' 'libllvm18' 'liblmdb0' 'liblocale-gettext-perl' 'liblvm2cmd2.03' 'liblz4-1' 'liblzma5' 'liblzo2-2' 'libmagic-mgc' 'libmagic1t64' 'libmaxminddb0' 'libmbim-glib4' 'libmbim-proxy' 'libmbim-utils' 'libmd0' 'libmm-glib0' 'libmnl0' 'libmodule-find-perl' 'libmodule-scandeps-perl' 'libmount1' 'libmpfr6' 'libmspack0t64' 'libncurses6' 'libncursesw6' 'libnetfilter-conntrack3' 'libnetplan1' 'libnettle8t64' 'libnewt0.52' 'libnfnetlink0' 'libnftables1' 'libnftnl11' 'libnghttp2-14' 'libnl-3-200' 'libnl-genl-3-200' 'libnl-route-3-200' 'libnpth0t64' 'libnspr4' 'libnss-systemd' 'libnss3' 'libntfs-3g89t64' 'libnuma1' 'libnvme1t64' 'libonig5' 'libopeniscsiusr' 'libp11-kit0' 'libpackagekit-glib2-18' 'libpam-cap' 'libpam-modules' 'libpam-modules-bin' 'libpam-runtime' 'libpam-systemd' 'libpam0g' 'libparted2t64' 'libpcap0.8t64' 'libpci3' 'libpcre2-8-0' 'libperl5.38t64' 'libpipeline1' 'libplist-2.0-4' 'libplymouth5' 'libpng16-16t64' 'libpolkit-agent-1-0' 'libpolkit-gobject-1-0' 'libpopt0' 'libproc-processtable-perl' 'libproc2-0' 'libprotobuf-c1' 'libpsl5t64' 'libpython3-stdlib' 'libpython3.12-minimal' 'libpython3.12-stdlib' 'libpython3.12t64' 'libqmi-glib5' 'libqmi-proxy' 'libqmi-utils' 'libqrtr-glib0' 'libreadline8t64' 'libreiserfscore0t64' 'librtmp1' 'libsasl2-2' 'libsasl2-modules' 'libsasl2-modules-db' 'libseccomp2' 'libselinux1' 'libsemanage-common' 'libsemanage2' 'libsensors-config' 'libsensors5' 'libsepol2' 'libsgutils2-1.46-2' 'libsharpyuv0' 'libsigsegv2' 'libslang2' 'libsmartcols1' 'libsodium23' 'libsort-naturally-perl' 'libsqlite3-0' 'libss2' 'libssh-4' 'libssl3t64' 'libstdc++6' 'libstemmer0d' 'libsystemd-shared' 'libsystemd0' 'libtasn1-6' 'libtcl8.6' 'libterm-readkey-perl' 'libtext-charwidth-perl' 'libtext-iconv-perl' 'libtext-wrapi18n-perl' 'libtiff6' 'libtinfo6' 'libtirpc-common' 'libtirpc3t64' 'libtraceevent1' 'libtraceevent1-plugin' 'libtracefs1' 'libtss2-esys-3.0.2-0t64' 'libtss2-mu-4.0.1-0t64' 'libtss2-sys1t64' 'libtss2-tcti-cmd0t64' 'libtss2-tcti-device0t64' 'libtss2-tcti-mssim0t64' 'libtss2-tcti-swtpm0t64' 'libuchardet0' 'libudev1' 'libudisks2-0' 'libunistring5' 'libunwind8' 'libupower-glib3' 'liburcu8t64' 'libusb-1.0-0' 'libusbmuxd6' 'libutempter0' 'libuuid1' 'libuv1t64' 'libvolume-key1' 'libwebp7' 'libwrap0' 'libx11-6' 'libx11-data' 'libxau6' 'libxcb1' 'libxdmcp6' 'libxext6' 'libxkbcommon0' 'libxml2' 'libxmlb2' 'libxmlsec1t64' 'libxmlsec1t64-openssl' 'libxmuu1' 'libxpm4' 'libxslt1.1' 'libxtables12' 'libxxhash0' 'libyaml-0-2' 'libzstd1' 'linux-base' 'linux-firmware' 'linux-generic' 'linux-headers-6.8.0-134' 'linux-headers-6.8.0-134-generic' 'linux-headers-6.8.0-94' 'linux-headers-6.8.0-94-generic' 'linux-headers-generic' 'linux-image-6.8.0-134-generic' 'linux-image-6.8.0-94-generic' 'linux-image-generic' 'linux-libc-dev' 'linux-modules-6.8.0-134-generic' 'linux-modules-6.8.0-94-generic' 'linux-modules-extra-6.8.0-134-generic' 'linux-modules-extra-6.8.0-94-generic' 'linux-tools-6.8.0-134' 'linux-tools-6.8.0-134-generic' 'linux-tools-6.8.0-94' 'linux-tools-6.8.0-94-generic' 'linux-tools-common' 'locales' 'login' 'logrotate' 'logsave' 'lsb-base' 'lsb-release' 'lshw' 'lsof' 'lvm2' 'lxd-agent-loader' 'lxd-installer' 'man-db' 'manpages' 'manpages-dev' 'mawk' 'mdadm' 'media-types' 'modemmanager' 'motd-news-config' 'mount' 'mtr-tiny' 'multipath-tools' 'nano' 'ncurses-base' 'ncurses-bin' 'ncurses-term' 'needrestart' 'netbase' 'netcat-openbsd' 'netplan-generator' 'netplan.io' 'networkd-dispatcher' 'nftables' 'ntfs-3g' 'numactl' 'open-iscsi' 'open-vm-tools' 'openssh-client' 'openssh-server' 'openssh-sftp-server' 'openssl' 'os-prober' 'overlayroot' 'packagekit' 'packagekit-tools' 'parted' 'passwd' 'pastebinit' 'patch' 'pci.ids' 'pciutils' 'perl' 'perl-base' 'perl-modules-5.38' 'pinentry-curses' 'plymouth' 'plymouth-theme-ubuntu-text' 'polkitd' 'pollinate' 'powermgmt-base' 'procps' 'psmisc' 'publicsuffix' 'python-apt-common' 'python-babel-localedata' 'python3' 'python3-apport' 'python3-apt' 'python3-attr' 'python3-automat' 'python3-babel' 'python3-bcrypt' 'python3-blinker' 'python3-boto3' 'python3-botocore' 'python3-bpfcc' 'python3-certifi' 'python3-cffi-backend' 'python3-chardet' 'python3-click' 'python3-colorama' 'python3-commandnotfound' 'python3-configobj' 'python3-constantly' 'python3-cryptography' 'python3-dateutil' 'python3-dbus' 'python3-debconf' 'python3-debian' 'python3-distro' 'python3-distro-info' 'python3-distupgrade' 'python3-gdbm' 'python3-gi' 'python3-hamcrest' 'python3-httplib2' 'python3-hyperlink' 'python3-idna' 'python3-incremental' 'python3-jinja2' 'python3-jmespath' 'python3-json-pointer' 'python3-jsonpatch' 'python3-jsonschema' 'python3-jwt' 'python3-launchpadlib' 'python3-lazr.restfulclient' 'python3-lazr.uri' 'python3-magic' 'python3-markdown-it' 'python3-markupsafe' 'python3-mdurl' 'python3-minimal' 'python3-netaddr' 'python3-netifaces' 'python3-netplan' 'python3-newt' 'python3-oauthlib' 'python3-openssl' 'python3-packaging' 'python3-pexpect' 'python3-pkg-resources' 'python3-problem-report' 'python3-ptyprocess' 'python3-pyasn1' 'python3-pyasn1-modules' 'python3-pygments' 'python3-pyparsing' 'python3-pyrsistent' 'python3-requests' 'python3-rich' 'python3-s3transfer' 'python3-serial' 'python3-service-identity' 'python3-setuptools' 'python3-six' 'python3-software-properties' 'python3-systemd' 'python3-twisted' 'python3-tz' 'python3-update-manager' 'python3-urllib3' 'python3-wadllib' 'python3-xkit' 'python3-yaml' 'python3-zope.interface' 'python3.12' 'python3.12-minimal' 'readline-common' 'rpcsvc-proto' 'rsync' 'rsyslog' 'run-one' 'sbsigntool' 'screen' 'secureboot-db' 'sed' 'sensible-utils' 'sg3-utils' 'sg3-utils-udev' 'sgml-base' 'shared-mime-info' 'snapd' 'software-properties-common' 'sosreport' 'squashfs-tools' 'ssh-import-id' 'strace' 'sudo' 'sysstat' 'systemd' 'systemd-dev' 'systemd-hwe-hwdb' 'systemd-resolved' 'systemd-sysv' 'systemd-timesyncd' 'sysvinit-utils' 'tar' 'tcl' 'tcl8.6' 'tcpdump' 'telnet' 'thermald' 'thin-provisioning-tools' 'time' 'tmux' 'tnftp' 'tpm-udev' 'trace-cmd' 'tzdata' 'ubuntu-drivers-common' 'ubuntu-kernel-accessories' 'ubuntu-keyring' 'ubuntu-minimal' 'ubuntu-pro-client' 'ubuntu-pro-client-l10n' 'ubuntu-release-upgrader-core' 'ubuntu-server' 'ubuntu-server-minimal' 'ubuntu-standard' 'ucf' 'udev' 'udisks2' 'ufw' 'unattended-upgrades' 'unminimize' 'update-manager-core' 'update-notifier-common' 'upower' 'usb-modeswitch' 'usb-modeswitch-data' 'usb.ids' 'usbmuxd' 'usbutils' 'util-linux' 'uuid-runtime' 'vim' 'vim-common' 'vim-runtime' 'vim-tiny' 'wget' 'whiptail' 'wireless-regdb' 'xauth' 'xdg-user-dirs' 'xe-guest-utilities' 'xfsprogs' 'xkb-data' 'xml-core' 'xxd' 'xz-utils' 'zerofree' 'zlib1g' 'zstd' ;;
    *) return 1 ;;
  esac
}
dk_write_host_cli() {
  cat > "$1" <<'AIOSON_HOST_CLI_EOF'
#!/usr/bin/env bash
# aioson-play-online — the host CLI of a Play Online VPS (play-desktop-vps-bridge).
#
#   aioson-play-online apply-secrets --secrets-file <path>
#       Applies what the Play desktop wrote for this VPS (contract §3 item 4):
#       the reserve password becomes root's, the Play's public key goes into
#       /root/.ssh/authorized_keys marked `aioson-play-desktop:<vps id>` (the
#       previous marked line goes away), and the API credential is kept only as
#       its sha256 where the Play API checks it. Then the file is deleted.
#
#   aioson-play-online reconnect --secrets-file <path>
#       "Reconectar" (contract §5): on a VPS with the mark, swaps the marked
#       key line (the previous computer stops getting in), the API credential
#       and the reserve password, deletes the file and prints one line
#       {"ok":true,"owner_user_id":"..."}. Nothing is reinstalled, no app stops.
#
#   aioson-play-online self-update --request <path>
#       Runs the update the Play asked through the Play API (POST /update): the
#       manifest again, the installer of that version checked by its sha256,
#       then that installer in update mode. The aioson-play-online-update.path
#       unit calls it when the request appears.
#
# Nothing here prints a secret (§7): the values go to chpasswd through stdin
# and to files, never to an argument or to the output.
#
# The installer writes this file to /usr/local/sbin/aioson-play-online.

set -euo pipefail
umask 077

: "${AIOSON_SSH_DIR:=/root/.ssh}"
: "${AIOSON_ETC_DIR:=/etc/aioson-play-online}"

die() {
  printf 'aioson-play-online: %s\n' "$1" >&2
  exit "${2:-1}"
}

usage() {
  sed -n 's/^# \{0,1\}//p' "$0" | sed -n '/^aioson-play-online —/,/^Nothing here/p' | sed '$d'
}

# Reads KEY=value lines into the variables below; any other key is refused.
read_secrets_file() {
  local file="$1" mode line key value
  [[ -f "$file" ]] || die "secrets file $file is missing"
  mode="$(stat -c '%a' "$file")"
  [[ "$mode" == "600" ]] || die "secrets file must have mode 600 (has $mode)"
  SECRET_PASSWORD=""
  SECRET_KEY=""
  SECRET_CREDENTIAL=""
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    key="${line%%=*}"
    value="${line#*=}"
    case "$key" in
      PLAY_RESERVE_PASSWORD) SECRET_PASSWORD="$value" ;;
      PLAY_PUBLIC_KEY) SECRET_KEY="$value" ;;
      PLAY_API_CREDENTIAL) SECRET_CREDENTIAL="$value" ;;
      PROVISION_TOKEN) ;;
      *) die "unexpected line in the secrets file ($key)" ;;
    esac
  done < "$file"
  # 24 characters in groups of 4 by the Play; anything printable without
  # spaces is accepted, so a hyphenated or plain form both work.
  [[ "$SECRET_PASSWORD" =~ ^[[:graph:]]{16,128}$ ]] || die "PLAY_RESERVE_PASSWORD is missing or malformed"
  [[ "$SECRET_KEY" =~ ^ssh-ed25519\ [A-Za-z0-9+/]+={0,2}\ aioson-play-desktop:[A-Za-z0-9._-]+$ ]] \
    || die "PLAY_PUBLIC_KEY must be 'ssh-ed25519 <key> aioson-play-desktop:<vps id>'"
  [[ "$SECRET_CREDENTIAL" =~ ^[0-9a-f]{64}$ ]] || die "PLAY_API_CREDENTIAL must be 64 lowercase hex characters"
}

apply_password() {
  printf 'root:%s\n' "$SECRET_PASSWORD" | chpasswd || die "chpasswd refused the reserve password"
}

# The marked line is replaced, so the key of a previous computer stops working.
apply_key() {
  local keys="$AIOSON_SSH_DIR/authorized_keys" tmp
  install -d -m 0700 "$AIOSON_SSH_DIR"
  [[ -f "$keys" ]] || install -m 0600 /dev/null "$keys"
  tmp="$(mktemp "$keys.XXXXXX")"
  grep -v ' aioson-play-desktop:' "$keys" > "$tmp" || true
  printf '%s\n' "$SECRET_KEY" >> "$tmp"
  chmod 0600 "$tmp"
  mv -f "$tmp" "$keys"
}

apply_credential() {
  local dir="$AIOSON_ETC_DIR/play-api" tmp
  install -d -m 0755 "$AIOSON_ETC_DIR"
  install -d -m 0700 "$dir"
  tmp="$(mktemp "$dir/credential.sha256.XXXXXX")"
  printf '%s' "$SECRET_CREDENTIAL" | sha256sum | awk '{print $1}' > "$tmp"
  chmod 0600 "$tmp"
  mv -f "$tmp" "$dir/credential.sha256"
}

cmd_apply_secrets() {
  local file=""
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --secrets-file) file="${2:-}"; shift 2 ;;
      *) die "unknown argument: $1" 2 ;;
    esac
  done
  [[ -n "$file" ]] || die "apply-secrets needs --secrets-file" 2
  read_secrets_file "$file"
  apply_password
  apply_key
  apply_credential
  rm -f -- "$file"
  printf 'secrets applied\n'
}

# The owner the mark names, or nothing.
mark_owner() {
  local mark="$AIOSON_ETC_DIR/install.json"
  [[ -f "$mark" ]] || return 1
  sed -n 's/.*"owner_user_id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$mark" | head -n 1
}

cmd_reconnect() {
  local file="" owner
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --secrets-file) file="${2:-}"; shift 2 ;;
      *) die "unknown argument: $1" 2 ;;
    esac
  done
  [[ -n "$file" ]] || die "reconnect needs --secrets-file" 2
  owner="$(mark_owner)" || true
  if [[ -z "$owner" ]]; then
    rm -f -- "$file"
    printf '{"ok":false,"code":"unknown","detail":"this VPS has no Play Online mark"}\n'
    exit 1
  fi
  # The key and the credential first: once they are swapped, the previous
  # computer is out even if the password step fails.
  read_secrets_file "$file"
  apply_key
  apply_credential
  apply_password
  rm -f -- "$file"
  printf '{"ok":true,"owner_user_id":"%s"}\n' "$owner"
}

# --- self-update (Phase 6, CAP-pdvb-self-update) ---------------------------

: "${AIOSON_ROOT:=/opt/aioson/play-online}"
: "${AIOSON_STATE_DIR:=/var/lib/aioson-play-online}"

# Closes the operation failed before the installer ran: nothing changed, so it
# is rolled back by definition. The format is the core's OperationStore.
op_fail_before_install() {
  local op="$1" code="$2" from="$3"
  python3 - "$AIOSON_STATE_DIR/operations" "$op" "$code" "$from" <<'PY'
import json, os, sys, tempfile, datetime
folder, op_id, code, version = sys.argv[1:5]
path = os.path.join(folder, op_id + ".json")
try:
    with open(path) as handle:
        record = json.load(handle)
except OSError:
    sys.exit(0)
record["state"] = "failed"
record["result"] = {"rolled_back": True, "version": version, "code": code}
first = True
for step in record["steps"]:
    if step["state"] in ("pending", "running"):
        step["state"] = "failed" if first else "skipped"
        step["reason_code"] = code if first else None
        first = False
record["updated_at"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
fd, temp = tempfile.mkstemp(dir=folder, prefix="." + op_id + ".", suffix=".tmp")
with os.fdopen(fd, "w") as handle:
    json.dump(record, handle, indent=2)
os.chmod(temp, 0o640)
os.replace(temp, path)
lock = os.path.join(folder, "lock.json")
try:
    with open(lock) as handle:
        holder = json.load(handle).get("operation_id")
    if holder == op_id:
        os.remove(lock)
except (OSError, ValueError):
    pass
PY
}

# Reads one field of a JSON file (a request, a manifest) with python3.
json_field() {
  python3 - "$1" "$2" <<'PY'
import json, sys
value = json.load(open(sys.argv[1]))
for key in sys.argv[2].split("."):
    value = value.get(key) if isinstance(value, dict) else None
print("" if value is None else value)
PY
}

cmd_self_update() {
  local request=""
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --request) request="${2:-}"; shift 2 ;;
      *) die "unknown argument: $1" 2 ;;
    esac
  done
  [[ -n "$request" ]] || die "self-update needs --request" 2
  [[ -f "$request" ]] || { printf 'no update asked\n'; return 0; }
  local op version from url dir manifest installer_url expected installer got
  op="$(json_field "$request" operation_id)"
  version="$(json_field "$request" version)"
  from="$(json_field "$request" from_version)"
  url="$(json_field "$request" manifest_url)"
  [[ -n "$url" ]] || url="$(sed -n 's/^PLAY_RELEASE_MANIFEST_URL=//p' "$AIOSON_ROOT/.env" | head -n 1)"
  rm -f -- "$request"
  [[ "$op" =~ ^[a-z0-9-]{8,64}$ && -n "$version" && -n "$url" ]] || die "the update request is incomplete"
  dir="$AIOSON_STATE_DIR/update"
  install -d -m 0750 "$dir"
  manifest="$dir/manifest-$op.json"
  if ! curl -fsSL --max-time 60 -o "$manifest" "$url"; then
    op_fail_before_install "$op" network_unreachable "$from"; die "the release manifest did not download"
  fi
  if [[ "$(json_field "$manifest" version)" != "$version" ]]; then
    op_fail_before_install "$op" update_failed_rolled_back "$from"; die "the manifest no longer offers $version"
  fi
  installer_url="$(json_field "$manifest" installer.url)"
  expected="$(json_field "$manifest" installer.sha256)"
  installer="$dir/install-$version.sh"
  if ! curl -fsSL --max-time 300 -o "$installer" "$installer_url"; then
    op_fail_before_install "$op" network_unreachable "$from"; die "the installer of $version did not download"
  fi
  got="$(sha256sum "$installer" | awk '{print $1}')"
  if [[ "$got" != "$expected" ]]; then
    rm -f -- "$installer"
    op_fail_before_install "$op" installer_checksum_mismatch "$from"; die "the installer of $version is not the one the manifest names"
  fi
  bash "$installer" --update --operation "$op"
}

main() {
  local command="${1:-}"
  [[ $# -gt 0 ]] && shift
  case "$command" in
    apply-secrets) cmd_apply_secrets "$@" ;;
    reconnect) cmd_reconnect "$@" ;;
    self-update) cmd_self_update "$@" ;;
    -h|--help|help|'') usage ;;
    *) die "unknown command: $command" 2 ;;
  esac
}

main "$@"
AIOSON_HOST_CLI_EOF
  chmod 0755 "$1"
}
dk_write_update_units() {
  cat > "$1/aioson-play-online-update.path" <<'AIOSON_UNIT_EOF'
# play-desktop-vps-bridge (CAP-pdvb-self-update) — the core cannot swap itself:
# POST /update writes this request and the host runs the update.
[Unit]
Description=AIOSON Play Online - update asked through the Play API

[Path]
PathChanged=/var/lib/aioson-play-online/update/request.json
Unit=aioson-play-online-update.service

[Install]
WantedBy=multi-user.target
AIOSON_UNIT_EOF
  cat > "$1/aioson-play-online-update.service" <<'AIOSON_UNIT_EOF'
# play-desktop-vps-bridge (CAP-pdvb-self-update) — runs on the host, outside
# every container, so the core and the Play API can be swapped.
[Unit]
Description=AIOSON Play Online - run the asked update
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/aioson-play-online self-update --request /var/lib/aioson-play-online/update/request.json
TimeoutStartSec=45min
AIOSON_UNIT_EOF
}
# @@release-pins:end

# Paths. Overridable only so the unit tests can point them at a scratch tree;
# `systemd-run` starts this with a clean environment, so on a VPS they are the
# defaults below.
: "${DK_ETC_DIR:=/etc/aioson-play-online}"
: "${DK_ROOT:=/opt/aioson/play-online}"
: "${DK_STATE_DIR:=/var/lib/aioson-play-online}"
: "${DK_SYSTEMD_DIR:=/etc/systemd/system}"
: "${DK_PROGRESS_DIR:=/var/lib/aioson-play-install/progress}"
: "${DK_OS_RELEASE:=/etc/os-release}"
: "${DK_MEMINFO:=/proc/meminfo}"
: "${DK_CRON_DIR:=/etc/cron.d}"
: "${DK_PASSWD_FILE:=/etc/passwd}"
: "${DK_HOST_CLI:=/usr/local/sbin/aioson-play-online}"
: "${DK_CADDY_RUN_DIR:=/run/aioson/caddy}"
: "${DK_HEALTH_TIMEOUT:=180}"
: "${DK_SYSROOT:=}"
: "${DK_SWAPFILE:=${DK_SYSROOT}/swapfile}"

DK_STEP_IDS=(prepare docker download protect account verify)
DK_STEP_NAMES=("Preparando o sistema" "Instalando o Docker" "Baixando o Play Online" "Protegendo o servidor" "Ligando à sua conta" "Conferindo")
DK_STEP_STATES=(pending pending pending pending pending pending)
DK_STEP_REASONS=("" "" "" "" "" "")
DK_CURRENT=-1
DK_RUN_ID=""
DK_STARTED_AT=""
DK_STATUS_FILE=""
DK_LOG_FILE=""
DK_SECRETS_FILE=""
DK_RESUME_FROM=""

# Held in memory only (§7): never echoed, never an argument of another process.
DK_PROVISION_TOKEN=""
DK_API_CREDENTIAL=""

DK_OS_ID=""
DK_OS_VERSION_ID=""
DK_OS_CODENAME=""

dk_now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
dk_log() { printf '[install] %s %s\n' "$(dk_now)" "$*"; }

dk_uuid() {
  if [[ -r /proc/sys/kernel/random/uuid ]]; then cat /proc/sys/kernel/random/uuid; return; fi
  od -An -N16 -tx1 /dev/urandom | tr -d ' \n' \
    | sed -E 's/^(.{8})(.{4}).(.{3})(.{4})(.{12})$/\1-\2-4\3-\4-\5/'
}

dk_random_hex() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }

# ---------------------------------------------------------------------------
# Status file (§3 item 5) and the installer's own progress
# ---------------------------------------------------------------------------

dk_status_write() {
  local state="$1" i reason json tmp
  json="{\"schema\":1,\"run_id\":\"${DK_RUN_ID}\",\"state\":\"${state}\",\"version\":\"${DK_PLAY_VERSION}\",\"started_at\":\"${DK_STARTED_AT}\",\"updated_at\":\"$(dk_now)\",\"steps\":["
  for i in "${!DK_STEP_IDS[@]}"; do
    (( i > 0 )) && json+=","
    reason="null"
    [[ -n "${DK_STEP_REASONS[$i]}" ]] && reason="\"${DK_STEP_REASONS[$i]}\""
    json+="{\"id\":\"${DK_STEP_IDS[$i]}\",\"name\":\"${DK_STEP_NAMES[$i]}\",\"state\":\"${DK_STEP_STATES[$i]}\",\"reason_code\":${reason}}"
  done
  json+="]}"
  mkdir -p "$(dirname "$DK_STATUS_FILE")"
  tmp="$(mktemp "${DK_STATUS_FILE}.XXXXXX")"
  printf '%s\n' "$json" > "$tmp"
  chmod 0644 "$tmp"
  mv -f "$tmp" "$DK_STATUS_FILE"
}

dk_step_index() {
  local i
  for i in "${!DK_STEP_IDS[@]}"; do
    [[ "${DK_STEP_IDS[$i]}" == "$1" ]] && { printf '%s' "$i"; return 0; }
  done
  return 1
}

dk_step_done() { [[ -f "$DK_PROGRESS_DIR/done-$1" ]]; }

# ---------------------------------------------------------------------------
# Failure: the step that failed carries the §6 code, the mark records what
# the attempt added, and the status file says `failed`.
# ---------------------------------------------------------------------------

dk_fail() {
  local code="$1" detail="${2:-}"
  trap - ERR
  dk_log "ERROR [$code] ${detail}"
  local index="$DK_CURRENT"
  (( index < 0 )) && index=0
  DK_STEP_STATES[index]="failed"
  DK_STEP_REASONS[index]="$code"
  if [[ -d "$DK_PROGRESS_DIR" && -f "$DK_PROGRESS_DIR/baseline-packages" ]]; then
    dk_record_added || true
    dk_write_incomplete_mark || true
  fi
  [[ -n "$DK_STATUS_FILE" ]] && dk_status_write failed
  dk_drop_secrets_file
  exit 1
}

dk_on_unexpected() {
  dk_fail unknown "command failed (exit $1) at line $2"
}

dk_drop_secrets_file() {
  if [[ -n "$DK_SECRETS_FILE" && -e "$DK_SECRETS_FILE" ]]; then
    rm -f -- "$DK_SECRETS_FILE"
  fi
}

# ---------------------------------------------------------------------------
# Arguments and secrets
# ---------------------------------------------------------------------------

dk_parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --driven-by-play) shift ;;
      --secrets-file) DK_SECRETS_FILE="${2:-}"; shift 2 ;;
      --status-file) DK_STATUS_FILE="${2:-}"; shift 2 ;;
      --log-file) DK_LOG_FILE="${2:-}"; shift 2 ;;
      --resume-from) DK_RESUME_FROM="${2:-}"; shift 2 ;;
      *) printf '[install] unknown argument for a driven install: %s\n' "$1" >&2; return 2 ;;
    esac
  done
  [[ -n "$DK_SECRETS_FILE" && -n "$DK_STATUS_FILE" && -n "$DK_LOG_FILE" ]] || {
    printf '[install] a driven install needs --secrets-file, --status-file and --log-file\n' >&2
    return 2
  }
  if [[ -n "$DK_RESUME_FROM" ]] && ! dk_step_index "$DK_RESUME_FROM" >/dev/null; then
    printf '[install] --resume-from must be one of: %s\n' "${DK_STEP_IDS[*]}" >&2
    return 2
  fi
}

dk_open_log() {
  mkdir -p "$(dirname "$DK_LOG_FILE")"
  touch "$DK_LOG_FILE"
  chmod 0600 "$DK_LOG_FILE"
  exec >>"$DK_LOG_FILE" 2>&1
}

# Reads the four lines of §3 item 2. Only the token and the credential stay in
# memory; the password and the key are applied by the host CLI from the file.
dk_read_secrets() {
  [[ -f "$DK_SECRETS_FILE" ]] || dk_fail unknown "secrets file $DK_SECRETS_FILE is missing"
  local mode line key value
  mode="$(stat -c '%a' "$DK_SECRETS_FILE" 2>/dev/null || echo unknown)"
  [[ "$mode" == "600" ]] || dk_fail unknown "secrets file must have mode 600 (has $mode)"
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    key="${line%%=*}"
    value="${line#*=}"
    case "$key" in
      PROVISION_TOKEN) DK_PROVISION_TOKEN="$value" ;;
      PLAY_API_CREDENTIAL) DK_API_CREDENTIAL="$value" ;;
      PLAY_RESERVE_PASSWORD|PLAY_PUBLIC_KEY) ;;
      *) dk_fail unknown "secrets file has an unexpected line ($key)" ;;
    esac
  done < "$DK_SECRETS_FILE"
  if [[ -z "$DK_PROVISION_TOKEN" ]] || (( ${#DK_PROVISION_TOKEN} > 512 )) \
    || ! [[ "$DK_PROVISION_TOKEN" =~ ^[A-Za-z0-9._~:+/=-]+$ ]]; then
    dk_fail provision_token_invalid "the delivery code is missing or malformed"
  fi
  [[ "$DK_API_CREDENTIAL" =~ ^[0-9a-f]{64}$ ]] || dk_fail unknown "PLAY_API_CREDENTIAL is not 64 hex characters"
}

# ---------------------------------------------------------------------------
# System facts and the clean-server check (§1)
# ---------------------------------------------------------------------------

dk_read_os() {
  [[ -r "$DK_OS_RELEASE" ]] || dk_fail os_unsupported "$DK_OS_RELEASE is missing"
  DK_OS_ID="$(sed -n 's/^ID=//p' "$DK_OS_RELEASE" | tr -d '"' | head -n1)"
  DK_OS_VERSION_ID="$(sed -n 's/^VERSION_ID=//p' "$DK_OS_RELEASE" | tr -d '"' | head -n1)"
  DK_OS_CODENAME="$(sed -n 's/^VERSION_CODENAME=//p' "$DK_OS_RELEASE" | tr -d '"' | head -n1)"
}

dk_check_system() {
  dk_read_os
  local system found=0 arch
  for system in $DK_SYSTEMS; do
    [[ "$system" == "${DK_OS_ID}:${DK_OS_VERSION_ID}" ]] && found=1
  done
  (( found == 1 )) || dk_fail os_unsupported "${DK_OS_ID:-?} ${DK_OS_VERSION_ID:-?} is not in the list"
  arch="$(uname -m)"
  [[ " $DK_ARCHITECTURES " == *" $arch "* ]] || dk_fail arch_unsupported "architecture $arch"

  local mem_kb mem_mb disk_mb
  mem_kb="$(sed -n 's/^MemTotal:[[:space:]]*\([0-9]*\) kB/\1/p' "$DK_MEMINFO" | head -n1)"
  mem_mb=$(( ${mem_kb:-0} / 1024 ))
  (( mem_mb >= DK_MIN_MEMORY_MB )) || dk_fail memory_low "memory ${mem_mb} MB, need ${DK_MIN_MEMORY_MB} MB"
  disk_mb="$(df -Pm / | awk 'NR==2 {print $4}')"
  (( ${disk_mb:-0} >= DK_MIN_DISK_FREE_MB )) || dk_fail disk_low "free disk ${disk_mb:-0} MB, need ${DK_MIN_DISK_FREE_MB} MB"
}

# Installed packages: `ii`, and `hi` — the Docker packages this installer holds
# on the pinned major are installed too, and the incomplete mark must list them.
dk_current_packages() {
  dpkg-query -W -f='${db:Status-Abbrev} ${Package}\n' 2>/dev/null \
    | awk '$1 ~ /^[ih]i/ {print $2}' | sed 's/:.*$//' | LC_ALL=C sort -u
}

# The unit this installer runs in (`systemd-run --unit=aioson-play-install`)
# is running while it checks; it is the install itself, not something the
# server had.
dk_current_services() {
  systemctl list-units --type=service --state=running --no-legend --plain 2>/dev/null \
    | awk '{print $1}' | sed 's/\.service$//' | grep -vx 'aioson-play-install' | LC_ALL=C sort -u || true
}

# Ports listening outside 127.0.0.0/8 and ::1 (§1: allowed_listen_ports).
dk_current_ports() {
  ss -H -ltnu 2>/dev/null | awk '{print $5}' \
    | grep -Ev '^(127\.|\[::1\]:|::1:)' \
    | sed -E 's/.*:([0-9]+)$/\1/' | grep -E '^[0-9]+$' | LC_ALL=C sort -un
}

dk_current_users() {
  awk -F: '$3 >= 1000 && $3 < 65534 {print $1}' "$DK_PASSWD_FILE" | LC_ALL=C sort -u
}

dk_current_cron() {
  if [[ -d "$DK_CRON_DIR" ]]; then
    find "$DK_CRON_DIR" -mindepth 1 -maxdepth 1 -printf '%f\n' 2>/dev/null | LC_ALL=C sort -u
  fi
}

dk_matches_any() {
  local value="$1" pattern
  shift
  for pattern in "$@"; do
    # shellcheck disable=SC2053
    [[ "$value" == $pattern ]] && return 0
  done
  return 1
}

dk_added() { cat "$DK_PROGRESS_DIR/added-$1" 2>/dev/null || true; }

# The system's own kernel updates (unattended-upgrades installs a new ABI a
# few days after the VPS is created) carry the version in the package name:
# `linux-image-6.8.0-151-generic` is the family `linux-image-#-generic`. A
# newer kernel of a family the measured base has is the base, not a program
# someone installed.
dk_kernel_family() {
  sed -E -n 's/^(linux-[a-z-]+)-[0-9]+\.[0-9]+\.[0-9]+-[0-9]+(-[a-z0-9]+)?$/\1-#\2/p'
}

# Drops from a list of extra packages the kernel updates of a base family.
dk_drop_kernel_updates() {
  local base_families="$1" name family
  for name in $2; do
    family="$(printf '%s\n' "$name" | dk_kernel_family)"
    if [[ -n "$family" ]] && grep -qxF -- "$family" <<< "$base_families"; then continue; fi
    printf '%s ' "$name"
  done
}

# Allow-list check: what does not match the base of this system, the hosting
# agents, the allowed lists or what the incomplete mark registered refuses.
dk_check_clean() {
  local key="${DK_OS_ID}-${DK_OS_VERSION_ID}" base allowed extra_packages="" extra_services="" extra_ports="" extra_users="" extra_cron=""
  base="$(dk_base_packages "$key")" || dk_fail unknown "no measured package list for $key"
  allowed="$( { printf '%s\n' "$base"; printf '%s\n' $DK_HOSTING_AGENTS; dk_added packages; } | sed '/^$/d' | LC_ALL=C sort -u)"
  # `comm` needs both sides in the same (byte) order, or it fails the step.
  extra_packages="$(LC_ALL=C comm -23 <(dk_current_packages | LC_ALL=C sort -u) <(printf '%s\n' "$allowed") | tr '\n' ' ')"
  extra_packages="$(dk_drop_kernel_updates "$(printf '%s\n' "$base" | dk_kernel_family | LC_ALL=C sort -u)" "$extra_packages")"

  local name
  local -a service_patterns port_list user_list cron_list
  read -r -a service_patterns <<< "$DK_ALLOWED_SERVICES $(dk_added services | tr '\n' ' ')"
  read -r -a port_list <<< "$DK_ALLOWED_LISTEN_PORTS $(dk_added ports | tr '\n' ' ')"
  read -r -a user_list <<< "$DK_ALLOWED_USERS $(dk_added users | tr '\n' ' ')"
  read -r -a cron_list <<< "$DK_ALLOWED_CRON_FILES $(dk_added cron | tr '\n' ' ')"
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    dk_matches_any "$name" "${service_patterns[@]}" || extra_services+="$name "
  done < <(dk_current_services)
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    [[ " ${port_list[*]} " == *" $name "* ]] || extra_ports+="$name "
  done < <(dk_current_ports)
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    [[ " ${user_list[*]} " == *" $name "* ]] || extra_users+="$name "
  done < <(dk_current_users)
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    [[ " ${cron_list[*]} " == *" $name "* ]] || extra_cron+="$name "
  done < <(dk_current_cron)

  if [[ -n "$extra_packages$extra_services$extra_ports$extra_users$extra_cron" ]]; then
    dk_fail unknown "server not clean: packages=[${extra_packages% }] services=[${extra_services% }] ports=[${extra_ports% }] users=[${extra_users% }] cron=[${extra_cron% }]"
  fi
}

# What the server looked like when the first attempt passed the check; the
# incomplete mark is everything that appeared since.
dk_snapshot_baseline() {
  [[ -f "$DK_PROGRESS_DIR/baseline-packages" ]] && return 0
  dk_current_packages > "$DK_PROGRESS_DIR/baseline-packages"
  dk_current_services > "$DK_PROGRESS_DIR/baseline-services"
  dk_current_ports > "$DK_PROGRESS_DIR/baseline-ports"
  dk_current_users > "$DK_PROGRESS_DIR/baseline-users"
  dk_current_cron > "$DK_PROGRESS_DIR/baseline-cron"
}

dk_record_added() {
  local kind
  for kind in packages services ports users cron; do
    {
      dk_added "$kind"
      LC_ALL=C comm -13 <(LC_ALL=C sort -u "$DK_PROGRESS_DIR/baseline-$kind") <("dk_current_$kind" | LC_ALL=C sort -u)
    } | sed '/^$/d' | LC_ALL=C sort -u > "$DK_PROGRESS_DIR/added-$kind.tmp"
    mv -f "$DK_PROGRESS_DIR/added-$kind.tmp" "$DK_PROGRESS_DIR/added-$kind"
  done
}

dk_json_array() {
  local first=1 item out="["
  while IFS= read -r item; do
    [[ -z "$item" ]] && continue
    (( first == 1 )) || out+=","
    first=0
    if [[ "$item" =~ ^[0-9]+$ ]]; then out+="$item"; else out+="\"${item//\"/}\""; fi
  done
  printf '%s]' "$out"
}

# Contract change 6: the incomplete-install mark the Play's own clean-server
# check accepts (root, 0600, schema 1, no secret).
dk_write_incomplete_mark() {
  local tmp
  mkdir -p "$DK_ETC_DIR"
  chmod 0755 "$DK_ETC_DIR"
  tmp="$(mktemp "$DK_ETC_DIR/install-incomplete.json.XXXXXX")"
  {
    printf '{"schema":1,"run_id":"%s","version":"%s","started_at":"%s","updated_at":"%s","added":{' \
      "$DK_RUN_ID" "$DK_PLAY_VERSION" "$DK_STARTED_AT" "$(dk_now)"
    printf '"packages":%s,' "$(dk_added packages | dk_json_array)"
    printf '"services":%s,' "$(dk_added services | dk_json_array)"
    printf '"listen_ports":%s,' "$(dk_added ports | dk_json_array)"
    printf '"users":%s,' "$(dk_added users | dk_json_array)"
    printf '"cron_files":%s}}\n' "$(dk_added cron | dk_json_array)"
  } > "$tmp"
  chmod 0600 "$tmp"
  mv -f "$tmp" "$DK_ETC_DIR/install-incomplete.json"
}

# ---------------------------------------------------------------------------
# apt with a bounded wait for an apt that is busy updating itself (AC-pdvb-46)
# ---------------------------------------------------------------------------

dk_apt() {
  local waited=0 out status
  while true; do
    status=0
    out="$(DEBIAN_FRONTEND=noninteractive apt-get -y -q -o DPkg::Lock::Timeout=0 "$@" 2>&1)" || status=$?
    printf '%s\n' "$out"
    (( status == 0 )) && return 0
    if grep -qE 'Could not get lock|Unable to acquire the dpkg frontend lock|Unable to lock directory|is held by process' <<< "$out"; then
      if (( waited >= DK_APT_LOCK_TIMEOUT )); then
        dk_fail apt_locked "apt stayed locked for ${waited}s"
      fi
      sleep 5
      waited=$(( waited + 5 ))
      continue
    fi
    if grep -qE 'Temporary failure resolving|Could not resolve|Failed to fetch|Network is unreachable|Connection timed out|Could not connect' <<< "$out"; then
      dk_fail network_unreachable "apt-get $1 could not reach the mirrors"
    fi
    dk_fail apt_failed "apt-get $* exited $status"
  done
}

# ---------------------------------------------------------------------------
# Steps
# ---------------------------------------------------------------------------

dk_step_prepare() {
  dk_check_system
  dk_check_clean
  dk_snapshot_baseline
  dk_write_host_cli "$DK_HOST_CLI" || dk_fail unknown "could not install $DK_HOST_CLI"
  # §3 item 4: the password, the marked key and the credential hash are
  # applied, and the file is deleted as soon as nothing else needs it.
  "$DK_HOST_CLI" apply-secrets --secrets-file "$DK_SECRETS_FILE" \
    || dk_fail unknown "applying the secrets failed"
  dk_drop_secrets_file
  dk_apt update
  dk_apt install --no-install-recommends ca-certificates curl gnupg
}

dk_step_docker() {
  local version
  install -m 0755 -d "$DK_SYSROOT/etc/apt/keyrings" "$DK_SYSROOT/etc/apt/sources.list.d"
  curl -fsSL --retry 3 "https://download.docker.com/linux/${DK_OS_ID}/gpg" -o "$DK_SYSROOT/etc/apt/keyrings/docker.asc" \
    || dk_fail network_unreachable "download.docker.com did not answer"
  chmod a+r "$DK_SYSROOT/etc/apt/keyrings/docker.asc"
  printf 'deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/%s %s stable\n' \
    "$DK_OS_ID" "$DK_OS_CODENAME" > "$DK_SYSROOT/etc/apt/sources.list.d/docker.list"
  dk_apt update
  # The Engine's major is fixed from 28 on: older ones publish 127.0.0.1 ports
  # with the hole Docker closed only in 28.
  version="$(apt-cache madison docker-ce | awk '{print $3}' | grep -E "^5:${DK_DOCKER_MAJOR}\." | head -n1)" || true
  [[ -n "$version" ]] || dk_fail docker_failed "no docker-ce ${DK_DOCKER_MAJOR}.x for ${DK_OS_ID} ${DK_OS_CODENAME}"
  dk_apt install --no-install-recommends "docker-ce=$version" "docker-ce-cli=$version" containerd.io
  apt-mark hold docker-ce docker-ce-cli >/dev/null || true

  # RULE-pdvb-13: every container logs to journald, kept 7 days or 100 MB.
  install -d -m 0755 "$DK_SYSROOT/etc/docker" "$DK_SYSROOT/etc/systemd/journald.conf.d"
  dk_docker_daemon_json > "$DK_SYSROOT/etc/docker/daemon.json"
  dk_journald_dropin > "$DK_SYSROOT/etc/systemd/journald.conf.d/aioson-play-online.conf"
  systemctl restart systemd-journald || true
  systemctl enable docker >/dev/null 2>&1 || true
  systemctl restart docker || dk_fail docker_failed "docker.service did not start"
  docker info >/dev/null 2>&1 || dk_fail docker_failed "the Docker daemon does not answer"
}

dk_docker_daemon_json() { printf '{\n  "log-driver": "journald",\n  "live-restore": true\n}\n'; }
dk_journald_dropin() { printf '[Journal]\nMaxRetentionSec=7day\nSystemMaxFileSize=100M\n'; }

dk_env_value() { sed -n "s/^$1=//p" "$DK_ROOT/.env" 2>/dev/null | head -n1; }

# The installation's .env (root, 0600). Generated once: a resume keeps the
# secrets the containers and the database already use.
dk_write_env() {
  install -d -m 0755 "$DK_ROOT"
  if [[ -f "$DK_ROOT/.env" ]] && grep -q '^INTERNAL_API_SECRET=' "$DK_ROOT/.env"; then
    return 0
  fi
  local secret db_password db_root webhook tmp
  secret="$(dk_random_hex 32)"
  db_password="$(dk_random_hex 24)"
  db_root="$(dk_random_hex 24)"
  webhook="$(dk_random_hex 32)"
  tmp="$(mktemp "$DK_ROOT/.env.XXXXXX")"
  chmod 0600 "$tmp"
  cat > "$tmp" <<EOF
# Written by install.sh (Docker engine, play-desktop-vps-bridge). Root only.
INTERNAL_API_SECRET=${secret}
DATABASE_URL=mysql://aioson:${db_password}@127.0.0.1:3306/aioson_play_online
DATABASE_PROVIDER=mysql
AIOSON_RUNTIME_ENGINE=docker
AIOSON_PLAY_ONLINE_ROOT=${DK_ROOT}
AIOSON_PLAY_STATE_DIR=${DK_STATE_DIR}
INTERNAL_API_PORT=5181
CADDY_ADMIN_URL=unix://${DK_CADDY_RUN_DIR}/admin.sock
CADDY_STATE_DIR=/data/caddy
PLAY_RELEASE_VERSION=${DK_PLAY_VERSION}
PLAY_RELEASE_MANIFEST_URL=${DK_RELEASE_MANIFEST_URL}
AIOSON_COM_URL=${DK_AIOSON_COM_URL}
PLAY_INSTALLED_BY=play-desktop
PLAY_FIRSTRUN=off
DELIVERY_WEBHOOK_SECRET=${webhook}
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
LOG_LEVEL=info
EOF
  mv -f "$tmp" "$DK_ROOT/.env"
  tmp="$(mktemp "$DK_ROOT/db.env.XXXXXX")"
  chmod 0600 "$tmp"
  printf 'MARIADB_ROOT_PASSWORD=%s\nMARIADB_DATABASE=aioson_play_online\nMARIADB_USER=aioson\nMARIADB_PASSWORD=%s\n' \
    "$db_root" "$db_password" > "$tmp"
  mv -f "$tmp" "$DK_ROOT/db.env"
}

# AC-pdvb-37 (RULE-pdvb-15): the Auth and the portal are not pulled nor
# started here. The core starts each one only when the person chooses its
# address, from the image this release pins; the Auth's loopback is where the
# panel and the core reach it. Rewritten at every install, resume and update,
# so the next address chosen gets this release's image.
dk_pin_platform_addresses() {
  dk_set_env_value PLAY_IMAGE_AUTH "$DK_IMAGE_AUTH"
  dk_set_env_value PLAY_IMAGE_PORTAL "$DK_IMAGE_PORTAL"
  dk_set_env_value AIOSON_AUTH_INTERNAL_URL "http://127.0.0.1:3001"
}

dk_pull() {
  local ref="$1" attempt
  for attempt in 1 2 3; do
    docker pull -q "$ref" >/dev/null 2>&1 && return 0
    sleep $(( attempt * 5 ))
  done
  dk_fail image_pull_failed "could not pull ${ref%%@*}"
}

# A platform container: recreated from the pinned image, loopback-bound
# through the host network, restarted by the daemon, logged to journald.
dk_run_platform() {
  local name="$1"
  shift
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker run -d --name "$name" --network host --restart unless-stopped \
    --log-driver journald --label org.aioson.platform=1 "$@" >/dev/null
}

dk_wait_http() {
  local url="$1" waited=0
  while (( waited < DK_HEALTH_TIMEOUT )); do
    curl -fsS -o /dev/null --max-time 5 "$url" 2>/dev/null && return 0
    sleep 3
    waited=$(( waited + 3 ))
  done
  return 1
}

# Any HTTP answer counts: the panel's pages redirect and its probe needs a token.
dk_wait_answer() {
  local url="$1" waited=0 code
  while (( waited < DK_HEALTH_TIMEOUT )); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$url" 2>/dev/null)" || code="000"
    [[ "$code" != "000" ]] && return 0
    sleep 3
    waited=$(( waited + 3 ))
  done
  return 1
}

dk_step_download() {
  local ref
  for ref in "$DK_IMAGE_MARIADB" "$DK_IMAGE_CORE" "$DK_IMAGE_PANEL" "$DK_IMAGE_PROXY"; do
    dk_pull "$ref"
  done
  install -d -m 0755 "$DK_STATE_DIR" "$DK_STATE_DIR/metrics" "$DK_STATE_DIR/operations" "$DK_CADDY_RUN_DIR"
  # The Play API writes the packages of "Do Play" here and the core opens them.
  install -d -m 0750 "$DK_STATE_DIR/uploads"
  install -d -m 0700 "$DK_ETC_DIR/play-api"
  dk_write_env
  dk_pin_platform_addresses

  dk_run_platform aioson-db --env-file "$DK_ROOT/db.env" \
    -v aioson-platform-db:/var/lib/mysql "$DK_IMAGE_MARIADB" \
    --bind-address=127.0.0.1 --port=3306 --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci \
    || dk_fail unknown "the platform database container did not start"
  local waited=0
  until docker exec aioson-db healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; do
    (( waited >= DK_HEALTH_TIMEOUT )) && dk_fail health_failed "the platform database did not come up"
    sleep 3
    waited=$(( waited + 3 ))
  done

  docker run --rm --network host --log-driver journald --env-file "$DK_ROOT/.env" "$DK_IMAGE_CORE" migrate \
    || dk_fail unknown "the platform migrations failed"

  dk_platform_proxy "$DK_IMAGE_PROXY" || dk_fail unknown "the proxy container did not start"
  dk_platform_core "$DK_IMAGE_CORE" || dk_fail unknown "the core container did not start"
  dk_platform_play_api "$DK_IMAGE_CORE" || dk_fail unknown "the Play API container did not start"
  dk_wait_http "http://127.0.0.1:5181/health" || dk_fail health_failed "the core did not answer on 127.0.0.1:5181"
  # Phase 6: POST /update writes a request; this unit runs it on the host.
  install -d -m 0750 "$DK_STATE_DIR/update"
  dk_write_update_units "$DK_SYSTEMD_DIR"
  systemctl daemon-reload >/dev/null 2>&1 || true
  systemctl enable --now aioson-play-online-update.path >/dev/null 2>&1 || dk_fail unknown "the update unit did not start"
}

# The platform containers, one function each: the install and the update
# (`--update`) start them the same way, with the image they are given.
dk_platform_proxy() {
  dk_run_platform aioson-proxy -v aioson-caddy-data:/data -v "$DK_CADDY_RUN_DIR:$DK_CADDY_RUN_DIR" "$1"
}

# Only the core gets the Docker socket (option A): no app, worker, database or
# build container ever mounts it.
dk_platform_core() {
  dk_run_platform aioson-core --env-file "$DK_ROOT/.env" \
    -v "$DK_ROOT:$DK_ROOT" -v "$DK_STATE_DIR:$DK_STATE_DIR" \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "$DK_CADDY_RUN_DIR:$DK_CADDY_RUN_DIR" -v aioson-caddy-data:/data:ro \
    "$1" serve
}

# The Play API reads the operations straight from their files (it answers
# while the core is swapped) and writes the uploads; nothing else of the state
# is its business.
dk_platform_play_api() {
  dk_run_platform aioson-play-api --env-file "$DK_ROOT/.env" \
    -e PLAY_API_CREDENTIAL_FILE=/run/aioson-play-api/credential.sha256 \
    -v "$DK_ETC_DIR/play-api:/run/aioson-play-api:ro" \
    -v "$DK_STATE_DIR/operations:$DK_STATE_DIR/operations:ro" \
    -v "$DK_STATE_DIR/uploads:$DK_STATE_DIR/uploads" \
    "$1" play-api
}

dk_platform_panel() {
  dk_run_platform aioson-panel --env-file "$DK_ROOT/.env" -e HOSTNAME=127.0.0.1 -e PORT=3003 "$1"
}

dk_step_protect() {
  dk_apt install --no-install-recommends ufw fail2ban python3-systemd unattended-upgrades
  # The firewall lets in SSH, HTTP and HTTPS only. The platform containers use
  # the host network and bind the loopback, and the proxy is the one listener
  # on 80 and 443, so no container port goes around these rules.
  {
    ufw --force reset >/dev/null &&
    ufw default deny incoming >/dev/null &&
    ufw default allow outgoing >/dev/null &&
    ufw allow 22/tcp >/dev/null &&
    ufw allow 80/tcp >/dev/null &&
    ufw allow 443/tcp >/dev/null &&
    ufw --force enable >/dev/null
  } || dk_fail firewall_failed "ufw could not be enabled"

  # Failed passwords ban the source for a limited time. Key logins, tunnels and
  # a right password never fail, so the Play's normal use never counts.
  install -d -m 0755 "$DK_SYSROOT/etc/fail2ban/jail.d" "$DK_SYSROOT/etc/apt/apt.conf.d"
  dk_fail2ban_jail > "$DK_SYSROOT/etc/fail2ban/jail.d/aioson-play-online.conf"
  systemctl enable fail2ban >/dev/null 2>&1 || true
  systemctl restart fail2ban || dk_fail firewall_failed "fail2ban did not start"

  dk_unattended_upgrades > "$DK_SYSROOT/etc/apt/apt.conf.d/20auto-upgrades"
  systemctl enable unattended-upgrades >/dev/null 2>&1 || true

  dk_ensure_swap
}

dk_fail2ban_jail() {
  printf '[sshd]\nenabled = true\nbackend = systemd\nmode = normal\nmaxretry = 5\nfindtime = 10m\nbantime = 15m\n'
}

dk_unattended_upgrades() {
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n'
}

# A VPS below the measured threshold gets a swap file; one that has swap keeps it.
dk_ensure_swap() {
  local mem_kb mem_mb
  mem_kb="$(sed -n 's/^MemTotal:[[:space:]]*\([0-9]*\) kB/\1/p' "$DK_MEMINFO" | head -n1)"
  mem_mb=$(( ${mem_kb:-0} / 1024 ))
  (( mem_mb < DK_SWAP_BELOW_MB )) || return 0
  if [[ -n "$(swapon --show --noheadings 2>/dev/null)" ]]; then return 0; fi
  {
    { [[ -f "$DK_SWAPFILE" ]] || fallocate -l 2G "$DK_SWAPFILE"; } &&
    chmod 0600 "$DK_SWAPFILE" &&
    mkswap "$DK_SWAPFILE" >/dev/null &&
    swapon "$DK_SWAPFILE"
  } || dk_fail firewall_failed "the swap file could not be enabled"
  grep -qs "^$DK_SWAPFILE " "$DK_SYSROOT/etc/fstab" || printf '%s none swap sw 0 0\n' "$DK_SWAPFILE" >> "$DK_SYSROOT/etc/fstab"
}

# The delivery code binds the install to the account. The panel starts on the
# loopback with the first run off, so the claim is the only way in.
dk_step_account() {
  dk_platform_panel "$DK_IMAGE_PANEL" || dk_fail unknown "the panel container did not start"
  dk_wait_answer "http://127.0.0.1:3003/login" || dk_fail health_failed "the panel did not answer on 127.0.0.1:3003"
  dk_claim_provision_token
}

# Maps the panel's /api/provision answer to the §6 codes.
dk_claim_provision_token() {
  local secret body_file out code reason
  secret="$(dk_env_value INTERNAL_API_SECRET)"
  body_file="$(mktemp)"
  out="$(mktemp)"
  chmod 0600 "$body_file" "$out"
  printf '{"token":"%s"}' "$DK_PROVISION_TOKEN" > "$body_file"
  code="$(printf 'header = "x-internal-auth: %s"\n' "$secret" | curl -s -K - -o "$out" -w '%{http_code}' --max-time 60 \
    -X POST "http://127.0.0.1:3003/api/provision" -H 'content-type: application/json' --data-binary "@$body_file" 2>/dev/null)" || code="000"
  rm -f "$body_file"
  reason="$(sed -n 's/.*"reason"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$out")"
  rm -f "$out"
  case "$code:$reason" in
    201:*) dk_log "the install is bound to the account" ;;
    409:*) dk_log "the install already has an owner (a previous attempt claimed it)" ;;
    410:token_expired) dk_fail provision_token_expired "the delivery code expired" ;;
    404:*|410:*) dk_fail provision_token_invalid "the delivery code was refused ($code${reason:+ $reason})" ;;
    502:*|000:*) dk_fail network_unreachable "aioson.com did not answer the claim ($code)" ;;
    *) dk_fail unknown "the claim answered $code${reason:+ ($reason)}" ;;
  esac
}

# The Play API answers through its credential, the panel answers, and the
# final mark (§2) carries the owner the API reports.
dk_step_verify() {
  local out code owner
  dk_wait_http "http://127.0.0.1:5181/health" || dk_fail health_failed "the core does not answer"
  out="$(mktemp)"
  chmod 0600 "$out"
  code="000"
  local waited=0
  while (( waited < DK_HEALTH_TIMEOUT )); do
    code="$(printf 'header = "Authorization: Bearer %s"\n' "$DK_API_CREDENTIAL" | curl -s -K - -o "$out" -w '%{http_code}' --max-time 10 \
      "http://127.0.0.1:3004/api/play-desktop/v1/status" 2>/dev/null)" || code="000"
    [[ "$code" == "200" ]] && break
    sleep 3
    waited=$(( waited + 3 ))
  done
  owner="$(sed -n 's/.*"owner_user_id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$out")"
  rm -f "$out"
  [[ "$code" == "200" ]] || dk_fail health_failed "the Play API answered $code to GET /status"
  [[ -n "$owner" ]] || dk_fail health_failed "the Play API reports no owner"
  dk_write_final_mark "$owner"
}

dk_write_final_mark() {
  local owner="$1" tmp
  mkdir -p "$DK_ETC_DIR"
  chmod 0755 "$DK_ETC_DIR"
  tmp="$(mktemp "$DK_ETC_DIR/install.json.XXXXXX")"
  printf '{"schema":1,"installation_id":"%s","owner_user_id":"%s","version":"%s","installed_at":"%s","installed_by":"play-desktop"}\n' \
    "$(dk_uuid)" "${owner//\"/}" "$DK_PLAY_VERSION" "$(dk_now)" > "$tmp"
  chmod 0600 "$tmp"
  mv -f "$tmp" "$DK_ETC_DIR/install.json"
  rm -f "$DK_ETC_DIR/install-incomplete.json"
}

# ---------------------------------------------------------------------------
# Driver
# ---------------------------------------------------------------------------

dk_run_step() {
  local index="$1" id="${DK_STEP_IDS[$1]}"
  DK_CURRENT="$index"
  DK_STEP_STATES[index]="running"
  dk_status_write running
  dk_log "step $id: ${DK_STEP_NAMES[$index]}"
  "dk_step_$id"
  DK_STEP_STATES[index]="done"
  mkdir -p "$DK_PROGRESS_DIR"
  touch "$DK_PROGRESS_DIR/done-$id"
  if [[ -f "$DK_PROGRESS_DIR/baseline-packages" ]]; then
    dk_record_added
    [[ "$id" == "verify" ]] || dk_write_incomplete_mark
  fi
  dk_status_write running
}

dk_main() {
  dk_parse_args "$@" || exit 2
  dk_open_log
  DK_RUN_ID="$(dk_uuid)"
  DK_STARTED_AT="$(dk_now)"
  set -E
  trap 'dk_on_unexpected $? $LINENO' ERR
  umask 077
  dk_log "driven install ${DK_PLAY_VERSION:-<unassembled>} (run ${DK_RUN_ID})"

  [[ -n "$DK_PLAY_VERSION" && -n "$DK_IMAGE_CORE" ]] \
    || dk_fail unknown "this installer was not assembled by build-release (no version, no image)"
  [[ "$(id -u)" == "0" ]] || dk_fail unknown "the installer must run as root"

  # §2, RULE-pdvb-12: a VPS that already carries the mark is refused before
  # anything is applied; only the secrets file the Play wrote goes away.
  if [[ -f "$DK_ETC_DIR/install.json" ]]; then
    DK_CURRENT=0
    dk_fail installed_for_another_account "this VPS already has a Play Online installation"
  fi

  mkdir -p "$DK_PROGRESS_DIR"
  chmod 0700 "$DK_PROGRESS_DIR"

  # Resume: the steps before --resume-from are done only if the progress says
  # so; the first one that is not becomes the starting point.
  local start=0 i
  if [[ -n "$DK_RESUME_FROM" ]]; then
    start="$(dk_step_index "$DK_RESUME_FROM")"
    for (( i = 0; i < start; i++ )); do
      if ! dk_step_done "${DK_STEP_IDS[$i]}"; then start="$i"; break; fi
    done
  fi
  for (( i = 0; i < start; i++ )); do DK_STEP_STATES[i]="done"; done
  dk_status_write running

  DK_CURRENT="$start"
  dk_read_secrets
  if (( start > 0 )); then
    # A resume applies the secrets again: the Play wrote them again (F14).
    dk_read_os
    "$DK_HOST_CLI" apply-secrets --secrets-file "$DK_SECRETS_FILE" \
      || dk_fail unknown "applying the secrets failed"
    dk_drop_secrets_file
  fi

  for (( i = start; i < ${#DK_STEP_IDS[@]}; i++ )); do
    dk_run_step "$i"
  done

  rm -rf "$DK_PROGRESS_DIR"
  trap - ERR
  dk_status_write succeeded
  dk_log "driven install succeeded"
}

# ---------------------------------------------------------------------------
# Update mode (play-desktop-vps-bridge Phase 6, CAP-pdvb-self-update,
# AC-pdvb-27, AC-pdvb-28, BR-pdvb-11). `aioson-play-online self-update` runs
# the installer of the new version, already checked against the manifest's
# sha256, with `--update --operation <id>`. The apps are never touched: only
# the platform containers change. The operation file the Play follows through
# `GET /operations/{id}` is written here step by step; a failure after the
# platform database was copied puts back the copy and the previous images and
# answers `result: {rolled_back: true, version}`.
# ---------------------------------------------------------------------------

DK_OPERATIONS_DIR="${DK_OPERATIONS_DIR:-$DK_STATE_DIR/operations}"

# One change to the operation file, whole and renamed into place, in the format
# of the core's OperationStore. `finish` also releases the VPS lock it holds.
dk_op() {
  python3 - "$DK_OPERATIONS_DIR" "$@" <<'PY'
import json, os, sys, tempfile, datetime
folder, action, op_id = sys.argv[1], sys.argv[2], sys.argv[3]
path = os.path.join(folder, op_id + ".json")
with open(path) as handle:
    record = json.load(handle)
now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
if action == "step":
    step_id, state = sys.argv[4], sys.argv[5]
    code = sys.argv[6] if len(sys.argv) > 6 else None
    for step in record["steps"]:
        if step["id"] == step_id:
            step["state"] = state
            step["reason_code"] = (code or "unknown") if state == "failed" else None
elif action == "finish":
    state, code, result = sys.argv[4], sys.argv[5], json.loads(sys.argv[6])
    record["state"] = state
    if state == "failed":
        result["code"] = code
        running = [s for s in record["steps"] if s["state"] == "running"]
        for step in running:
            step["state"] = "failed"
            step["reason_code"] = code
        for step in record["steps"]:
            if step["state"] == "pending":
                step["state"] = "skipped"
    record["result"] = result
record["updated_at"] = now
fd, temp = tempfile.mkstemp(dir=folder, prefix="." + op_id + ".", suffix=".tmp")
with os.fdopen(fd, "w") as handle:
    json.dump(record, handle, indent=2)
    handle.write("\n")
os.chmod(temp, 0o640)
os.replace(temp, path)
if action == "finish":
    lock = os.path.join(folder, "lock.json")
    try:
        with open(lock) as handle:
            holder = json.load(handle).get("operation_id")
        if holder == op_id:
            os.remove(lock)
    except (OSError, ValueError):
        pass
PY
}

dk_env_value() { sed -n "s/^$1=//p" "$DK_ROOT/.env" | head -n 1; }

dk_set_env_value() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp "$DK_ROOT/.env.XXXXXX")"
  if grep -q "^$key=" "$DK_ROOT/.env"; then
    sed "s|^$key=.*|$key=$value|" "$DK_ROOT/.env" > "$tmp"
  else
    { cat "$DK_ROOT/.env"; printf '%s=%s\n' "$key" "$value"; } > "$tmp"
  fi
  chmod 0600 "$tmp"
  mv -f "$tmp" "$DK_ROOT/.env"
}

dk_image_of() { docker inspect --format '{{.Config.Image}}' "$1" 2>/dev/null || true; }

DK_UPDATE_OP=""
DK_UPDATE_FROM_VERSION=""
DK_UPDATE_FROM_CORE=""
DK_UPDATE_FROM_PANEL=""
DK_UPDATE_FROM_PROXY=""
DK_UPDATE_FROM_AUTH_IMAGE=""
DK_UPDATE_FROM_PORTAL_IMAGE=""
DK_UPDATE_DUMP=""

dk_update_fail() {
  local step="$1" detail="$2"
  dk_log "update ERROR at $step: $detail"
  dk_op step "$DK_UPDATE_OP" "$step" failed update_failed_rolled_back || true
  dk_op finish "$DK_UPDATE_OP" failed update_failed_rolled_back \
    "{\"rolled_back\": true, \"version\": \"$DK_UPDATE_FROM_VERSION\"}" || true
  exit 1
}

# BR-pdvb-11: the copy of the platform database back, and the previous images.
dk_update_rollback() {
  local step="$1" detail="$2"
  dk_log "update rolling back after $step: $detail"
  dk_set_env_value PLAY_RELEASE_VERSION "$DK_UPDATE_FROM_VERSION"
  dk_set_env_value PLAY_IMAGE_AUTH "$DK_UPDATE_FROM_AUTH_IMAGE"
  dk_set_env_value PLAY_IMAGE_PORTAL "$DK_UPDATE_FROM_PORTAL_IMAGE"
  if [[ -n "$DK_UPDATE_DUMP" && -s "$DK_UPDATE_DUMP" ]]; then
    docker exec -i -e MYSQL_PWD="$(sed -n 's/^MARIADB_ROOT_PASSWORD=//p' "$DK_ROOT/db.env")" aioson-db \
      mariadb -uroot < "$DK_UPDATE_DUMP" || dk_log "the copy of the platform database did not go back"
  fi
  [[ -n "$DK_UPDATE_FROM_PROXY" && "$(dk_image_of aioson-proxy)" != "$DK_UPDATE_FROM_PROXY" ]] && dk_platform_proxy "$DK_UPDATE_FROM_PROXY"
  [[ -n "$DK_UPDATE_FROM_CORE" ]] && dk_platform_core "$DK_UPDATE_FROM_CORE"
  [[ -n "$DK_UPDATE_FROM_PANEL" ]] && dk_platform_panel "$DK_UPDATE_FROM_PANEL"
  [[ -n "$DK_UPDATE_FROM_CORE" ]] && dk_platform_play_api "$DK_UPDATE_FROM_CORE"
  dk_update_fail "$step" "$detail"
}

dk_update_main() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --operation) DK_UPDATE_OP="${2:-}"; shift 2 ;;
      *) shift ;;
    esac
  done
  [[ "$DK_UPDATE_OP" =~ ^[a-z0-9-]{8,64}$ ]] || { printf '[update] --operation <id> is required\n' >&2; exit 2; }
  DK_LOG_FILE="${DK_LOG_FILE:-/var/log/aioson-play-update.log}"
  install -m 0600 /dev/null "$DK_LOG_FILE" 2>/dev/null || true
  exec >>"$DK_LOG_FILE" 2>&1
  DK_UPDATE_FROM_VERSION="$(dk_env_value PLAY_RELEASE_VERSION)"
  DK_UPDATE_FROM_CORE="$(dk_image_of aioson-core)"
  DK_UPDATE_FROM_PANEL="$(dk_image_of aioson-panel)"
  DK_UPDATE_FROM_PROXY="$(dk_image_of aioson-proxy)"
  DK_UPDATE_FROM_AUTH_IMAGE="$(dk_env_value PLAY_IMAGE_AUTH)"
  DK_UPDATE_FROM_PORTAL_IMAGE="$(dk_env_value PLAY_IMAGE_PORTAL)"
  dk_log "update from $DK_UPDATE_FROM_VERSION to $DK_PLAY_VERSION (operation $DK_UPDATE_OP)"

  dk_op step "$DK_UPDATE_OP" download running
  local image
  for image in "$DK_IMAGE_CORE" "$DK_IMAGE_PANEL" "$DK_IMAGE_PROXY"; do
    docker pull -q "$image" >/dev/null || dk_update_fail download "could not pull $image"
  done
  dk_op step "$DK_UPDATE_OP" download done

  dk_op step "$DK_UPDATE_OP" backup running
  install -d -m 0700 "$DK_STATE_DIR/backups"
  DK_UPDATE_DUMP="$DK_STATE_DIR/backups/update-$DK_UPDATE_OP.sql"
  docker exec -e MYSQL_PWD="$(sed -n 's/^MARIADB_ROOT_PASSWORD=//p' "$DK_ROOT/db.env")" aioson-db \
    mariadb-dump -uroot --all-databases --single-transaction --routines > "$DK_UPDATE_DUMP" \
    || { DK_UPDATE_DUMP=""; dk_update_fail backup "the platform database could not be copied"; }
  chmod 0600 "$DK_UPDATE_DUMP"
  dk_op step "$DK_UPDATE_OP" backup done

  dk_op step "$DK_UPDATE_OP" migrate running
  docker run --rm --network host --log-driver journald --env-file "$DK_ROOT/.env" "$DK_IMAGE_CORE" migrate \
    || dk_update_rollback migrate "the migrations of the new version failed"
  [[ "${DK_UPDATE_FORCE_FAIL:-}" == "after-migrate" ]] && dk_update_rollback migrate "forced failure after the migrations (bench)"
  dk_op step "$DK_UPDATE_OP" migrate done

  dk_op step "$DK_UPDATE_OP" swap running
  dk_write_host_cli "$DK_HOST_CLI"
  dk_write_update_units "$DK_SYSTEMD_DIR"
  dk_set_env_value PLAY_RELEASE_VERSION "$DK_PLAY_VERSION"
  dk_pin_platform_addresses
  # The proxy only when its image changed: its swap is the one moment the sites blink.
  if [[ "$DK_IMAGE_PROXY" != "$DK_UPDATE_FROM_PROXY" ]]; then
    dk_platform_proxy "$DK_IMAGE_PROXY" || dk_update_rollback swap "the new proxy did not start"
  fi
  dk_platform_core "$DK_IMAGE_CORE" || dk_update_rollback swap "the new core did not start"
  dk_platform_panel "$DK_IMAGE_PANEL" || dk_update_rollback swap "the new panel did not start"
  # The Play API last: it answered GET /operations through the whole swap.
  dk_platform_play_api "$DK_IMAGE_CORE" || dk_update_rollback swap "the new Play API did not start"
  dk_op step "$DK_UPDATE_OP" swap done

  dk_op step "$DK_UPDATE_OP" verify running
  dk_wait_http "http://127.0.0.1:5181/health" || dk_update_rollback verify "the new core did not answer"
  dk_wait_answer "http://127.0.0.1:3003/login" || dk_update_rollback verify "the new panel did not answer"
  dk_wait_answer "http://127.0.0.1:3004/api/play-desktop/v1/status" || dk_update_rollback verify "the new Play API did not answer"
  dk_op step "$DK_UPDATE_OP" verify done
  dk_op finish "$DK_UPDATE_OP" succeeded - "{\"version\": \"$DK_PLAY_VERSION\", \"rolled_back\": false}"
  dk_log "update to $DK_PLAY_VERSION succeeded"
}

if [[ " $* " == *" --update "* ]]; then
  dk_update_main "$@"
  exit 0
fi

if [[ " $* " == *" --driven-by-play "* ]]; then
  dk_main "$@"
  exit 0
fi
# Unit tests source this file to call one function at a time.
if [[ "${AIOSON_INSTALL_LIB:-}" == "1" ]]; then
  return 0 2>/dev/null || exit 0
fi
# @@docker-engine:end

# ---------- defaults ----------
DB="mariadb"
ROOT="/opt/aioson/play-online"
SRC="/opt/aioson/play-online-src"
RELEASE="main"
REPO_URL="https://github.com/aioson/play-online.git"
USER_NAME="aioson"
PORT="5181"
SKIP_DEPS="0"
REPAIR_HEARTBEAT="0"
REPAIR_DB_HELPER="0"
CADDY_RELEASE="caddy-v2.7.6"
CADDY_BINARY=""
SKIP_CADDY="0"
CADDY_RELEASE_BASE_URL="https://github.com/aioson/play-online/releases/download"
CADDY_ADMIN_URL="unix:///run/aioson/caddy/admin.sock"
CADDY_STATE_DIR="/var/lib/caddy/.local/share/caddy"
AUTH_SRC="/opt/aioson/auth-service"
AUTH_REPO="https://github.com/aioson/auth.git"
AUTH_PORT="3001"
# Bootstrap do Auth sem credencial default (RULE-ase-01). O disco guarda só o
# hash; o token cru existe apenas nesta execução, para ser impresso uma vez no
# resumo final. Vazio quando o .env do Auth já existia.
AUTH_SETUP_TOKEN=""
AUTH_SETUP_TOKEN_HASH=""
PANEL_PORT="3003"
PORTAL_PORT="3100"
PLAY_DOMAIN=""

# play-online-cloud (IF-cloud-07). Todas vazias por padrão, e vazio é o
# comportamento de hoje: dois canais, IP público no guia de domínio, sonda
# desligada. Nada aqui liga sozinho.
#
# O token de provisionamento também é lido do ambiente porque um argumento fica
# visível em `ps` durante a execução inteira, e este é o único segredo de uso
# único que passa por aqui. A flag continua valendo e vence o ambiente.
PROVISION_TOKEN="${PLAY_PROVISION_TOKEN:-}"
CHANNELS=""
EDGE_TARGET=""
PROBE_TOKEN=""

# gateway-ia-central (OQ-3, IF-gic-09). O gateway de IA que um Play num VPS
# usa para a IA da plataforma dos apps instalados. `DEFAULT_AI_GATEWAY_URL` é o
# da edição oficial e fica vazio até o hostname oficial ser registrado — até lá,
# um VPS só recebe IA com `--ai-gateway-url`. Vazio nos dois é o comportamento
# de hoje: nenhum app recebe `PLAY_AI_*`.
DEFAULT_AI_GATEWAY_URL=""
AI_GATEWAY_URL=""

# ---------- arg parsing ----------
usage() {
  sed -n 's/^# \{0,1\}//p' "$0" | sed -n '/^AIOSON Play Online/,/^Idempotency/p'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --db)         DB="$2";        shift 2 ;;
    --root)       ROOT="$2";      shift 2 ;;
    --src)        SRC="$2";       shift 2 ;;
    --release)    RELEASE="$2";   shift 2 ;;
    --repo)       REPO_URL="$2";  shift 2 ;;
    --user)       USER_NAME="$2"; shift 2 ;;
    --port)       PORT="$2";      shift 2 ;;
    --skip-deps)  SKIP_DEPS="1";  shift   ;;
    --repair-heartbeat) REPAIR_HEARTBEAT="1"; shift ;;
    --repair-db-helper) REPAIR_DB_HELPER="1"; shift ;;
    --caddy-release) CADDY_RELEASE="$2"; shift 2 ;;
    --caddy-binary)  CADDY_BINARY="$2";  shift 2 ;;
    --skip-caddy)    SKIP_CADDY="1";     shift   ;;
    --domain)     PLAY_DOMAIN="$2";   shift 2 ;;
    --auth-repo)  AUTH_REPO="$2";     shift 2 ;;
    --auth-port)  AUTH_PORT="$2";     shift 2 ;;
    --panel-port) PANEL_PORT="$2";   shift 2 ;;
    --portal-port) PORTAL_PORT="$2"; shift 2 ;;
    --provision-token) PROVISION_TOKEN="$2"; shift 2 ;;
    --channels)   CHANNELS="$2";     shift 2 ;;
    --edge-target) EDGE_TARGET="$2"; shift 2 ;;
    --probe-token) PROBE_TOKEN="$2"; shift 2 ;;
    --ai-gateway-url) AI_GATEWAY_URL="$2"; shift 2 ;;
    --help|-h)    usage; exit 0 ;;
    *) echo "[install] unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

case "$DB" in
  mariadb|postgres) ;;
  *) echo "[install] --db must be 'mariadb' or 'postgres' (got: $DB)" >&2; exit 2 ;;
esac

# IF-cloud-07 é lido por um parser Zod do outro lado, mas um valor errado aqui
# só apareceria depois do install inteiro, na forma de um painel que não sobe.
# Recusar na entrada custa quatro `case` e devolve o erro a quem pode corrigi-lo.

# Um canal só nunca é o Repositório: o Catálogo é o caminho que toda instalação
# tem (RULE-cloud-04). Uma lista sem `catalog` não é uma configuração enxuta, é
# uma instalação sem jeito de instalar nada.
case "$CHANNELS" in
  ''|'catalog'|'catalog,repository') ;;
  *) echo "[install] --channels must be 'catalog' or 'catalog,repository' (got: $CHANNELS)" >&2; exit 2 ;;
esac

if [[ -n "$EDGE_TARGET" ]] && ! [[ "$EDGE_TARGET" =~ ^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$ ]]; then
  echo "[install] --edge-target must be a hostname (got: $EDGE_TARGET)" >&2
  exit 2
fi

# Uma sonda autenticada por um token curto é uma sonda aberta com passos extras.
if [[ -n "$PROBE_TOKEN" ]] && (( ${#PROBE_TOKEN} < 32 )); then
  echo "[install] --probe-token must have at least 32 characters" >&2
  exit 2
fi

# AC-gic-32: o endereço do gateway atravessa a internet levando a credencial
# de cada app, então só `https://` — e só a origem, sem caminho: é ela que o
# aioson.com põe na prova de posse como destinatário.
AI_GATEWAY_URL="${AI_GATEWAY_URL:-$DEFAULT_AI_GATEWAY_URL}"
if [[ -n "$AI_GATEWAY_URL" ]] && ! [[ "$AI_GATEWAY_URL" =~ ^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?/?$ ]]; then
  echo "[install] --ai-gateway-url must be an https:// origin such as https://ia.aioson.com (got: $AI_GATEWAY_URL)" >&2
  exit 2
fi
AI_GATEWAY_URL="${AI_GATEWAY_URL%/}"

# O token viaja num corpo JSON montado por concatenação mais adiante. Em vez de
# escapar, recusamos o que não é um token: os formatos que o aioson.com emite
# (base64url, base64, hex, JWT) cabem todos aqui.
if [[ -n "$PROVISION_TOKEN" ]] && ! [[ "$PROVISION_TOKEN" =~ ^[A-Za-z0-9._~:+/=-]+$ ]]; then
  echo "[install] --provision-token has characters outside the expected token alphabet" >&2
  exit 2
fi

# ---------- helpers ----------
log()  { printf '[install] %s\n' "$*"; }
warn() { printf '[install] WARN: %s\n' "$*" >&2; }
fail() { printf '[install] ERROR: %s\n' "$*" >&2; exit 1; }

need_root() {
  if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
    fail "must run as root: sudo bash $0 $*"
  fi
}

have() { command -v "$1" >/dev/null 2>&1; }

apt_install() {
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "$@"
}

# ---------- steps ----------

ensure_apt_basics() {
  if [[ "$SKIP_DEPS" == "1" ]]; then return; fi
  log "apt-get update + base packages"
  apt-get update -qq
  apt_install ca-certificates curl gnupg git build-essential openssl util-linux acl
}

ensure_node() {
  if have node; then
    log "node already installed: $(node --version)"
    return
  fi
  if [[ "$SKIP_DEPS" == "1" ]]; then
    fail "--skip-deps set but node is missing"
  fi
  log "installing Node 22 LTS via NodeSource"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt_install nodejs
}

ensure_pnpm() {
  if have pnpm; then
    log "pnpm already installed: $(pnpm --version)"
    return
  fi
  log "installing pnpm@9 globally via npm"
  npm install -g pnpm@9
}

# Major do PM2 que este release usa. Declarada no stack do projeto ("PM2 5+")
# e exercitada pelos testes do Pm2AppWrapper.
#
# O pin nao e preferencia: `npm install -g pm2` sem versao traz a 7.x num VPS
# novo, e trocar de major SUBSTITUI o daemon. O daemon novo sobe com a lista de
# processos VAZIA — observado nesta sessao: o app instalado sumiu do `pm2 list`,
# o banco seguiu dizendo `running`, o Caddy seguiu roteando, e o subdominio
# passou a devolver 502 sem ninguem ter derrubado nada.
PM2_MAJOR="5"

ensure_pm2() {
  if have pm2; then
    local installed
    installed="$(pm2 --version 2>/dev/null | tail -1)"
    if [[ "${installed%%.*}" == "$PM2_MAJOR" ]]; then
      log "pm2 already installed: $installed"
    else
      # Nao corrigimos sozinhos: trocar a major aqui derrubaria os apps que
      # estao no ar agora, que e exatamente o dano que o pin evita. Migrar e
      # ato deliberado; a restauracao usa apenas os perfis protegidos.
      warn "pm2 $installed is installed but this release targets PM2 ${PM2_MAJOR}.x"
      warn "  keeping it; switching majors replaces the daemon and empties the process list"
      warn "  after a deliberate PM2 upgrade, use the Play isolation --status/--resume commands; never replay a legacy dump"
    fi
  else
    if [[ "$SKIP_DEPS" == "1" ]]; then fail "--skip-deps set but pm2 is missing"; fi
    log "installing pm2@${PM2_MAJOR} + pm2-logrotate globally"
    npm install -g "pm2@${PM2_MAJOR}"
  fi
  # pm2-logrotate is a PM2 module (per-install, not npm-global). Idempotent.
  pm2 install pm2-logrotate >/dev/null 2>&1 || true
  pm2 set pm2-logrotate:max_size 100M       >/dev/null
  pm2 set pm2-logrotate:retain 7            >/dev/null
  pm2 set pm2-logrotate:compress true       >/dev/null
}

ensure_database() {
  if [[ "$SKIP_DEPS" == "1" ]]; then
    log "--skip-deps: assuming $DB server already running"
    return
  fi
  # The server decides, not the client: `mariadb` and `psql` are client
  # binaries, and a VPS can have them without the server (ensure_db_clients
  # installs both clients; the dev-vps image ships them).
  case "$DB" in
    mariadb)
      if ! have mariadbd && ! have mysqld; then
        log "installing MariaDB 10.11 server"
        apt_install mariadb-server mariadb-client
      fi
      systemctl enable --now mariadb
      ;;
    postgres)
      if ! package_installed postgresql; then
        log "installing PostgreSQL 15"
        apt_install postgresql postgresql-client
      fi
      systemctl enable --now postgresql
      ;;
  esac
}

package_installed() {
  dpkg-query -W -f='${Status}' "$1" 2>/dev/null | grep -q 'install ok installed'
}

# bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08): the dump before a removal and
# "Baixar dump" use the engines' own tools — `mysqldump` and `pg_dump` — on
# whichever engine the panel runs, so both clients are always there.
ensure_db_clients() {
  if [[ "$SKIP_DEPS" == "1" ]]; then
    return
  fi
  local missing=()
  have mysqldump || missing+=(mariadb-client)
  have pg_dump || missing+=(postgresql-client)
  if (( ${#missing[@]} > 0 )); then
    log "installing database clients for the dumps: ${missing[*]}"
    apt_install "${missing[@]}"
  fi
}

ensure_user() {
  if id -u "$USER_NAME" >/dev/null 2>&1; then
    log "user $USER_NAME exists"
    return
  fi
  log "creating system user $USER_NAME"
  useradd --system --create-home --shell /usr/sbin/nologin --home-dir "$ROOT" "$USER_NAME"
}

ensure_caddy_user() {
  if id -u caddy >/dev/null 2>&1; then
    log "user caddy exists"
    return
  fi
  log "creating system user caddy"
  useradd --system --no-create-home --shell /usr/sbin/nologin caddy
}

# AC-CP-13: detect listeners on 80/443 BEFORE installing Caddy so the
# operator gets an actionable message instead of Caddy failing to bind
# mid-install. Uses `ss` (iproute2) which Ubuntu/Debian ship by default.
check_port_conflicts() {
  if [[ "$SKIP_CADDY" == "1" ]]; then
    log "--skip-caddy: skipping port 80/443 conflict check"
    return
  fi
  if ! have ss; then
    warn "ss(1) not available — cannot check port 80/443 conflicts; proceeding"
    return
  fi
  log "checking for processes already bound to :80 / :443"
  local conflicts
  conflicts="$(ss -tlnpH 'sport = :80 or sport = :443' 2>/dev/null || true)"

  # Reinstalar por cima de uma instalacao que ja funciona e caminho suportado
  # (upgrade, ou retomada apos falha parcial). Nesse caso quem ocupa :80/:443
  # e o Caddy que este mesmo script subiu, e ele nao e conflito de terceiro.
  # Filtramos pelo MainPID da unit em vez do nome do processo para nao
  # engolir por acaso um outro caddy que o operador tenha de pe.
  local own_pid=''
  if systemctl is-active --quiet caddy.service 2>/dev/null; then
    own_pid="$(systemctl show -p MainPID --value caddy.service 2>/dev/null || true)"
  fi
  if [[ -n "$own_pid" && "$own_pid" != "0" ]]; then
    conflicts="$(printf '%s\n' "$conflicts" | grep -v "pid=${own_pid}," || true)"
    conflicts="$(printf '%s\n' "$conflicts" | sed '/^[[:space:]]*$/d')"
  fi

  if [[ -n "$conflicts" ]]; then
    printf '[install] ERROR: another process is listening on :80 and/or :443\n' >&2
    printf '%s\n' "$conflicts" >&2
    printf '\n' >&2
    printf '[install]   Stop the conflicting service before re-running:\n' >&2
    printf '[install]     systemctl stop apache2     # if it is Apache\n' >&2
    printf '[install]     systemctl stop nginx       # if it is nginx\n' >&2
    printf '[install]   Or rerun with --skip-caddy if you intend to front Play Online\n' >&2
    printf '[install]   with a custom reverse proxy (panel-only mode; HTTPS bind features disabled).\n' >&2
    exit 1
  fi
  log "✔ ports 80/443 are free"
}

ensure_caddy_binary() {
  if [[ "$SKIP_CADDY" == "1" ]]; then
    log "--skip-caddy: skipping Caddy binary install"
    return
  fi
  if [[ -x /usr/local/bin/caddy ]]; then
    local existing
    existing="$(/usr/local/bin/caddy version 2>/dev/null | head -1 || true)"
    log "Caddy already present: ${existing:-unknown}"
    return
  fi

  if [[ -n "$CADDY_BINARY" ]]; then
    if [[ ! -f "$CADDY_BINARY" ]]; then
      fail "--caddy-binary path does not exist: $CADDY_BINARY"
    fi
    log "installing Caddy from local path: $CADDY_BINARY"
    install -m 0755 "$CADDY_BINARY" /usr/local/bin/caddy
    return
  fi

  local url="${CADDY_RELEASE_BASE_URL}/${CADDY_RELEASE}/caddy-linux-amd64"
  local sha_url="${url}.sha256"
  local tmp
  tmp="$(mktemp -d)"
  log "downloading Caddy from $url"
  if ! curl -fsSL "$url" -o "$tmp/caddy"; then
    rm -rf "$tmp"
    fail "could not download Caddy from $url — verify the release tag exists, or pass --caddy-binary <path> (see scripts/caddy-build/build.sh + docs/caddy-build.md)"
  fi
  if curl -fsSL "$sha_url" -o "$tmp/caddy.sha256"; then
    log "verifying sha256"
    ( cd "$tmp" && sha256sum -c caddy.sha256 ) || {
      rm -rf "$tmp"
      fail "Caddy sha256 mismatch — refusing to install"
    }
  else
    warn "sha256 checksum not found at $sha_url — proceeding without integrity verification"
  fi
  install -m 0755 "$tmp/caddy" /usr/local/bin/caddy
  rm -rf "$tmp"
  log "✔ Caddy installed: $(/usr/local/bin/caddy version | head -1)"
}

ensure_caddy_config() {
  if [[ "$SKIP_CADDY" == "1" ]]; then return; fi
  # Shutdown writes autosave. Stop before replacing either admin address.
  systemctl stop caddy.service 2>/dev/null || true
  # O stub não pode carregar chave de documentação: o parser JSON do Caddy é
  # estrito e aborta o boot inteiro com `unknown field "..."`. O que aquele
  # arquivo faz está documentado no cabeçalho de scripts/systemd/caddy.service.
  log "writing Caddy stub config + data dirs"
  node "$SRC/scripts/app-runtime/upgrade.cjs" protect-caddy --root "$ROOT" --service-user "$USER_NAME"
  if [[ -f /etc/caddy/caddy.json ]]; then
    log "/etc/caddy/caddy.json already exists — preserving"
  else
    install -m 0640 -o caddy -g "$USER_NAME" \
      "$SRC/scripts/caddy.json.stub" /etc/caddy/caddy.json
  fi
  install -d -m 0751 -o root -g root /run/aioson
  install -d -m 2750 -o caddy -g "$USER_NAME" /run/aioson/caddy
  printf 'd /run/aioson 0751 root root -\nd /run/aioson/caddy 2750 caddy %s -\n' "$USER_NAME" > /etc/tmpfiles.d/aioson-app-runtime.conf
  # --resume reads autosave before the stub. Both must retain the same boundary.
  node - /etc/caddy/caddy.json /var/lib/caddy/.config/caddy/autosave.json <<'NODE'
const fs = require('node:fs');
for (const file of process.argv.slice(2)) {
  if (!fs.existsSync(file)) continue;
  if (!fs.lstatSync(file).isFile()) throw new Error('unsafe Caddy config');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  config.admin = { ...config.admin, listen: 'unix//run/aioson/caddy/admin.sock|0660' };
  fs.writeFileSync(file, JSON.stringify(config));
}
NODE
}

install_caddy_systemd() {
  if [[ "$SKIP_CADDY" == "1" ]]; then return; fi
  log "installing caddy.service"
  install -m 0644 "$SRC/scripts/systemd/caddy.service" /etc/systemd/system/
  sed -i -e "s|^SupplementaryGroups=aioson$|SupplementaryGroups=$USER_NAME|" -e "s|-g aioson |-g $USER_NAME |" /etc/systemd/system/caddy.service
  systemctl daemon-reload
  systemctl enable caddy.service
  systemctl restart caddy.service
}

clear_isolation_barrier() {
  local scope dropin
  sync -f "/etc/systemd/system/${1}.service"
  for scope in /run /etc; do
    dropin="$scope/systemd/system/${1}.service.d/90-aioson-isolation.conf"
    if [[ -f "$dropin" && ! -L "$dropin" && "$(stat -c %u "$dropin")" == 0 ]]; then
      rm -- "$dropin"
      sync -f "$(dirname "$dropin")"
    fi
  done
}

install_app_runtime() {
  log "installing the isolated app runtime"
  command -v setpriv >/dev/null || fail 'util-linux setpriv is required for app isolation'
  install -d -m 0755 -o root -g root /usr/local/lib/aioson/app-runtime
  install -m 0644 -o root -g root "$SRC"/scripts/app-runtime/*.cjs /usr/local/lib/aioson/app-runtime/
  node /usr/local/lib/aioson/app-runtime/broker.cjs --initialize --root "$ROOT" --source "$SRC" --service-user "$USER_NAME"
  install -m 0644 "$SRC/scripts/systemd/aioson-app-runtime.service" /etc/systemd/system/
  sed -i "s|/opt/aioson/play-online|$ROOT|g" /etc/systemd/system/aioson-app-runtime.service
  upsert_env_var CADDY_ADMIN_URL "$CADDY_ADMIN_URL"
  clear_isolation_barrier aioson-app-runtime
  clear_isolation_barrier aioson-play-online
  clear_isolation_barrier aioson-play-online-resurrect
  systemctl daemon-reload
  systemctl enable aioson-app-runtime.service
  systemctl restart aioson-app-runtime.service
}

ensure_filesystem() {
  log "creating filesystem layout at $ROOT and $SRC"
  mkdir -p "$ROOT" "$ROOT/apps" "$ROOT/ecosystem" "$ROOT/logs" "$ROOT/tarballs" "$ROOT/locks"
  mkdir -p "$SRC"
  mkdir -p /var/log/aioson-play-online
  chown -R "$USER_NAME:$USER_NAME" "$SRC" /var/log/aioson-play-online
  for directory in ecosystem logs tarballs locks; do
    install -d -m 0700 -o "$USER_NAME" -g "$USER_NAME" "$ROOT/$directory"
  done
  # bancos-gerenciados (RULE-bgr-08): the dumps are readable by the service user only.
  mkdir -p "$ROOT/dumps"
  chown "$USER_NAME:$USER_NAME" "$ROOT/dumps"
  chmod 0700 "$ROOT/dumps"
  # The port-allocator looks here by default — same directory used by tests.
  install -d -m 1777 /var/lock || true
}

clone_or_update_source() {
  if [[ "${ISOLATION_SOURCE_STAGED:-0}" == "1" ]]; then return; fi
  if [[ -d "$SRC/.git" ]]; then
    log "updating existing source tree at $SRC (ref=$RELEASE)"
    sudo -u "$USER_NAME" git -C "$SRC" fetch --all --tags --quiet
    sudo -u "$USER_NAME" git -C "$SRC" checkout --quiet "$RELEASE"
    # On a branch: pull. On a detached tag/sha: skip.
    if sudo -u "$USER_NAME" git -C "$SRC" symbolic-ref --quiet HEAD >/dev/null; then
      sudo -u "$USER_NAME" git -C "$SRC" pull --ff-only --quiet
    fi
  else
    log "cloning $REPO_URL@$RELEASE into $SRC"
    sudo -u "$USER_NAME" git clone --quiet --branch "$RELEASE" "$REPO_URL" "$SRC"
  fi
}

# New code is fetched outside the legacy user's writable tree. Busy admission
# returns before filesystem ownership, dependency upgrades or service changes.
admit_legacy_upgrade() {
  [[ -f "$ROOT/.env" ]] || return
  [[ -d "$ROOT/apps" ]] || return
  command -v node >/dev/null || fail 'install Node before the first isolated upgrade'
  command -v setpriv >/dev/null || fail 'install util-linux before the first isolated upgrade'
  local parent stage backup
  parent="$(dirname "$SRC")"
  [[ "$(stat -c %u "$parent")" == 0 ]] || fail 'source parent must be root-owned for upgrade admission'
  [[ $(( 8#$(stat -c %a "$parent") & 0022 )) == 0 ]] || fail 'source parent must not be group/other writable'
  stage="$(mktemp -d "$parent/.aioson-new-source.XXXXXXXX")"
  chmod 0700 "$stage"
  env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/root GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    git -c core.hooksPath=/dev/null clone --quiet --no-hardlinks --branch "$RELEASE" "$REPO_URL" "$stage"
  if ! node "$stage/scripts/app-runtime/upgrade.cjs" native --root "$ROOT" --source "$stage" --service-user "$USER_NAME"; then
    fail "upgrade admission pending; legacy state preserved. New source: $stage; root journal: /var/lib/aioson-app-runtime"
  fi
  backup="$parent/.aioson-legacy-source.$(date +%s)"
  if [[ -e "$SRC" ]]; then mv -- "$SRC" "$backup"; chown root:root "$backup"; chmod 0700 "$backup"; fi
  mv -- "$stage" "$SRC"
  ISOLATION_SOURCE_STAGED=1
}

# `output: 'standalone'` do Next produz um server.js que serve apenas o que está
# ao lado dele. `.next/static` e `public/` continuam fora do bundle, e o Next
# documenta essa cópia como passo do deploy — não como algo que o build faça.
#
# Sem ela, painel e portal respondem 404 em todo `/_next/static/*`: o operador
# recebe a interface sem estilo nenhum e conclui que a instalação falhou.
copy_next_standalone_assets() {
  local app="$1"
  local base="$SRC/apps/$app"
  local standalone="$base/.next/standalone/apps/$app"

  if [[ ! -d "$standalone" ]]; then
    warn "$app: standalone bundle not found at $standalone — skipping asset copy"
    return
  fi

  if [[ -d "$base/.next/static" ]]; then
    rm -rf "$standalone/.next/static"
    cp -r "$base/.next/static" "$standalone/.next/static"
  fi
  if [[ -d "$base/public" ]]; then
    rm -rf "$standalone/public"
    cp -r "$base/public" "$standalone/public"
  fi
  chown -R "$USER_NAME:$USER_NAME" "$standalone"
  log "  $app: static assets copied into the standalone bundle"
}

as_platform_user() {
  install -d -m 0700 -o "$USER_NAME" -g "$USER_NAME" "$ROOT/.platform-home"
  sudo -u "$USER_NAME" env -i HOME="$ROOT/.platform-home" PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 DATABASE_URL="$DB_URL" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null CIRCLE_NODE_TOTAL=2 NODE_OPTIONS=--max-old-space-size=1536 "$@"
}

build_source() {
  log "pnpm install + build (workspace-wide)"
  as_platform_user bash --noprofile --norc -c "cd '$SRC' && pnpm install --frozen-lockfile --silent"
  # the client follows the panel's own engine: schema.prisma is MySQL
  local generate=prisma:generate
  [[ "$DB" == "postgres" ]] && generate=prisma:generate:postgres
  as_platform_user bash --noprofile --norc -c "cd '$SRC' && pnpm --filter @aioson-play-online/core $generate"
  # `pnpm build` is workspace-wide and the hosting app compiles against its own
  # generated client — the same step docker/release/Dockerfile runs.
  as_platform_user bash --noprofile --norc -c "cd '$SRC' && pnpm --filter @aioson-play-online/hosting prisma:generate"
  as_platform_user bash --noprofile --norc -c "cd '$SRC' && pnpm build"
  copy_next_standalone_assets panel
  copy_next_standalone_assets portal
}

# bancos-gerenciados (BR-bgr-21, AC-bgr-29): on a Play whose own database is
# PostgreSQL, the role the core connects with creates each app's role and
# database (CREATEDB CREATEROLE, never superuser). Every run, so a Play
# installed before this version gets it by running install.sh again.
ensure_postgres_app_privileges() {
  [[ "$DB" == "postgres" ]] || return 0
  log "granting CREATEDB CREATEROLE to the PostgreSQL role aioson (app databases)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q -c "ALTER ROLE aioson CREATEDB CREATEROLE"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q -c "GRANT pg_read_all_stats TO aioson"
}

ensure_database_role() {
  # Generate a random password ONCE and persist it in the .env (so re-runs
  # against an existing user can re-use the value). When .env already has a
  # DATABASE_URL we trust it.
  if [[ -f "$ROOT/.env" ]] && grep -q '^DATABASE_URL=' "$ROOT/.env"; then
    log ".env already has DATABASE_URL — skipping DB user creation"
    DB_URL="$(awk -F= '/^DATABASE_URL=/{print substr($0, index($0,$2))}' "$ROOT/.env" | tr -d '"')"
    return
  fi
  local pwd
  pwd="$(openssl rand -base64 24 | tr -d '/+=' | head -c 24)"
  case "$DB" in
    mariadb)
      log "creating MariaDB database + user (aioson_play_online / aioson)"
      mariadb <<SQL
CREATE DATABASE IF NOT EXISTS aioson_play_online CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'aioson'@'localhost' IDENTIFIED BY '${pwd}';
ALTER USER 'aioson'@'localhost' IDENTIFIED BY '${pwd}';
GRANT ALL PRIVILEGES ON *.* TO 'aioson'@'localhost' WITH GRANT OPTION;
FLUSH PRIVILEGES;
SQL
      DB_URL="mysql://aioson:${pwd}@127.0.0.1:3306/aioson_play_online"
      ;;
    postgres)
      log "creating PostgreSQL database + user (aioson_play_online / aioson)"
      sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aioson') THEN
    CREATE ROLE aioson WITH LOGIN PASSWORD '${pwd}';
  ELSE
    ALTER ROLE aioson WITH PASSWORD '${pwd}';
  END IF;
END
\$\$;
SQL
      # \gexec runs from psql's input only, never inside -c
      sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
SELECT 'CREATE DATABASE aioson_play_online OWNER aioson' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'aioson_play_online')\gexec
SQL
      DB_URL="postgresql://aioson:${pwd}@127.0.0.1:5432/aioson_play_online"
      ;;
  esac
}

write_env() {
  local secret
  local caddy_url="$CADDY_ADMIN_URL"
  local caddy_state="$CADDY_STATE_DIR"
  if [[ "$SKIP_CADDY" == "1" ]]; then
    caddy_url=""
    caddy_state=""
  fi
  if [[ -f "$ROOT/.env" ]] && grep -q '^INTERNAL_API_SECRET=' "$ROOT/.env"; then
    log "preserving existing INTERNAL_API_SECRET in $ROOT/.env"
    # Backfill CADDY_ADMIN_URL if older .env lacks it (slice 23 upgrade path).
    if ! grep -q '^CADDY_ADMIN_URL=' "$ROOT/.env"; then
      printf 'CADDY_ADMIN_URL=%s\n' "$caddy_url" >> "$ROOT/.env"
      log "backfilled CADDY_ADMIN_URL=$caddy_url into existing .env"
    fi
    # Backfill CADDY_STATE_DIR (C-02 slice 26 upgrade path).
    if ! grep -q '^CADDY_STATE_DIR=' "$ROOT/.env"; then
      printf 'CADDY_STATE_DIR=%s\n' "$caddy_state" >> "$ROOT/.env"
      log "backfilled CADDY_STATE_DIR=$caddy_state into existing .env"
    fi
    # As chaves do OAuth do GitHub entram vazias para o operador ter onde
    # colar. O painel manda editar "o .env do Play Online"; sem isto ele abre o
    # arquivo e não acha nem a chave comentada.
    if ! grep -q '^GITHUB_CLIENT_ID=' "$ROOT/.env"; then
      printf '\n# Canal Repositório (GitHub) — crie um OAuth App em\n' >> "$ROOT/.env"
      printf '# https://github.com/settings/developers e cole aqui.\n' >> "$ROOT/.env"
      printf 'GITHUB_CLIENT_ID=\n' >> "$ROOT/.env"
      printf 'GITHUB_CLIENT_SECRET=\n' >> "$ROOT/.env"
      log "backfilled empty GITHUB_CLIENT_ID/SECRET into existing .env"
    fi
    return
  fi
  log "generating INTERNAL_API_SECRET + writing $ROOT/.env"
  secret="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))")"
  # Write with mode 0600 owned by the aioson user.
  install -o "$USER_NAME" -g "$USER_NAME" -m 0600 /dev/null "$ROOT/.env"
  cat > "$ROOT/.env" <<EOF
# Generated by install.sh — see scripts/.env.example for the schema.
INTERNAL_API_SECRET=${secret}
DATABASE_URL=${DB_URL}
DATABASE_PROVIDER=${DB}
AIOSON_PLAY_ONLINE_ROOT=${ROOT}
INTERNAL_API_PORT=${PORT}
CADDY_ADMIN_URL=${caddy_url}
CADDY_STATE_DIR=${caddy_state}
LOG_LEVEL=info

# Canal Repositório (GitHub). Não dá para gerar aqui: cada instalação precisa
# do próprio OAuth App, porque a callback URL é por domínio. Crie em
# https://github.com/settings/developers e cole abaixo; o painel mostra a
# callback pronta na tela Repositório. Depois de preencher:
#   systemctl restart aioson-panel
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
EOF
  chown "$USER_NAME:$USER_NAME" "$ROOT/.env"
  chmod 0600 "$ROOT/.env"
}

# Escreve `chave=valor` no .env da instalação: substitui a linha quando ela já
# existe, anexa quando não.
#
# Os backfills acima só anexam, e para uma chave que nunca muda isso basta.
# `PLAY_RELEASE_VERSION` muda: re-rodar o instalador é o caminho de upgrade
# documentado, e um append deixaria a versão presa na da instalação original —
# a sonda de saúde passaria a mentir sobre o que está no ar (AC-cloud-14).
upsert_env_var() {
  local key="$1" value="$2" file="$ROOT/.env" escaped
  [[ -f "$file" ]] || return 0
  if grep -q "^${key}=" "$file"; then
    escaped="$(printf '%s' "$value" | sed -e 's/[\\&|]/\\&/g')"
    sed -i "s|^${key}=.*|${key}=${escaped}|" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >> "$file"
  fi
  # `sed -i` troca o arquivo por um novo; sem isto o .env volta a ser do root.
  chown "$USER_NAME:$USER_NAME" "$file"
  chmod 0600 "$file"
}

# IF-cloud-07 no .env da instalação. Roda depois de `write_env` e antes de
# qualquer serviço subir, porque painel e core leem estas variáveis pelo
# `EnvironmentFile`.
#
# Só a versão da release é escrita sempre. As outras três entram apenas quando
# a flag correspondente veio: ausência é o comportamento de hoje, e escrever
# `PLAY_CHANNELS=` vazio num re-run apagaria a configuração de quem já instalou
# com um canal só.
write_cloud_env() {
  upsert_env_var PLAY_RELEASE_VERSION "$RELEASE"
  if [[ -n "$CHANNELS" ]]; then
    upsert_env_var PLAY_CHANNELS "$CHANNELS"
    log "PLAY_CHANNELS=$CHANNELS"
  fi
  if [[ -n "$EDGE_TARGET" ]]; then
    upsert_env_var PLAY_EDGE_TARGET "$EDGE_TARGET"
    log "PLAY_EDGE_TARGET=$EDGE_TARGET"
  fi
  # O valor não vai para o log — só o fato de existir.
  if [[ -n "$PROBE_TOKEN" ]]; then
    upsert_env_var PLAY_PROBE_TOKEN "$PROBE_TOKEN"
    log "PLAY_PROBE_TOKEN written — /api/health probe enabled"
  fi
  # gateway-ia-central: o endereço sozinho, sem token de tenant, é o que põe o
  # core no modo VPS — a credencial de cada app sai de uma prova de posse que o
  # painel pede ao aioson.com com a sessão do dono.
  if [[ -n "$AI_GATEWAY_URL" ]]; then
    upsert_env_var PLAY_AI_GATEWAY_URL "$AI_GATEWAY_URL"
    log "PLAY_AI_GATEWAY_URL=$AI_GATEWAY_URL"
  fi
}

run_migrations() {
  log "applying Prisma migrations against $DB"
  local script
  case "$DB" in
    mariadb)  script="prisma:migrate:deploy:mysql"    ;;
    postgres) script="prisma:migrate:deploy:postgres" ;;
  esac
  as_platform_user bash --noprofile --norc -c \
    "cd '$SRC/apps/core' && pnpm $script"
}

install_systemd_units() {
  log "installing systemd units"
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online.service"           /etc/systemd/system/
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online-resurrect.service" /etc/systemd/system/

  # Re-point default paths if operator overrode --root / --src.
  if [[ "$ROOT" != "/opt/aioson/play-online" ]] || [[ "$SRC" != "/opt/aioson/play-online-src" ]]; then
    sed -i \
      -e "s|/opt/aioson/play-online-src|$SRC|g" \
      -e "s|/opt/aioson/play-online|$ROOT|g" \
      /etc/systemd/system/aioson-play-online.service \
      /etc/systemd/system/aioson-play-online-resurrect.service
  fi
  if [[ "$USER_NAME" != "aioson" ]]; then
    sed -i \
      -e "s|^User=aioson|User=$USER_NAME|" \
      -e "s|^Group=aioson|Group=$USER_NAME|" \
      /etc/systemd/system/aioson-play-online.service \
      /etc/systemd/system/aioson-play-online-resurrect.service
  fi

  systemctl daemon-reload
}

# CAP-pv-heartbeat (AC-pv-01, AC-pv-02). O marca-passo é um timer do systemd que
# chama `play-online heartbeat --source system` a cada minuto; é ele que faz o
# trabalho de fundo andar. Sem o timer ativo o Play fica parado em silêncio, então
# a instalação para aqui com o comando de reparo em vez de seguir sem ele.
# `install` sobrescreve e `enable` é idempotente: re-rodar não duplica a entrada.
systemd_quote() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  printf '"%s"' "$value"
}

heartbeat_repair_command() {
  local install_script
  printf -v install_script '%q' "$SRC/scripts/install.sh"
  local cmd="sudo bash $install_script --repair-heartbeat"
  [[ "$ROOT" == "/opt/aioson/play-online" ]]    || printf -v cmd '%s --root %q' "$cmd" "$ROOT"
  [[ "$SRC" == "/opt/aioson/play-online-src" ]] || printf -v cmd '%s --src %q' "$cmd" "$SRC"
  [[ "$USER_NAME" == "aioson" ]]               || printf -v cmd '%s --user %q' "$cmd" "$USER_NAME"
  printf '%s' "$cmd"
}

install_heartbeat_timer() {
  log "installing heartbeat timer (every minute)"
  local timer="/etc/systemd/system/aioson-play-online-heartbeat.timer"
  local service="/etc/systemd/system/aioson-play-online-heartbeat.service"
  local unit
  local systemd_root systemd_env systemd_exec
  systemd_root="$(systemd_quote "$ROOT")"
  systemd_env="$(systemd_quote "$ROOT/.env")"
  systemd_exec="$(systemd_quote "$SRC/apps/core/dist/cli/index.js")"
  for unit in aioson-play-online-heartbeat.timer aioson-play-online-heartbeat.service; do
    [[ -f "$SRC/scripts/systemd/$unit" ]]       || fail "heartbeat unit $SRC/scripts/systemd/$unit not found — update the source tree, then run: $(heartbeat_repair_command)"
  done
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online-heartbeat.timer"   "$timer"
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online-heartbeat.service" "$service"

  if [[ "$ROOT" != "/opt/aioson/play-online" ]] || [[ "$SRC" != "/opt/aioson/play-online-src" ]]; then
    sed -i \
      -e "s|^WorkingDirectory=/opt/aioson/play-online$|WorkingDirectory=$systemd_root|" \
      -e "s|^EnvironmentFile=/opt/aioson/play-online/\\.env$|EnvironmentFile=$systemd_env|" \
      -e "s|^ExecStart=/usr/bin/node /opt/aioson/play-online-src/apps/core/dist/cli/index\\.js heartbeat --source system$|ExecStart=/usr/bin/node $systemd_exec heartbeat --source system|" \
      "$service"
  fi
  if [[ "$USER_NAME" != "aioson" ]]; then
    sed -i       -e "s|^User=aioson|User=$USER_NAME|"       -e "s|^Group=aioson|Group=$USER_NAME|"       "$service"
  fi

  clear_isolation_barrier aioson-play-online-heartbeat
  systemctl daemon-reload     || fail "systemctl daemon-reload failed — the heartbeat is not scheduled. Fix systemd, then run: $(heartbeat_repair_command)"
  systemctl enable --now aioson-play-online-heartbeat.timer     || fail "could not enable aioson-play-online-heartbeat.timer — the heartbeat is not scheduled. Run: $(heartbeat_repair_command)"
  systemctl is-active --quiet aioson-play-online-heartbeat.timer     || fail "aioson-play-online-heartbeat.timer is not active — background work will not run. Check 'systemctl status aioson-play-online-heartbeat.timer', then run: $(heartbeat_repair_command)"
  log "✔ heartbeat timer active (systemctl list-timers aioson-play-online-heartbeat.timer)"
}

# `enable --now` não reinicia um serviço que já está de pé. Re-rodar o
# instalador é o caminho de upgrade, então core, Auth, painel e portal ficavam
# no processo antigo depois do build novo — e o painel servia HTML que pede
# chunks de `/_next/static` que o build apagou. Restart também sobe o que
# estava parado, então serve à primeira instalação igual.
enable_and_restart() {
  systemctl enable "$1"
  systemctl restart "$1"
}

enable_services() {
  log "enabling + starting services"
  systemctl enable --now aioson-play-online-resurrect.service
  enable_and_restart aioson-play-online.service
}

smoke() {
  log "smoke check (/health on 127.0.0.1:$PORT)"
  local i
  for i in 1 2 3 4 5 6 7 8; do
    if curl -fsSL "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
      log "✔ API responded"
      return
    fi
    sleep 1
  done
  warn "API did not answer /health within 8s — check 'journalctl -u aioson-play-online.service'"
}

# ---------- aioson-auth (Phase 8 — built-in auth service) ----------

clone_or_update_auth() {
  local parent stage backup
  [[ ! -L "$AUTH_SRC" ]] || fail 'Auth source must not be a symlink'
  AUTH_SRC="$(realpath -m -- "$AUTH_SRC")"
  [[ "$AUTH_SRC" != / && "$AUTH_SRC" != "$ROOT" && "$AUTH_SRC" != "$SRC" ]] || fail 'unsafe Auth source path'
  case "$ROOT/" in "$AUTH_SRC/"*) fail 'Auth source must not contain the runtime';; esac
  case "$SRC/" in "$AUTH_SRC/"*) fail 'Auth source must not contain the platform source';; esac
  case "$AUTH_SRC/" in "$ROOT/"*|"$SRC/"*) fail 'Auth source must be separate from runtime and platform source';; esac
  parent="$(dirname "$AUTH_SRC")"
  [[ "$(stat -c %u "$parent")" == 0 ]] || fail 'Auth source parent must be root-owned'
  [[ $(( 8#$(stat -c %a "$parent") & 0022 )) == 0 ]] || fail 'Auth source parent must not be writable by other users'
  stage="$(mktemp -d "$parent/.aioson-new-auth.XXXXXXXX")"
  env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/root GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    git -c core.hooksPath=/dev/null clone --quiet --no-hardlinks --depth 1 "$AUTH_REPO" "$stage"
  if [[ -f "$AUTH_SRC/.env" || -L "$AUTH_SRC/.env" ]]; then
    node /usr/local/lib/aioson/app-runtime/upgrade.cjs copy-platform-env "$AUTH_SRC/.env" "$stage/.env" "$USER_NAME"
  fi
  if [[ -e "$AUTH_SRC" ]]; then
    backup="$parent/.aioson-legacy-auth.$(date +%s)"
    mv -- "$AUTH_SRC" "$backup"
    chown root:root "$backup"
    chmod 0700 "$backup"
  fi
  mv -- "$stage" "$AUTH_SRC"
  chown -R "$USER_NAME:$USER_NAME" "$AUTH_SRC"
  chmod -R o-w "$AUTH_SRC"
}

build_auth() {
  log "building aioson-auth"
  as_platform_user bash --noprofile --norc -c "cd '$AUTH_SRC' && npm ci --silent && npm run build 2>/dev/null || npm run build:server 2>/dev/null || true"
}

# O aioson-auth guarda contas, sessões e permissões dos apps publicados. Isso
# é dado de servidor, não cache de desktop: num VPS ele fica no mesmo motor que
# o resto da instalação já usa (MariaDB ou Postgres), não num arquivo SQLite.
# O serviço suporta os três providers por ADR-F-01 (`DATABASE_PROVIDER` +
# `prisma/fragments/<provider>-overrides.prisma`); aqui só escolhemos o que
# combina com o VPS.
#
# As credenciais são as mesmas do banco do painel — `ensure_database_role` cria
# o usuário `aioson` com privilégio global —, e só o nome do banco muda. Um
# segundo par de credenciais não separaria nada: os dois bancos vivem no mesmo
# servidor, sob o mesmo usuário de sistema.
ensure_auth_database() {
  case "$DB" in
    mariadb)
      log "creating MariaDB database aioson_auth"
      mariadb -e "CREATE DATABASE IF NOT EXISTS aioson_auth CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
      ;;
    postgres)
      log "creating PostgreSQL database aioson_auth"
      # \gexec runs from psql's input only, never inside -c
      sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
SELECT 'CREATE DATABASE aioson_auth OWNER aioson' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'aioson_auth')\gexec
SQL
      ;;
  esac
}

auth_database_provider() {
  case "$DB" in
    mariadb)  printf 'mysql'      ;;
    postgres) printf 'postgresql' ;;
  esac
}

# Uma instalação limpa do Auth não tem administrador nenhum (RULE-ase-01): o
# owner nasce de um token de uso único que só o dono vê, ou do primeiro Bearer
# válido dele vindo do painel. O que vai ao disco é o sha256 em hex minúsculo,
# que é exatamente o que `SetupAction.hashSetupToken` compara.
#
# Token e hash saem da mesma chamada do node de propósito: o valor cru nunca
# entra em argv nem no ambiente de um segundo processo, onde qualquer usuário
# do host poderia lê-lo enquanto o instalador roda.
generate_auth_setup_token() {
  local pair
  pair="$(node -e "
    const crypto = require('crypto');
    const token = crypto.randomBytes(32).toString('base64url');
    process.stdout.write(token + ' ' + crypto.createHash('sha256').update(token, 'utf8').digest('hex'));
  ")"
  AUTH_SETUP_TOKEN="${pair%% *}"
  AUTH_SETUP_TOKEN_HASH="${pair##* }"
}

# Upgrade de um host que já tinha o Auth: o .env é preservado, então as chaves
# do bootstrap entram uma a uma, como em `backfill_auth_env`. Sem isto o
# instalador só cumpriria RULE-ase-01 em instalação nova, e justamente os hosts
# que o upgrade precisa alcançar ficariam sem caminho de setup local.
backfill_auth_bootstrap_env() {
  if ! grep -q '^AUTH_MANAGED_BY=' "$AUTH_SRC/.env" 2>/dev/null; then
    log "backfilling AUTH_MANAGED_BY into aioson-auth .env"
    printf 'AUTH_MANAGED_BY=play\n' >> "$AUTH_SRC/.env"
  fi
  if ! grep -q '^AUTH_SETUP_TOKEN_HASH=' "$AUTH_SRC/.env" 2>/dev/null; then
    log "backfilling AUTH_SETUP_TOKEN_HASH into aioson-auth .env"
    generate_auth_setup_token
    printf 'AUTH_SETUP_TOKEN_HASH=%s\n' "$AUTH_SETUP_TOKEN_HASH" >> "$AUTH_SRC/.env"
  fi
}

write_auth_env() {
  if [[ -f "$AUTH_SRC/.env" ]] && grep -q '^JWT_SECRET=' "$AUTH_SRC/.env"; then
    log "aioson-auth .env already exists — preserving"
    backfill_auth_bootstrap_env
    return
  fi
  log "generating aioson-auth .env"
  local jwt_secret master_key
  jwt_secret="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")"
  # MASTER_KEY cifra segredos em repouso no aioson-auth (`lib/crypto.ts`), com
  # aes-256-gcm: a chave é lida como hex e precisa render 32 bytes exatos.
  # Sem ela o serviço nem sobe.
  master_key="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")"
  # ALLOWED_ORIGINS é comparado por igualdade exata
  # (`aioson-auth/src/lib/app-origin.ts:isOriginAllowedForRequest`). Um
  # `https://*.dominio` aqui nunca casa com origem nenhuma: o app instalado em
  # `slug.dominio` levava 403 `cors_origin_not_allowed` ao tentar autenticar, e
  # o padrão parecia certo lendo o arquivo.
  #
  # Origem de app não é configuração global: cada AppBinding tem
  # `allowed_origins_json`, gravado quando o vínculo do app é criado. Aqui
  # entram só as superfícies que existem antes de qualquer app: painel e portal.
  local allowed_origins=""
  if [[ -n "$PLAY_DOMAIN" ]]; then
    allowed_origins="https://play.${PLAY_DOMAIN},https://${PLAY_DOMAIN}"
  else
    allowed_origins="*"
  fi

  ensure_auth_database
  # Mesmo host, mesmo usuário, banco diferente: troca só o último segmento da
  # URL que `ensure_database_role` montou.
  local auth_db_url="${DB_URL%/*}/aioson_auth"

  # Duas chaves para o mesmo provider, de propósito: o script de build do schema
  # lê `DATABASE_PROVIDER` (`scripts/build-prisma-schema.ts`) e o registry de
  # runtime lê `AUTH_DATABASE_PROVIDER` (`services/database-provider-registry.ts`).
  # Divergir entre as duas geraria o schema de um provider e conectaria com o
  # outro.
  local auth_provider
  auth_provider="$(auth_database_provider)"

  # `AUTH_MANAGED_BY=play` diz ao Auth que quem administra é o painel: o
  # primeiro Bearer válido do dono — handoff ou criação de vínculo — completa o
  # setup sem senha local (RULE-ase-01). `local` é o outro modo, para quem roda
  # o Auth sozinho; o instalador nunca o escolhe.
  generate_auth_setup_token

  install -o "$USER_NAME" -g "$USER_NAME" -m 0600 /dev/null "$AUTH_SRC/.env"
  cat > "$AUTH_SRC/.env" <<EOF
PORT=${AUTH_PORT}
NODE_ENV=production
DATABASE_PROVIDER=${auth_provider}
AUTH_DATABASE_PROVIDER=${auth_provider}
DATABASE_URL=${auth_db_url}
JWT_SECRET=${jwt_secret}
MASTER_KEY=${master_key}
ALLOWED_ORIGINS=${allowed_origins}
AUTH_MANAGED_BY=play
AUTH_SETUP_TOKEN_HASH=${AUTH_SETUP_TOKEN_HASH}
EOF
  chown "$USER_NAME:$USER_NAME" "$AUTH_SRC/.env"
}

setup_auth_prisma() {
  log "running aioson-auth database setup"
  # `prisma/schema.prisma` do aioson-auth é gerado, não versionado: o
  # `db:build-schema` concatena o fragment do provider escolhido com o
  # template. Sem esse passo o Prisma CLI leria o schema do provider anterior
  # e apontaria para o banco errado.
  #
  # As migrations do repositório foram escritas contra SQLite, então
  # `migrate deploy` não vale num VPS MySQL/Postgres — `db push` aplica o
  # schema gerado direto, que é o caminho suportado enquanto não houver
  # migrations por provider.
  as_platform_user bash --noprofile --norc -c "
    cd '$AUTH_SRC' &&
    while IFS= read -r -d '' entry; do export \"\$entry\"; done < <(node /usr/local/lib/aioson/app-runtime/upgrade.cjs platform-env .env) &&
    npm run db:build-schema >/dev/null 2>&1 &&
    npx prisma generate >/dev/null 2>&1 &&
    { npx prisma migrate deploy >/dev/null 2>&1 || npx prisma db push --skip-generate >/dev/null 2>&1; }
  " || warn "aioson-auth database setup failed — check 'sudo -u $USER_NAME npx prisma db push' in $AUTH_SRC"
}

install_auth_systemd() {
  log "installing aioson-auth systemd unit"
  cat > /etc/systemd/system/aioson-auth.service <<EOF
[Unit]
Description=AIOSON Auth — centralized auth service
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$USER_NAME
Group=$USER_NAME
WorkingDirectory=$AUTH_SRC
EnvironmentFile=$AUTH_SRC/.env
Environment=HOME=$ROOT/.platform-home
ExecStart=$(which node) $AUTH_SRC/dist/server/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  clear_isolation_barrier aioson-auth
  systemctl daemon-reload
  enable_and_restart aioson-auth.service
}

# O painel reinicia o Auth pela página de Serviços, e o core roda como
# `$USER_NAME` sob `NoNewPrivileges=true` — ali o `sudo` não eleva nunca
# (QA-ASE-401), e o endurecimento fica (RULE-ase-14). O privilégio mínimo é
# uma unit de socket (ADR-ase-04): o core conecta a
# /run/aioson/auth-restart.sock (dono `$USER_NAME`, 0600) e o systemd dispara,
# como root, a instância `aioson-auth-restart@.service`, cujo ExecStart é fixo
# em `systemctl restart aioson-auth.service` (RULE-ase-05). Nada é lido da
# conexão; ela fecha quando o restart termina, e é isso que o core espera.
#
# Idempotente: reinstala as duas units a cada execução — o caminho documentado
# de upgrade — e remove a regra sudoers que versões anteriores gravavam, que
# sob NoNewPrivileges nunca chegou a funcionar (RULE-ase-14).
install_auth_restart_units() {
  log "installing aioson-auth restart socket units"
  install -m 0644 "$SRC/scripts/systemd/aioson-auth-restart.socket"   /etc/systemd/system/
  install -m 0644 "$SRC/scripts/systemd/aioson-auth-restart@.service" /etc/systemd/system/
  if [[ "$USER_NAME" != "aioson" ]]; then
    sed -i \
      -e "s|^SocketUser=aioson|SocketUser=$USER_NAME|" \
      -e "s|^SocketGroup=aioson|SocketGroup=$USER_NAME|" \
      /etc/systemd/system/aioson-auth-restart.socket
  fi
  local systemctl_bin
  systemctl_bin="$(command -v systemctl || echo /usr/bin/systemctl)"
  if [[ "$systemctl_bin" != "/usr/bin/systemctl" ]]; then
    sed -i "s|^ExecStart=/usr/bin/systemctl |ExecStart=$systemctl_bin |" \
      /etc/systemd/system/aioson-auth-restart@.service
  fi
  systemctl daemon-reload
  systemctl enable aioson-auth-restart.socket >/dev/null 2>&1 || true
  # restart, não só enable --now: um socket já ativo de uma versão anterior
  # precisa reler a unit que acabou de ser reinstalada.
  systemctl restart aioson-auth-restart.socket

  if [[ -e /etc/sudoers.d/aioson-auth-restart ]]; then
    log "removing the legacy sudoers rule /etc/sudoers.d/aioson-auth-restart (RULE-ase-14)"
    rm -f /etc/sudoers.d/aioson-auth-restart
  fi
  if systemctl is-active --quiet aioson-auth-restart.socket; then
    log "✔ aioson-auth-restart.socket listening at /run/aioson/auth-restart.sock"
  else
    warn "aioson-auth-restart.socket is not active — restarting the Auth from the panel will report 'restart unavailable'"
  fi
}

# bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-12, AC-bgr-23, AC-bgr-24):
# the core never runs as root. Installing, restarting and removing database
# servers goes through one root helper copied out of the service user's tree,
# one socket per operation from the helper's own fixed list, the operation
# fixed in the unit and nothing read from the connection. Re-running the
# installer rewrites the helper and the units and touches no installed server,
# credential or data.
readonly DB_HELPER=/usr/local/lib/aioson/aioson-db-helper

db_helper_unit_socket() {
  local op="$1"
  cat <<EOF
[Unit]
Description=AIOSON Play Online — database servers helper: ${op}
Documentation=file://${SRC}/scripts/systemd/README.md

[Socket]
ListenStream=/run/aioson/db-helper/${op}.sock
SocketUser=${USER_NAME}
SocketGroup=${USER_NAME}
SocketMode=0600
DirectoryMode=0750
Accept=yes
MaxConnections=1
# a stopped socket leaves no file: the panel then asks for install.sh again
RemoveOnStop=yes

[Install]
WantedBy=sockets.target
EOF
}

db_helper_unit_service() {
  local op="$1"
  cat <<EOF
[Unit]
Description=AIOSON Play Online — database servers helper: ${op}
Documentation=file://${SRC}/scripts/systemd/README.md

[Service]
Type=oneshot
StandardInput=socket
StandardOutput=journal
StandardError=journal
ExecStart=${DB_HELPER} ${op}
TimeoutStartSec=15min
PrivateTmp=true
ProtectHome=true
EOF
}

install_db_helper() {
  log "installing the database servers helper and its sockets"
  install -d -m 0755 -o root -g root /usr/local/lib/aioson /etc/aioson
  install -m 0755 -o root -g root "$SRC/scripts/db-helper/aioson-db-helper.sh" "$DB_HELPER"
  local panel_engine=mariadb
  [[ "$DB" == "postgres" ]] && panel_engine=postgresql
  printf 'PANEL_ENGINE=%s\nSERVICE_USER=%s\n' "$panel_engine" "$USER_NAME" > /etc/aioson/play-online.conf
  chown root:root /etc/aioson/play-online.conf
  chmod 0644 /etc/aioson/play-online.conf
  printf 'd /run/aioson/db-helper 0750 root %s -\n' "$USER_NAME" > /etc/tmpfiles.d/aioson-db-helper.conf
  systemd-tmpfiles --create /etc/tmpfiles.d/aioson-db-helper.conf >/dev/null 2>&1 || install -d -m 0750 -o root -g "$USER_NAME" /run/aioson/db-helper

  local op count=0
  while IFS= read -r op; do
    db_helper_unit_socket "$op" > "/etc/systemd/system/aioson-db-${op}.socket"
    db_helper_unit_service "$op" > "/etc/systemd/system/aioson-db-${op}@.service"
    chmod 0644 "/etc/systemd/system/aioson-db-${op}.socket" "/etc/systemd/system/aioson-db-${op}@.service"
    count=$((count + 1))
  done < <("$DB_HELPER" --list)
  systemctl daemon-reload
  while IFS= read -r op; do
    systemctl enable "aioson-db-${op}.socket" >/dev/null 2>&1 || true
    # restart, not only enable --now: a socket from an older version must re-read its unit.
    systemctl restart "aioson-db-${op}.socket" || warn "aioson-db-${op}.socket did not start"
  done < <("$DB_HELPER" --list)
  log "✔ ${count} database helper sockets under /run/aioson/db-helper (panel engine: ${panel_engine})"
}

setup_caddy_auth_route() {
  if [[ "$SKIP_CADDY" == "1" ]] || [[ -z "$PLAY_DOMAIN" ]]; then
    log "skipping Caddy auth route (no domain or caddy skipped)"
    return
  fi
  log "adding Caddy route for auth.${PLAY_DOMAIN}"
  # Add auth subdomain route via Caddy admin API
  local route_json
  route_json=$(cat <<ROUTEJSON
{
  "@id": "aioson-auth-route",
  "match": [{"host": ["auth.${PLAY_DOMAIN}"]}],
  "handle": [{
    "handler": "reverse_proxy",
    "upstreams": [{"dial": "127.0.0.1:${AUTH_PORT}"}]
  }]
}
ROUTEJSON
)
  publish_caddy_route 'aioson-auth-route' "$route_json" 'auth'
}

# The panel decides "HTTPS is real" for auth.<domain> by reading the
# certificates Caddy persisted (CADDY_STATE_DIR). Caddy keeps that tree 0700
# under its own user, so the core's user gets a read-only ACL — and a default
# ACL, so the directories Caddy creates for new hostnames inherit it. Without
# this the Services page never sees a certificate and "Abrir gerenciador"
# stays disabled (RULE-ase-13).
grant_caddy_state_access() {
  local state="$CADDY_STATE_DIR"
  if [[ "$SKIP_CADDY" == "1" ]] || [[ -z "$state" ]] || [[ ! -d "$state" ]]; then return; fi
  if ! command -v setfacl >/dev/null 2>&1; then
    apt_install acl
  fi
  log "granting $USER_NAME read access to Caddy certificate state"
  setfacl -m "u:${USER_NAME}:x" "$(dirname "$(dirname "$(dirname "$state")")")" "$(dirname "$(dirname "$state")")" "$(dirname "$state")" "$state"
  mkdir -p "$state/certificates"
  chown caddy:caddy "$state/certificates" 2>/dev/null || true
  setfacl -R -m "u:${USER_NAME}:rX" "$state/certificates"
  setfacl -R -d -m "u:${USER_NAME}:rX" "$state/certificates"
}

backfill_auth_env() {
  # Add auth-related vars to the Play Online .env.
  #
  # Chave a chave, não em bloco: uma instalação anterior já tem
  # AIOSON_AUTH_URL, e um `return` no primeiro acerto deixaria as chaves novas
  # de fora justamente nos hosts que o upgrade precisa alcançar.
  local auth_url="http://127.0.0.1:${AUTH_PORT}"
  if [[ -n "$PLAY_DOMAIN" ]]; then
    auth_url="https://auth.${PLAY_DOMAIN}"
  fi
  if ! grep -q '^AIOSON_AUTH_URL=' "$ROOT/.env" 2>/dev/null; then
    log "backfilling AIOSON_AUTH_URL into Play Online .env"
    printf 'AIOSON_AUTH_URL=%s\n' "$auth_url" >> "$ROOT/.env"
  fi
  # A pública passa por Caddy e TLS; a interna é onde o core lê `/health` e
  # `/ready` do Auth (CAP-ase-services-surface). Separar as duas é o que faz a
  # página de Serviços distinguir "serviço fora" de "certificado ainda não saiu".
  if ! grep -q '^AIOSON_AUTH_INTERNAL_URL=' "$ROOT/.env" 2>/dev/null; then
    log "backfilling AIOSON_AUTH_INTERNAL_URL into Play Online .env"
    printf 'AIOSON_AUTH_INTERNAL_URL=http://127.0.0.1:%s\n' "$AUTH_PORT" >> "$ROOT/.env"
  fi
  # O socket que `install_auth_restart_units` habilita (ADR-ase-04): é por ele
  # que o core reinicia o Auth sem elevar privilégio (RULE-ase-14).
  if ! grep -q '^AIOSON_AUTH_RESTART_SOCKET=' "$ROOT/.env" 2>/dev/null; then
    log "backfilling AIOSON_AUTH_RESTART_SOCKET into Play Online .env"
    printf 'AIOSON_AUTH_RESTART_SOCKET=/run/aioson/auth-restart.sock\n' >> "$ROOT/.env"
  fi
  if [[ -n "$PLAY_DOMAIN" ]]; then
    if ! grep -q '^PLAY_ONLINE_DOMAIN=' "$ROOT/.env" 2>/dev/null; then
      printf 'PLAY_ONLINE_DOMAIN=%s\n' "$PLAY_DOMAIN" >> "$ROOT/.env"
    fi
  fi
}

smoke_auth() {
  log "smoke check aioson-auth (127.0.0.1:$AUTH_PORT/health)"
  local i
  for i in 1 2 3 4 5 6; do
    if curl -fsSL "http://127.0.0.1:$AUTH_PORT/health" >/dev/null 2>&1; then
      log "✔ aioson-auth responded"
      return
    fi
    sleep 1
  done
  warn "aioson-auth did not answer /health — check 'journalctl -u aioson-auth.service'"
}

# O token de setup aparece aqui e em lugar nenhum mais: o .env guarda só o
# hash, e nem o instalador nem o Auth sabem reconstruí-lo. Perder o token não
# tranca o dono para fora — em modo play-managed o painel completa o setup pelo
# Bearer dele —, então o texto diz isso em vez de pedir que alguém o anote.
print_auth_setup_token() {
  [[ -n "$AUTH_SETUP_TOKEN" ]] || return 0
  local setup_url="http://127.0.0.1:${AUTH_PORT}/setup"
  if [[ -n "$PLAY_DOMAIN" ]]; then
    setup_url="https://auth.${PLAY_DOMAIN}/setup"
  fi
  cat <<EOF

  Auth setup token — shown once, stored nowhere:

    $AUTH_SETUP_TOKEN

  It creates the owner account with a local password at $setup_url.
  You do not need it: in the panel, Services > Auth > "Abrir gerenciador"
  makes the same owner from your aioson.com session, and that is the path
  the product expects. No default credential exists on this install.

EOF
}

# ---------- portal (apps/portal — user-facing dashboard) ----------

install_portal_systemd() {
  log "installing portal systemd unit (port $PORTAL_PORT)"
  cat > /etc/systemd/system/aioson-portal.service <<EOF
[Unit]
Description=AIOSON Portal — user-facing dashboard
After=network-online.target aioson-play-online.service
Wants=network-online.target

[Service]
Type=simple
User=$USER_NAME
Group=$USER_NAME
WorkingDirectory=$SRC/apps/portal
EnvironmentFile=$ROOT/.env
Environment=HOME=$ROOT/.platform-home
Environment=PORT=$PORTAL_PORT
ExecStart=$(which node) $SRC/apps/portal/.next/standalone/apps/portal/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  clear_isolation_barrier aioson-portal
  systemctl daemon-reload
  enable_and_restart aioson-portal.service
}

install_panel_systemd() {
  log "installing panel systemd unit (port $PANEL_PORT)"
  cat > /etc/systemd/system/aioson-panel.service <<EOF
[Unit]
Description=AIOSON Panel — admin dashboard
After=network-online.target aioson-play-online.service
Wants=network-online.target

[Service]
Type=simple
User=$USER_NAME
Group=$USER_NAME
WorkingDirectory=$SRC/apps/panel
EnvironmentFile=$ROOT/.env
Environment=HOME=$ROOT/.platform-home
Environment=PORT=$PANEL_PORT
ExecStart=$(which node) $SRC/apps/panel/.next/standalone/apps/panel/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  clear_isolation_barrier aioson-panel
  systemctl daemon-reload
  enable_and_restart aioson-panel.service
}

# Publica uma rota do Caddy pelo `@id` dela, sem duplicar e sem trocá-la de
# lugar.
#
# O instalador é idempotente por contrato — re-rodar é o caminho documentado de
# upgrade —, mas um `POST` puro em `.../routes` **anexa**: cada execução
# empilhava outra cópia de auth, painel, portal e wildcard. E como o wildcard é
# `terminal`, tudo que caía atrás dele virava rota morta que só crescia.
#
# `PATCH /id/<@id>` substitui no lugar quando a rota já existe, o que preserva a
# ordem — o wildcard tem que continuar sendo o último, e as rotas de app que o
# core insere em `routes/0` continuam à frente de todas. Só quando o `@id` não
# existe é que anexamos.
publish_caddy_route() {
  local route_id="$1" payload="$2" label="$3"
  local code

  code="$(curl -s -o /dev/null -w '%{http_code}' -X PATCH \
    --unix-socket /run/aioson/caddy/admin.sock "http://127.0.0.1/id/${route_id}" \
    -H 'Content-Type: application/json' -d "$payload" 2>/dev/null || echo 000)"
  if [[ "$code" == "200" ]]; then
    log "  route ${label} updated in place"
    return
  fi

  code="$(curl -s -o /dev/null -w '%{http_code}' -X POST \
    --unix-socket /run/aioson/caddy/admin.sock "http://127.0.0.1/config/apps/http/servers/srv0/routes" \
    -H 'Content-Type: application/json' -d "$payload" 2>/dev/null || echo 000)"
  if [[ "$code" == "200" ]]; then
    log "  route ${label} added"
  else
    warn "could not publish Caddy route ${label} (HTTP ${code})"
  fi
}

setup_caddy_full_routing() {
  if [[ "$SKIP_CADDY" == "1" ]] || [[ -z "$PLAY_DOMAIN" ]]; then
    log "skipping Caddy full routing (no domain or caddy skipped)"
    return
  fi

  log "configuring Caddy routes for ${PLAY_DOMAIN}"

  # `caddy run --resume` sobe a partir do autosave, não do caddy.json.stub: os
  # listeners que o stub declara podem simplesmente não estar na config viva.
  # Sem `:443` não há HTTPS, e sem HTTPS o cookie `Secure` do painel não é
  # aceito pelo navegador — o dono não passa da tela de login. Afirmar aqui
  # custa uma chamada e remove a dependência do que sobrou da execução anterior.
  local listen_code
  listen_code="$(curl -s -o /dev/null -w '%{http_code}' -X PATCH \
    --unix-socket /run/aioson/caddy/admin.sock "http://127.0.0.1/config/apps/http/servers/srv0/listen" \
    -H 'Content-Type: application/json' -d '[":80",":443"]' 2>/dev/null || echo 000)"
  if [[ "$listen_code" == "200" ]]; then
    log "  listeners :80 and :443 asserted"
  else
    warn "could not assert Caddy listeners :80/:443 (HTTP ${listen_code}) — HTTPS may be unavailable"
  fi

  # play.domain → panel admin
  local panel_route
  panel_route=$(cat <<ROUTEJSON
{
  "@id": "aioson-panel-route",
  "match": [{"host": ["play.${PLAY_DOMAIN}"]}],
  "handle": [{
    "handler": "reverse_proxy",
    "upstreams": [{"dial": "127.0.0.1:${PANEL_PORT}"}]
  }]
}
ROUTEJSON
)
  publish_caddy_route 'aioson-panel-route' "$panel_route" 'panel'

  # domain.com → portal dashboard
  local portal_route
  portal_route=$(cat <<ROUTEJSON
{
  "@id": "aioson-portal-route",
  "match": [{"host": ["${PLAY_DOMAIN}"]}],
  "handle": [{
    "handler": "reverse_proxy",
    "upstreams": [{"dial": "127.0.0.1:${PORTAL_PORT}"}]
  }]
}
ROUTEJSON
)
  publish_caddy_route 'aioson-portal-route' "$portal_route" 'portal'

  # *.domain.com → catch-all for subdomains no app has bound.
  #
  # It must not reverse-proxy. The previous version dialled an A-record lookup
  # of apps.${PLAY_DOMAIN}, which resolves to this very host, so every app
  # subdomain looped back into Caddy and timed out; its static fallback pointed
  # at 127.0.0.1:${PORT}, the internal control-plane API, which is never public.
  # Apps get their own exact-host route, inserted ahead of this one by the core
  # API (Caddy admin PUT .../routes/0). QA-FINDING-08.
  local wildcard_route
  wildcard_route=$(cat <<ROUTEJSON
{
  "@id": "aioson-wildcard-route",
  "match": [{"host": ["*.${PLAY_DOMAIN}"]}],
  "handle": [
    {
      "handler": "static_response",
      "status_code": 404,
      "headers": {"Content-Type": ["text/plain; charset=utf-8"]},
      "body": "No app is bound to this subdomain.\n"
    }
  ],
  "terminal": true
}
ROUTEJSON
)
  publish_caddy_route 'aioson-wildcard-route' "$wildcard_route" 'wildcard catch-all'

  log "✔ Caddy routes configured"
}

backfill_portal_env() {
  if [[ -f "$ROOT/.env" ]] && grep -q '^PORTAL_PORT=' "$ROOT/.env"; then
    return
  fi
  log "backfilling portal env vars into Play Online .env"
  printf 'PORTAL_PORT=%s\n' "$PORTAL_PORT" >> "$ROOT/.env"
  printf 'PANEL_PORT=%s\n' "$PANEL_PORT" >> "$ROOT/.env"
  if [[ -n "$PLAY_DOMAIN" ]]; then
    if ! grep -q '^PORTAL_BINDING_ID=' "$ROOT/.env"; then
      printf 'PORTAL_BINDING_ID=portal\n' >> "$ROOT/.env"
    fi
  fi
}

# CAP-cloud-headless-first-run / AC-cloud-05.
#
# O primeiro acesso normal é uma pessoa abrindo o painel e entrando com a conta
# do aioson.com. Numa entrega para cliente não há ninguém na frente da tela: o
# operador traz um token de uso único emitido em nome do cliente, e a instalação
# nasce registrada e vinculada sem browser nenhum. O cliente entra pelo /login e
# já cai em /apps.
#
# Roda por último de propósito — precisa do painel de pé — e só quando o token
# veio. Sem `--provision-token` nada aqui acontece e o primeiro acesso continua
# sendo o de hoje.
claim_provisioning_token() {
  [[ -n "$PROVISION_TOKEN" ]] || return 0

  local secret url body body_file out code reason play_id login_url i

  secret="$(sed -n 's/^INTERNAL_API_SECRET=//p' "$ROOT/.env" 2>/dev/null | head -n1 | tr -d '"')" \
    || secret=""
  [[ -n "$secret" ]] \
    || fail "--provision-token given but INTERNAL_API_SECRET is missing from $ROOT/.env"

  url="http://127.0.0.1:${PANEL_PORT}/api/provision"

  log "waiting for the panel before claiming the provisioning token"
  code="000"
  for i in $(seq 1 30); do
    # `-w '%{http_code}'` já imprime 000 quando a conexão nem acontece, e o
    # curl ainda sai diferente de zero: um `|| echo 000` concatenaria e o
    # "000000" resultante passaria pelo teste abaixo como se o painel tivesse
    # respondido. O fallback vai na atribuição, não no pipe.
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 \
      "http://127.0.0.1:${PANEL_PORT}/" 2>/dev/null)" || code="000"
    if [[ "$code" != "000" ]]; then break; fi
    sleep 2
  done
  [[ "$code" != "000" ]] \
    || fail "panel never answered on 127.0.0.1:${PANEL_PORT} — provisioning token not used"

  # O token vai num arquivo, não na linha de comando: `ps` é legível por
  # qualquer usuário da máquina e o instalador roda como root.
  body_file="$(mktemp)"
  out="$(mktemp)"
  chmod 0600 "$body_file"
  printf '{"token":"%s"}' "$PROVISION_TOKEN" > "$body_file"

  code="$(curl -s -o "$out" -w '%{http_code}' --max-time 60 -X POST "$url" \
    -H 'content-type: application/json' \
    -H "x-internal-auth: $secret" \
    --data-binary "@$body_file" 2>/dev/null)" || code="000"
  rm -f "$body_file"

  body="$(cat "$out" 2>/dev/null || true)"
  rm -f "$out"
  reason="$(printf '%s' "$body" | sed -n 's/.*"reason"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
  play_id="$(printf '%s' "$body" | sed -n 's/.*"aioson_play_id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"

  case "$code" in
    201)
      login_url="http://127.0.0.1:${PANEL_PORT}/login"
      if [[ -n "$PLAY_DOMAIN" ]]; then
        login_url="https://play.${PLAY_DOMAIN}/login"
      fi
      log "✔ install claimed for the customer — aioson.com id ${play_id:-<not returned>}"
      log "  the customer signs in at $login_url — no first-run screen"
      ;;
    409)
      # A instalação já tem dono. O token não foi gasto e não há nada a
      # reivindicar, então o install está completo: abortar aqui devolveria
      # erro para uma máquina inteiramente correta e quebraria a idempotência
      # que o instalador promete no cabeçalho.
      warn "this install already has an owner — the provisioning token was not used"
      ;;
    *)
      # 401 (segredo recusado), 403 com a razão do token, 000 (painel caiu no
      # meio) e qualquer outro: o operador pediu uma entrega headless e ela não
      # aconteceu. O código de saída tem de dizer isso.
      fail "provisioning failed (HTTP ${code}${reason:+, ${reason}}) — the customer has no access to this install"
      ;;
  esac
}

smoke_portal() {
  log "smoke check portal (127.0.0.1:$PORTAL_PORT)"
  local i
  for i in 1 2 3 4 5 6 7 8; do
    if curl -fsSL "http://127.0.0.1:$PORTAL_PORT/" >/dev/null 2>&1; then
      log "✔ portal responded"
      return
    fi
    sleep 1
  done
  warn "portal did not answer within 8s — check 'journalctl -u aioson-portal.service'"
}

# ---------- run ----------
need_root "$@"

# AC-pv-04: o comando de reparo da tela Marca-passo só reinstala o timer.
if [[ "$REPAIR_HEARTBEAT" == "1" ]]; then
  log "AIOSON Play Online — repairing the heartbeat  root=$ROOT  src=$SRC  user=$USER_NAME"
  install_heartbeat_timer
  exit 0
fi

# bancos-gerenciados: the bench (vps-simulate) re-reads the helper and its
# units from the synced tree without re-running the whole installer.
if [[ "$REPAIR_DB_HELPER" == "1" ]]; then
  log "AIOSON Play Online — repairing the database servers helper  db=$DB  src=$SRC  user=$USER_NAME"
  install_db_helper
  exit 0
fi

log "AIOSON Play Online installer"
log "  db=$DB  root=$ROOT  src=$SRC  release=$RELEASE  user=$USER_NAME  port=$PORT"
log "  caddy=$([[ "$SKIP_CADDY" == 1 ]] && echo skip || echo "$CADDY_RELEASE")"
log "  domain=${PLAY_DOMAIN:-<not set>}"
log "  channels=${CHANNELS:-catalog,repository (default)}  edge-target=${EDGE_TARGET:-<none, public IP>}"
log "  health probe=$([[ -n "$PROBE_TOKEN" ]] && echo enabled || echo off)  provisioning token=$([[ -n "$PROVISION_TOKEN" ]] && echo present || echo none)"

admit_legacy_upgrade
check_port_conflicts
ensure_apt_basics
ensure_node
ensure_pnpm
ensure_pm2
ensure_database
ensure_db_clients
ensure_user
ensure_caddy_user
ensure_filesystem
clone_or_update_source
build_source
node "$SRC/scripts/app-runtime/upgrade.cjs" seal-source --source "$SRC" --service-user "$USER_NAME"
ensure_database_role
ensure_postgres_app_privileges
write_env
write_cloud_env
run_migrations
ensure_caddy_binary
ensure_caddy_config
install_caddy_systemd
install_systemd_units
install_app_runtime
enable_services
smoke
install_heartbeat_timer

# Phase 8 — aioson-auth as built-in service
clone_or_update_auth
build_auth
node "$SRC/scripts/app-runtime/upgrade.cjs" seal-source --source "$AUTH_SRC" --service-user "$USER_NAME"
write_auth_env
setup_auth_prisma
install_auth_systemd
install_auth_restart_units
install_db_helper
setup_caddy_auth_route
backfill_auth_env
grant_caddy_state_access
smoke_auth

# Portal + Panel as Next.js services
install_panel_systemd
install_portal_systemd
backfill_portal_env
setup_caddy_full_routing
smoke_portal
claim_provisioning_token

if ! as_platform_user node "$SRC/apps/core/dist/cli/index.js" isolation --status --json; then
  warn 'management services installed; app isolation is pending. Apps remain blocked. Inspect isolation --status and resume the recorded upgrade; do not restore a legacy PM2 dump.'
  exit 2
fi
log "✔ install complete; app isolation ready."
log "  core API: 127.0.0.1:$PORT"
log "  panel:    127.0.0.1:$PANEL_PORT${PLAY_DOMAIN:+ (https://play.${PLAY_DOMAIN})}"
log "  portal:   127.0.0.1:$PORTAL_PORT${PLAY_DOMAIN:+ (https://${PLAY_DOMAIN})}"
log "  auth:     127.0.0.1:$AUTH_PORT${PLAY_DOMAIN:+ (https://auth.${PLAY_DOMAIN})}"
log "  CLI:      sudo -u $USER_NAME node $SRC/apps/core/dist/cli/index.js list"
print_auth_setup_token
