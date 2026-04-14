const path = require("path");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const sqlite3 = require("sqlite3").verbose();

const app = express();
const PORT = 3000;
const VALID_STATUSES = ["open", "in_progress", "resolved"];
const VALID_PRIORITIES = ["low", "medium", "high"];
const STATUS_ACTIVITY_LABELS = { open: "åpen", in_progress: "under arbeid", resolved: "løst" };
const PRIORITY_ACTIVITY_LABELS = { low: "lav", medium: "middels", high: "høy" };

// SQLite database file in project root.
const db = new sqlite3.Database(path.join(__dirname, "tickets.db"), (err) => {
  if (err) {
    console.error("Database connection error:", err.message);
    process.exit(1);
  }
});
db.run("PRAGMA foreign_keys = ON");

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

function isValidStatus(status) {
  return VALID_STATUSES.includes(status);
}

function isValidPriority(priority) {
  return VALID_PRIORITIES.includes(priority);
}

function statusLabelForActivity(status) {
  return STATUS_ACTIVITY_LABELS[status] || status;
}

function priorityLabelForActivity(priority) {
  return PRIORITY_ACTIVITY_LABELS[priority] || priority;
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, "\\$&");
}

async function ensureUser(username, password, role) {
  const normalizedUsername = username.trim().toLowerCase();
  const existingUser = await get("SELECT id, username, role FROM users WHERE username = ?", [normalizedUsername]);
  if (existingUser) return existingUser;

  const passwordHash = await bcrypt.hash(password, 10);
  await run("INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)", [
    normalizedUsername,
    passwordHash,
    role
  ]);

  return get("SELECT id, username, role FROM users WHERE username = ?", [normalizedUsername]);
}

