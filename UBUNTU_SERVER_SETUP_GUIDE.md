# Ubuntu Server Setup Guide (Beginner-Friendly)

This guide is written for complete beginners. Follow it step by step, in order, and copy/paste commands exactly.

For maximum simplicity, this version runs the app as **root**.

**Important:** This project currently uses **SQLite** (`tickets.db`). Do **not** switch to MySQL unless you also rewrite backend code.

---

## Install everything first (only install step)

If you want to download everything needed for the full guide right away, run this first:

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y curl ufw build-essential sqlite3 nginx git nano openssh-server
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

Quick check:

```bash
node -v
npm -v
sqlite3 --version
nginx -v
git --version
sudo systemctl enable ssh
sudo systemctl start ssh
sudo systemctl status ssh
sudo ufw allow OpenSSH
sudo ufw reload
```

If you run this section, you can skip package install commands later and move straight to setup steps.
All install commands are intentionally only in this top section.

---

## 0. Before you start

You need:

1. An Ubuntu server (22.04 or 24.04).
2. The server IP address (example: `203.0.113.10`).
3. A user on the server with `sudo` access.
4. Your project files (at least `server.js`, `package.json`, `public/`).

In this guide, replace:

- `YOUR_SERVER_IP` with your server IP
- `YOUR_USERNAME` with your SSH username
- `CHANGE_THIS_SECRET` with a long random secret
- `YOUR_DOMAIN_OR_SERVER_IP` with your domain (or IP if no domain yet)

---

## 1. Connect to your Ubuntu server

From your own computer terminal/PowerShell:

```bash
ssh YOUR_USERNAME@YOUR_SERVER_IP
```

If this is your first time connecting, type `yes` and press Enter.

---

## 2. Create app folder

Run:

```bash
sudo mkdir -p /opt/support-app
```

This keeps setup simple (single root-owned app folder).

---

## 3. Upload your project files

### Option A (easy): SCP from your local machine

From your own computer (not inside SSH session):

```bash
scp -r ./Eksamen/* YOUR_USERNAME@YOUR_SERVER_IP:/opt/support-app/
```

### Option B: Git clone on server

If your code is in GitHub, you can clone directly:

```bash
cd /opt
sudo git clone YOUR_REPO_URL support-app
```

After upload/clone, on the server run:

```bash
cd /opt/support-app
sudo npm ci --omit=dev
```

---

## 4. SQLite setup (required for this project)

`sqlite3` was installed in the top section.

How it works in this app:

- Database file path: `/opt/support-app/tickets.db`
- If the file does not exist, the app creates it on first start
- Root must be able to write to `/opt/support-app` (default on Ubuntu)

Permission check:

```bash
sudo touch /opt/support-app/.write-test
sudo rm /opt/support-app/.write-test
```

Create a backup anytime:

```bash
sqlite3 /opt/support-app/tickets.db ".backup '/opt/support-app/tickets-backup-$(date +%F-%H%M).db'"
```

---

## 5. Create a systemd service (auto-start on reboot)

Create service file:

```bash
sudo nano /etc/systemd/system/support-app.service
```

Paste this:

```ini
[Unit]
Description=School Support Ticket App
After=network.target

[Service]
Type=simple
User=root
Group=root
WorkingDirectory=/opt/support-app
Environment=NODE_ENV=production
Environment=SESSION_SECRET=CHANGE_THIS_SECRET
ExecStart=/usr/bin/node /opt/support-app/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

Save and exit in nano:

1. Press `Ctrl+O`, then Enter (save)
2. Press `Ctrl+X` (exit)

Enable and start service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable support-app
sudo systemctl start support-app
sudo systemctl status support-app --no-pager
```

For live logs:

```bash
journalctl -u support-app -f
```

Press `Ctrl+C` to exit logs.

---

## 6. Open firewall ports

Your app uses port `3000` directly (or port `80` if you use Nginx).

Run:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 3000/tcp
sudo ufw allow 80/tcp
sudo ufw enable
sudo ufw status
```

---

## 7. Quick app test

From the server:

```bash
curl -I http://127.0.0.1:3000
```

If running, you should get an HTTP response line (`HTTP/1.1 ...`).

From your browser:

- `http://YOUR_SERVER_IP:3000` (without Nginx)
- or `http://YOUR_DOMAIN_OR_SERVER_IP` (with Nginx)

---

## 8. (Recommended) Put Nginx in front

Nginx was installed in the top section.

Create config:

```bash
sudo nano /etc/nginx/sites-available/support-app
```

Paste:

```nginx
server {
    listen 80;
    server_name YOUR_DOMAIN_OR_SERVER_IP;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable site and restart Nginx:

```bash
sudo ln -s /etc/nginx/sites-available/support-app /etc/nginx/sites-enabled/support-app
sudo nginx -t
sudo systemctl restart nginx
```

Then open:

```text
http://YOUR_DOMAIN_OR_SERVER_IP
```

---

## 9. First login

The app creates demo users automatically:

- `student / student123` (normal user)
- `admin / admin123` (admin user)

After login, test this flow:

1. Create a ticket as `student`.
2. Log in as `admin`.
3. Claim the ticket.
4. Change status and priority.
5. Add a comment.

---

## 10. Basic troubleshooting

If the app is not reachable:

```bash
sudo systemctl status support-app --no-pager
journalctl -u support-app -n 100 --no-pager
sudo ufw status
```

If `npm ci` fails, confirm you are in the correct folder:

```bash
cd /opt/support-app
ls
```

You should see `package.json` in that folder.

---

## Final recommendation

For this project, deploy with **SQLite** only.  
It is the only database supported by the current backend code.
