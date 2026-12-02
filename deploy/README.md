# DigitalOcean Droplet deployment

Use one Ubuntu 24.04 LTS Droplet, with at least 2 GB RAM as a starting point.
Run a single app process because SQLite and sign-in sessions are local.
The instructions below assume a fresh server and root SSH access; use sudo
if connecting as a different administrator. Inspect existing services before
applying these instructions to a server already hosting other apps.

## 1. Create the Droplet and DNS

Create an Ubuntu 24.04 Droplet in your preferred region with your SSH public key.
Point an A record such as `bar.example.com` at its public IPv4 address.
Only add an AAAA record if IPv6 is configured on the Droplet.
If using a DigitalOcean Cloud Firewall, allow your SSH port from your IP,
and TCP 80/443 from the internet. Keep port 3001 private.

Connect from your computer:

```sh
ssh root@YOUR_DROPLET_IP
```

## 2. Install the runtime

On the Droplet:

```sh
apt update
apt install -y ca-certificates curl xz-utils nginx sqlite3 openssl ufw certbot python3-certbot-nginx
```

Install the latest Node 24 binary from Node.js, verifying its SHA-256 checksum:

```sh
set -eu
case "$(uname -m)" in
  x86_64) node_arch=x64 ;;
  aarch64) node_arch=arm64 ;;
  *) echo 'Unsupported CPU architecture'; exit 1 ;;
esac
node_tmp=$(mktemp -d)
cd "$node_tmp"
curl -fsSLO https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt
node_archive=$(awk -v arch="$node_arch" '$2 ~ ("-linux-" arch "[.]tar[.]xz$") {print $2}' SHASUMS256.txt)
test -n "$node_archive"
curl -fsSLO "https://nodejs.org/dist/latest-v24.x/$node_archive"
awk -v file="$node_archive" '$2 == file' SHASUMS256.txt | sha256sum -c -
tar -xJf "$node_archive" -C /usr/local --strip-components=1
/usr/local/bin/node --version
cd /root
```

If using a preconfigured image instead, confirm Node is version 24 and update
`ExecStart` in the service file if `command -v node` differs from `/usr/local/bin/node`.
Do not run this app under both PM2 and systemd.

## 3. Upload this working copy

On the Droplet, create a dedicated account and application directory:

```sh
useradd --system --user-group --home-dir /var/lib/staff-bar --shell /usr/sbin/nologin staffbar
install -d -o staffbar -g staffbar -m 0755 /opt/staff-bar
```

In a separate terminal on your computer, from the project directory:

```sh
tar --exclude='./node_modules' --exclude='./.git' --exclude='./.data' --exclude='./dist' --exclude='./.env*' --exclude='*.log' -czf /tmp/staff-bar-release.tar.gz .
scp /tmp/staff-bar-release.tar.gz root@YOUR_DROPLET_IP:/tmp/staff-bar-release.tar.gz
```

This uploads the current working copy, including these deployment files, without
local database contents or environment secrets. It starts with a fresh database.
If you need existing employees, menu edits, or orders, make an SQLite backup and
plan that migration before starting the app; do not copy a live database file.

Back on the Droplet:

```sh
tar -xzf /tmp/staff-bar-release.tar.gz -C /opt/staff-bar --no-same-owner
chown -R staffbar:staffbar /opt/staff-bar
cd /opt/staff-bar
runuser -u staffbar -- npm ci
runuser -u staffbar -- npm test
runuser -u staffbar -- npm run build
chown -R root:root /opt/staff-bar
install -m 0600 deploy/production.env.example /etc/staff-bar.env
openssl rand -hex 24
nano /etc/staff-bar.env
```

Paste the generated password into `ADMIN_PASSWORD`, save it in your password
manager, and set your admin name/username. Do not use local demo credentials.
The environment file is read by systemd, so do not prefix its lines with `export`.
Telegram remains off until separately configured.

## 4. Start the application

```sh
install -m 0644 /opt/staff-bar/deploy/staff-bar.service /etc/systemd/system/staff-bar.service
systemctl daemon-reload
systemctl enable --now staff-bar
systemctl status staff-bar --no-pager
curl --fail http://127.0.0.1:3001/api/config
```

The response should contain `"demo":false` and `"telegramMode":"off"`.
systemd creates `/var/lib/staff-bar` for the database; it survives app updates.

## 5. Enable Nginx and HTTPS

```sh
install -m 0644 /opt/staff-bar/deploy/nginx.conf /etc/nginx/sites-available/staff-bar
nano /etc/nginx/sites-available/staff-bar
```

Replace `bar.example.com` with your domain. Then:

```sh
ln -s /etc/nginx/sites-available/staff-bar /etc/nginx/sites-enabled/staff-bar
nginx -t
systemctl reload nginx
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw enable
certbot --nginx --redirect -d bar.example.com
certbot renew --dry-run
curl --fail https://bar.example.com/api/config
```

Replace the domain in both commands. If SSH uses a custom port, allow that port
before enabling UFW. DNS must resolve to this server before issuing a certificate.
Do not enter credentials over HTTP. Sign in over HTTPS, create named counter
accounts, import real employees, and verify a test order before sharing the URL.

## Backups, updates, and troubleshooting

Take a consistent backup while the app is running:

```sh
install -d -m 0700 /var/backups/staff-bar
backup_file="/var/backups/staff-bar/staffbar-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
(umask 077; sqlite3 /var/lib/staff-bar/staffbar.sqlite ".backup '$backup_file'")
sqlite3 "$backup_file" 'PRAGMA integrity_check;'
```

Copy backups to separate storage and set a daily backup schedule before real use.
Keep `/etc/staff-bar.env` in secure separate backup storage as well. To restore,
stop the service, preserve the current database and its `-wal`/`-shm` files,
restore the backup as `/var/lib/staff-bar/staffbar.sqlite` owned by `staffbar`
with mode 0600, ensure no old WAL/SHM files remain at the restored path, then
start the service. Test restores on a separate instance.

For updates, take a database backup and retain the current application release
first. Upload the new archive, stop `staff-bar`, extract into a clean staging
directory, run `npm ci`, `npm test`, and `npm run build` there, then replace
`/opt/staff-bar` with the validated release and start the service. Keep
`/var/lib/staff-bar` and `/etc/staff-bar.env` in place. Preserve the deployed
Nginx configuration because Certbot adds TLS settings to it. If a release
changes the database schema, assess backup restoration before rolling code back.
Restarts require users to sign in again.

```sh
journalctl -u staff-bar -n 100 --no-pager
nginx -t
systemctl status nginx staff-bar --no-pager
```

References: [DigitalOcean Droplets](https://docs.digitalocean.com/products/droplets/),
[Node 24 releases](https://nodejs.org/download/release/latest-v24.x/), and
[DigitalOcean HTTPS setup](https://www.digitalocean.com/community/tutorials/how-to-secure-nginx-with-let-s-encrypt-on-ubuntu-22-04).