async function initDatabase() {
  await run(
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`
  );

  await run(
    `CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY,
      subject TEXT,
      name TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT DEFAULT 'open',
      priority TEXT DEFAULT 'medium',
      user_id INTEGER,
      claimed_by INTEGER,
      claimed_at TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (claimed_by) REFERENCES users(id)
    )`
  );

  await run(
    `CREATE TABLE IF NOT EXISTS ticket_comments (
      id INTEGER PRIMARY KEY,
      ticket_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )`
  );

  await run(
    `CREATE TABLE IF NOT EXISTS ticket_activity (
      id INTEGER PRIMARY KEY,
      ticket_id INTEGER NOT NULL,
      actor_id INTEGER,
      action TEXT NOT NULL,
      details TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_id) REFERENCES users(id)
    )`
  );

  const ticketColumns = await all("PRAGMA table_info(tickets)");
  const hasSubject = ticketColumns.some((column) => column.name === "subject");
  const hasStatus = ticketColumns.some((column) => column.name === "status");
  const hasPriority = ticketColumns.some((column) => column.name === "priority");
  const hasUserId = ticketColumns.some((column) => column.name === "user_id");
  const hasClaimedBy = ticketColumns.some((column) => column.name === "claimed_by");
  const hasClaimedAt = ticketColumns.some((column) => column.name === "claimed_at");
  const hasUpdatedAt = ticketColumns.some((column) => column.name === "updated_at");

  if (!hasSubject) await run("ALTER TABLE tickets ADD COLUMN subject TEXT");
  if (!hasStatus) await run("ALTER TABLE tickets ADD COLUMN status TEXT DEFAULT 'open'");
  if (!hasPriority) await run("ALTER TABLE tickets ADD COLUMN priority TEXT DEFAULT 'medium'");
  if (!hasUserId) await run("ALTER TABLE tickets ADD COLUMN user_id INTEGER");
  if (!hasClaimedBy) await run("ALTER TABLE tickets ADD COLUMN claimed_by INTEGER");
  if (!hasClaimedAt) await run("ALTER TABLE tickets ADD COLUMN claimed_at TIMESTAMP");
  if (!hasUpdatedAt) await run("ALTER TABLE tickets ADD COLUMN updated_at TIMESTAMP");

  // Demo accounts for quick exam login.
  const demoUser = await ensureUser("student", "student123", "user");
  await ensureUser("admin", "admin123", "admin");

  await run(
    "UPDATE tickets SET subject = COALESCE(NULLIF(TRIM(subject), ''), substr(COALESCE(message, ''), 1, 70)) WHERE subject IS NULL OR TRIM(subject) = ''"
  );
  await run("UPDATE tickets SET status = 'open' WHERE status IS NULL OR TRIM(status) = ''");
  await run("UPDATE tickets SET priority = 'medium' WHERE priority IS NULL OR TRIM(priority) = ''");
  await run("UPDATE tickets SET updated_at = COALESCE(updated_at, created_at, CURRENT_TIMESTAMP)");
  await run("UPDATE tickets SET user_id = ? WHERE user_id IS NULL", [demoUser.id]);
  await run("UPDATE tickets SET name = ? WHERE (name IS NULL OR TRIM(name) = '')", [demoUser.username]);
}

function requireAuth(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ success: false, error: "Innlogging kreves." });
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (req.session.user.role !== "admin") {
    return res.status(403).json({ success: false, error: "Administratorrolle kreves." });
  }
  return next();
}

async function logActivity(ticketId, actorId, action, details = "") {
  await run("INSERT INTO ticket_activity (ticket_id, actor_id, action, details) VALUES (?, ?, ?, ?)", [
    ticketId,
    actorId,
    action,
    details
  ]);
}

async function getTicketById(ticketId) {
  return get(
    `
      SELECT
        t.id,
        t.subject,
        t.name,
        t.message,
        t.status,
        t.priority,
        t.user_id,
        t.claimed_by,
        t.claimed_at,
        t.created_at,
        t.updated_at,
        owner.username AS owner_username,
        claimer.username AS claimed_by_username
      FROM tickets t
      LEFT JOIN users owner ON owner.id = t.user_id
      LEFT JOIN users claimer ON claimer.id = t.claimed_by
      WHERE t.id = ?
    `,
    [ticketId]
  );
}

function asyncRoute(handler) {
  return (req, res) => {
    handler(req, res).catch((err) => {
      console.error("Request error:", err.message);
      res.status(500).json({ success: false, error: "Serverfeil." });
    });
  };
}

app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "exam-support-secret-change-this",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 8
    }
  })
);
app.use(express.static(path.join(__dirname, "public")));

app.post(
  "/login",
  asyncRoute(async (req, res) => {
    const username = typeof req.body.username === "string" ? req.body.username.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";

    if (!username || !password) {
      return res.status(400).json({ success: false, error: "Brukernavn og passord er påkrevd." });
    }

    const user = await get("SELECT id, username, role, password_hash FROM users WHERE username = ?", [username]);
    if (!user) {
      return res.status(401).json({ success: false, error: "Ugyldig innloggingsinformasjon." });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ success: false, error: "Ugyldig innloggingsinformasjon." });
    }

    req.session.user = { id: user.id, username: user.username, role: user.role };
    return res.json({ success: true, user: req.session.user });
  })
);

app.post(
  "/logout",
  asyncRoute(async (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ success: false, error: "Kunne ikke logge ut." });
      }
      return res.json({ success: true });
    });
  })
);

app.get(
  "/me",
  asyncRoute(async (req, res) => {
    if (!req.session.user) {
      return res.status(401).json({ success: false, error: "Ikke logget inn." });
    }
    return res.json({ success: true, user: req.session.user });
  })
);

app.post(
  "/submit-ticket",
  requireAuth,
  asyncRoute(async (req, res) => {
    const subject = typeof req.body.subject === "string" ? req.body.subject.trim() : "";
    const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
    const priorityRaw = typeof req.body.priority === "string" ? req.body.priority.trim().toLowerCase() : "medium";
    const priority = isValidPriority(priorityRaw) ? priorityRaw : null;

    if (!subject) {
      return res.status(400).json({ success: false, error: "Emne er påkrevd." });
    }
    if (!message) {
      return res.status(400).json({ success: false, error: "Melding er påkrevd." });
    }
    if (subject.length > 120) {
      return res.status(400).json({ success: false, error: "Emnet er for langt." });
    }
    if (message.length > 2000) {
      return res.status(400).json({ success: false, error: "Meldingen er for lang." });
    }
    if (!priority) {
      return res.status(400).json({ success: false, error: "Ugyldig prioritet." });
    }

    const name = req.session.user.username;
    const result = await run(
      "INSERT INTO tickets (subject, name, message, status, priority, user_id, updated_at) VALUES (?, ?, ?, 'open', ?, ?, CURRENT_TIMESTAMP)",
      [subject, name, message, priority, req.session.user.id]
    );

    await logActivity(
      result.lastID,
      req.session.user.id,
      "ticket_created",
      `Sak opprettet med prioritet ${priorityLabelForActivity(priority)}.`
    );

    return res.status(201).json({
      success: true,
      ticket: { id: result.lastID, subject, name, message, status: "open", priority, owner_username: name }
    });
  })
);

app.get(
  "/tickets/summary",
  requireAuth,
  asyncRoute(async (req, res) => {
    const isAdmin = req.session.user.role === "admin";

    if (isAdmin) {
      const row = await get(
        `
          SELECT
            SUM(CASE WHEN status != 'resolved' THEN 1 ELSE 0 END) AS open_tickets,
            SUM(CASE WHEN status != 'resolved' AND claimed_by IS NULL THEN 1 ELSE 0 END) AS unassigned_tickets,
            SUM(CASE WHEN status != 'resolved' AND claimed_by = ? THEN 1 ELSE 0 END) AS claimed_by_me,
            SUM(CASE WHEN status = 'resolved' AND DATE(updated_at) = DATE('now') THEN 1 ELSE 0 END) AS resolved_today
          FROM tickets
        `,
        [req.session.user.id]
      );

      return res.json({
        success: true,
        summary: {
          open_tickets: row?.open_tickets || 0,
          unassigned_tickets: row?.unassigned_tickets || 0,
          claimed_by_me: row?.claimed_by_me || 0,
          resolved_today: row?.resolved_today || 0
        }
      });
    }

    const row = await get(
      `
        SELECT
          SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS my_open,
          SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS my_in_progress,
          SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS my_resolved,
          COUNT(*) AS my_total
        FROM tickets
        WHERE user_id = ?
      `,
      [req.session.user.id]
    );

    return res.json({
      success: true,
      summary: {
        my_open: row?.my_open || 0,
        my_in_progress: row?.my_in_progress || 0,
        my_resolved: row?.my_resolved || 0,
        my_total: row?.my_total || 0
      }
    });
  })
);

app.get(
  "/tickets",
  requireAuth,
  asyncRoute(async (req, res) => {
    const isAdmin = req.session.user.role === "admin";
    const status = typeof req.query.status === "string" ? req.query.status.trim().toLowerCase() : "";
    const priority = typeof req.query.priority === "string" ? req.query.priority.trim().toLowerCase() : "";
    const queue = typeof req.query.queue === "string" ? req.query.queue.trim().toLowerCase() : "all";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    const where = [];
    const params = [];

    if (!isAdmin) {
      where.push("t.user_id = ?");
      params.push(req.session.user.id);
    } else {
      if (queue === "mine") {
        where.push("t.claimed_by = ?");
        params.push(req.session.user.id);
      } else if (queue === "unassigned") {
        where.push("t.claimed_by IS NULL");
      } else if (queue === "open") {
        where.push("t.status != 'resolved'");
      } else if (queue === "resolved") {
        where.push("t.status = 'resolved'");
      }
    }

    if (isValidStatus(status)) {
      where.push("t.status = ?");
      params.push(status);
    }
    if (isValidPriority(priority)) {
      where.push("t.priority = ?");
      params.push(priority);
    }
    if (search) {
      const escaped = `%${escapeLike(search)}%`;
      where.push("(t.subject LIKE ? ESCAPE '\\' OR t.message LIKE ? ESCAPE '\\' OR owner.username LIKE ? ESCAPE '\\')");
      params.push(escaped, escaped, escaped);
    }

    const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const sql = `
      SELECT
        t.id,
        t.subject,
        t.name,
        t.message,
        t.status,
        t.priority,
        t.created_at,
        t.updated_at,
        t.claimed_at,
        owner.username AS owner_username,
        claimer.username AS claimed_by_username
      FROM tickets t
      LEFT JOIN users owner ON owner.id = t.user_id
      LEFT JOIN users claimer ON claimer.id = t.claimed_by
      ${whereClause}
      ORDER BY
        CASE t.status
          WHEN 'open' THEN 1
          WHEN 'in_progress' THEN 2
          ELSE 3
        END,
        t.updated_at DESC
    `;

    const rows = await all(sql, params);
    return res.json({ success: true, tickets: rows });
  })
);

app.get(
  "/tickets/:id",
  requireAuth,
  asyncRoute(async (req, res) => {
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ success: false, error: "Ugyldig saks-ID." });
    }

    const ticket = await getTicketById(ticketId);
    if (!ticket) {
      return res.status(404).json({ success: false, error: "Fant ikke saken." });
    }
    if (req.session.user.role !== "admin" && ticket.user_id !== req.session.user.id) {
      return res.status(403).json({ success: false, error: "Tilgang nektet." });
    }

    const comments = await all(
      `
        SELECT
          c.id,
          c.message,
          c.created_at,
          u.username,
          u.role
        FROM ticket_comments c
        INNER JOIN users u ON u.id = c.user_id
        WHERE c.ticket_id = ?
        ORDER BY c.created_at ASC
      `,
      [ticketId]
    );

    const activity = await all(
      `
        SELECT
          a.id,
          a.action,
          a.details,
          a.created_at,
          u.username AS actor_username,
          u.role AS actor_role
        FROM ticket_activity a
        LEFT JOIN users u ON u.id = a.actor_id
        WHERE a.ticket_id = ?
        ORDER BY a.created_at DESC
      `,
      [ticketId]
    );

    return res.json({ success: true, ticket, comments, activity });
  })
);

app.post(
  "/tickets/:id/comments",
  requireAuth,
  asyncRoute(async (req, res) => {
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ success: false, error: "Ugyldig saks-ID." });
    }

    const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
    if (!message) {
      return res.status(400).json({ success: false, error: "Kommentarmelding er påkrevd." });
    }
    if (message.length > 1500) {
      return res.status(400).json({ success: false, error: "Kommentaren er for lang." });
    }

    const ticket = await getTicketById(ticketId);
    if (!ticket) {
      return res.status(404).json({ success: false, error: "Fant ikke saken." });
    }
    if (req.session.user.role !== "admin" && ticket.user_id !== req.session.user.id) {
      return res.status(403).json({ success: false, error: "Tilgang nektet." });
    }

    const commentResult = await run("INSERT INTO ticket_comments (ticket_id, user_id, message) VALUES (?, ?, ?)", [
      ticketId,
      req.session.user.id,
      message
    ]);

    await run("UPDATE tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [ticketId]);
    await logActivity(ticketId, req.session.user.id, "comment_added", "La til en ny kommentar.");

    const createdComment = await get(
      `
        SELECT
          c.id,
          c.message,
          c.created_at,
          u.username,
          u.role
        FROM ticket_comments c
        INNER JOIN users u ON u.id = c.user_id
        WHERE c.id = ?
      `,
      [commentResult.lastID]
    );

    return res.status(201).json({ success: true, comment: createdComment });
  })
);

app.patch(
  "/tickets/:id/admin",
  requireAuth,
  requireAdmin,
  asyncRoute(async (req, res) => {
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ success: false, error: "Ugyldig saks-ID." });
    }

    const ticket = await getTicketById(ticketId);
    if (!ticket) {
      return res.status(404).json({ success: false, error: "Fant ikke saken." });
    }

    const nextStatus =
      typeof req.body.status === "string" ? req.body.status.trim().toLowerCase() : ticket.status;
    const nextPriority =
      typeof req.body.priority === "string" ? req.body.priority.trim().toLowerCase() : ticket.priority;

    if (!isValidStatus(nextStatus)) {
      return res.status(400).json({ success: false, error: "Ugyldig status." });
    }
    if (!isValidPriority(nextPriority)) {
      return res.status(400).json({ success: false, error: "Ugyldig prioritet." });
    }

    await run("UPDATE tickets SET status = ?, priority = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [
      nextStatus,
      nextPriority,
      ticketId
    ]);

    if (ticket.status !== nextStatus) {
      await logActivity(
        ticketId,
        req.session.user.id,
        "status_changed",
        `${statusLabelForActivity(ticket.status)} -> ${statusLabelForActivity(nextStatus)}`
      );
    }
    if (ticket.priority !== nextPriority) {
      await logActivity(
        ticketId,
        req.session.user.id,
        "priority_changed",
        `${priorityLabelForActivity(ticket.priority)} -> ${priorityLabelForActivity(nextPriority)}`
      );
    }

    return res.json({ success: true, message: "Sak oppdatert." });
  })
);

app.post(
  "/tickets/:id/claim",
  requireAuth,
  requireAdmin,
  asyncRoute(async (req, res) => {
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ success: false, error: "Ugyldig saks-ID." });
    }

    const ticket = await get("SELECT id, claimed_by, status FROM tickets WHERE id = ?", [ticketId]);
    if (!ticket) {
      return res.status(404).json({ success: false, error: "Fant ikke saken." });
    }
    if (ticket.claimed_by) {
      return res.status(409).json({ success: false, error: "Saken er allerede tildelt." });
    }

    await run(
      `
        UPDATE tickets
        SET
          claimed_by = ?,
          claimed_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP,
          status = CASE WHEN status = 'open' THEN 'in_progress' ELSE status END
        WHERE id = ?
      `,
      [req.session.user.id, ticketId]
    );

    await logActivity(ticketId, req.session.user.id, "ticket_claimed", "Sak tildelt av support.");
    if (ticket.status === "open") {
      await logActivity(ticketId, req.session.user.id, "status_changed", "åpen -> under arbeid");
    }

    return res.json({ success: true, message: "Sak tildelt." });
  })
);

app.get("/ticket/:id", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "ticket.html"));
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Supportappen kjører på http://localhost:${PORT}`);
      console.log("Demoinnlogging: student/student123 (bruker), admin/admin123 (administrator)");
    });
  })
  .catch((err) => {
    console.error("Startup error:", err.message);
    process.exit(1);
  });

