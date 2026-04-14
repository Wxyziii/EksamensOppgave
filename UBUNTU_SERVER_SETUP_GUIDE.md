# Ubuntu Server Setup Guide (for this project)

This project is currently built for **SQLite only** (`sqlite3` package + `tickets.db` file in project root).  
To make everything work correctly **right now**, use **SQLite**.

---

## 1. Which database should you use?

Use **SQLite** for this codebase.

| Option | Works with current code | Complexity | Recommendation |
|---|---|---|---|
| SQLite | Yes | Low | **Use this** |
| MySQL | No (without code changes) | Medium/High | Only if you refactor backend |

Why: `server.js` opens `tickets.db` directly and uses SQLite-specific behavior (`PRAGMA`, migration checks, SQL date functions).

---

## 2. Ubuntu server setup (22.04/24.04)

## 2.1 Update system

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl ufw
```

## 2.2 Install Node.js LTS (20.x)

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs build-essential
node -v
npm -v
```

## 2.3 Create app user and app folder

```bash
sudo adduser --system --group --home /opt/support-app supportapp
sudo mkdir -p /opt/support-app
sudo chown -R supportapp:supportapp /opt/support-app
```

## 2.4 Copy project files

Copy your project (including `package.json`, `server.js`, `public/`) to `/opt/support-app`.


Example from your local machine:

```bash
scp -r ./Eksamen/* user@YOUR_SERVER_IP:/opt/support-app/
```

Then on server:

```bash
sudo chown -R supportapp:supportapp /opt/support-app
cd /opt/support-app
sudo -u supportapp npm ci --omit=dev
```

---

## 3. SQLite setup (recommended and fully compatible)

## 3.1 Install sqlite tools (optional but useful)

```bash
sudo apt install -y sqlite3
```

## 3.2 Database file behavior

- The app uses: `/opt/support-app/tickets.db`
- If the file does not exist, app creates it automatically on first start.
- Make sure app user can write in `/opt/support-app`.

Check permissions:

```bash
sudo -u supportapp touch /opt/support-app/.write-test && sudo -u supportapp rm /opt/support-app/.write-test
```

## 3.3 Quick backup command

```bash
sqlite3 /opt/support-app/tickets.db ".backup '/opt/support-app/tickets-backup-$(date +%F-%H%M).db'"
```

---

## 4. Run app as a service (systemd)

Create service file:

```bash
sudo nano /etc/systemd/system/support-app.service
```

Paste:

```ini
[Unit]
Description=School Support Ticket App
After=network.target

[Service]
Type=simple
User=supportapp
Group=supportapp
WorkingDirectory=/opt/support-app
Environment=NODE_ENV=production
Environment=SESSION_SECRET=CHANGE_THIS_TO_A_LONG_RANDOM_SECRET
ExecStart=/usr/bin/node /opt/support-app/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

Enable and start:

```bash
sudo systemctl daemon-reload
sudo systemctl enable support-app
sudo systemctl start support-app
sudo systemctl status support-app --no-pager
```

View logs:

```bash
journalctl -u support-app -f
```

---

## 5. Network / firewall

App listens on port **3000**.

```bash
sudo ufw allow OpenSSH
sudo ufw allow 3000/tcp
sudo ufw enable
sudo ufw status
```

Test from server:

```bash
curl -I http://127.0.0.1:3000
```

---

## 6. (Recommended) Put Nginx in front

Install:

```bash
sudo apt install -y nginx
```

Create reverse proxy config:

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

Enable site:

```bash
sudo ln -s /etc/nginx/sites-available/support-app /etc/nginx/sites-enabled/support-app
sudo nginx -t
sudo systemctl restart nginx
```

Then open `http://YOUR_DOMAIN_OR_SERVER_IP`.

---

## 7. First login and sanity check

The app auto-creates demo users:

- `student / student123` (user)
- `admin / admin123` (admin)

After login, submit a ticket and confirm:

1. Ticket appears in list
2. Admin can claim ticket
3. Admin can change status/priority
4. Comments save correctly

---

## 8. MySQL setup (only if you plan to refactor code)

You can install MySQL server now, but **this app will not use it until backend code is changed**.

Install MySQL:

```bash
sudo apt install -y mysql-server
sudo mysql_secure_installation
```

Create database and user:

```bash
sudo mysql -e "CREATE DATABASE support_app CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sudo mysql -e "CREATE USER 'support_user'@'localhost' IDENTIFIED BY 'STRONG_PASSWORD_HERE';"
sudo mysql -e "GRANT ALL PRIVILEGES ON support_app.* TO 'support_user'@'localhost'; FLUSH PRIVILEGES;"
```

To actually switch this app to MySQL later, you must:

1. Replace `sqlite3` with `mysql2` (or an ORM)
2. Rewrite DB helper functions and initialization/migrations
3. Convert SQLite-specific SQL (`PRAGMA`, `DATE('now')`, etc.) to MySQL equivalents
4. Add MySQL connection env vars and update deployment config

---

## Final recommendation

For your current project, deploy with **SQLite**.  
It is the only option that works with the existing code without backend refactoring.
