# Production Deployment Guide (Ubuntu 24.04 VPS)

This guide deploys Kivi Health on a single Ubuntu 24.04 server with Docker Compose, PostgreSQL 16, daily database backups, and either an existing host Nginx reverse proxy or the optional bundled Caddy service.

## 1. Point DNS and open firewall ports

1. Create an `A` record for your domain (for example `booking.yourdomain.com`) pointing to your VPS public IP address.
2. Allow SSH, HTTP, and HTTPS in UFW:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
```

## 2. Install Docker on Ubuntu 24.04

Run these commands as a sudo user on the VPS:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
```

Log out and log back in (or run `newgrp docker`) so your user can run `docker` without `sudo`.

## 3. Clone the repository

```bash
git clone <YOUR_REPO_URL> kivi-health
cd kivi-health
chmod +x scripts/first-setup.sh scripts/deploy.sh docker/backup.sh docker/postgres-init.sh
```

## 4. Create `.env.production`

Copy the template and generate random secrets:

```bash
cp .env.production.example .env.production
openssl rand -base64 32   # run 3 times for AUTH_SECRET, APP_ENCRYPTION_KEY, LINK_SIGNING_SECRET
openssl rand -hex 24      # run 2 times for POSTGRES_PASSWORD and KIVI_APP_PASSWORD
nano .env.production
```

Make sure:
- `DOMAIN` matches your DNS hostname (without `https://`).
- `APP_BASE_URL` is `https://` followed by the same `DOMAIN`.
- `DATABASE_URL` uses `KIVI_APP_PASSWORD` and host `db`.
- `DIRECT_DATABASE_URL` uses `POSTGRES_PASSWORD` and host `db`.
- `NODE_ENV="production"` and `DEMO_MODE="false"`.
- `SUPER_ADMIN_PASSWORD` is at least 12 characters.
- `SMTP_*` and `EMAIL_FROM` are set to your real SMTP provider.

## 5. Run first-time database setup

Run this once on a fresh server to migrate the database, seed the 3 plans and Super Admin user, and initialize `pg-boss` queues:

```bash
./scripts/first-setup.sh
```

## 6. Start or update the deployment

Run the deploy script to pull updates, build the image, apply migrations, sync job queues, and start the core containers (`db`, `app`, `worker`, `backup`):

```bash
./scripts/deploy.sh
```

The `app` service binds to `127.0.0.1:3200` on the host by default (override with `APP_BIND` if needed). If your VPS does not already run Nginx and you want Docker Compose to run Caddy for automatic HTTPS on ports 80/443, start the `caddy` profile as well:

```bash
docker compose -f docker-compose.prod.yml --profile caddy up -d
```

Check running containers:

```bash
docker compose -f docker-compose.prod.yml ps
```

Open `https://YOUR_DOMAIN/admin/login`, sign in with `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD`, and scan the 2FA QR code to complete setup.

## Running behind existing Nginx

By default, `caddy` is placed under `profiles: ["caddy"]` so it does not conflict with a host Nginx server on ports 80 and 443, and `app` is published only on loopback (`127.0.0.1:3200`).

Add an Nginx site configuration (for example `/etc/nginx/sites-available/kivi-health`) proxying to `127.0.0.1:3200`:

```nginx
server {
    listen 80;
    server_name booking.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3200;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

Enable the site, reload Nginx, and issue a TLS certificate with Certbot:

```bash
sudo ln -s /etc/nginx/sites-available/kivi-health /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d booking.yourdomain.com
```

Keep `TRUST_PROXY="true"`, `TRUST_PROXY_HOPS="1"`, and `AUTH_TRUST_HOST="true"` in `.env.production` so Kivi Health reads client IPs and the HTTPS origin from Nginx's forwarded headers.

## 7. View logs

```bash
# All services
docker compose -f docker-compose.prod.yml logs -f

# Specific service (app, worker, caddy, db, backup)
docker compose -f docker-compose.prod.yml logs -f app worker
```

## 8. Backups and restore

The `backup` service runs `pg_dump` every day at `02:00 UTC`, writes gzipped backups to `./backups/`, and keeps the last 14 days.

To run an immediate manual backup:

```bash
docker compose -f docker-compose.prod.yml exec backup /bin/sh /usr/local/bin/backup.sh
ls -lh backups/
```

To restore a backup file (replace the filename with your backup):

```bash
docker compose -f docker-compose.prod.yml stop app worker
gunzip -c backups/kivi-YYYYMMDD-HHMMSS.sql.gz | \
  docker compose -f docker-compose.prod.yml exec -T db psql -U kivi -d kivi
docker compose -f docker-compose.prod.yml start app worker
```
