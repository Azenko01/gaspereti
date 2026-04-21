require("dotenv").config();

const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mysql = require("mysql2/promise");
const Stripe = require("stripe");
const rateLimit = require("express-rate-limit");

const app = express();
const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

const PORT = Number(process.env.PORT || 4000);
if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is required");
}
const JWT_SECRET = process.env.JWT_SECRET;
const FRONTEND_BASE_URL = process.env.FRONTEND_BASE_URL || `http://localhost:${PORT}`;
const RESERVATION_MINUTES = 10;
const PRICE_CENTS = 25000;
const SPECIAL_NUMBERS = [1, 7, 69, 100, 666, 777, 1000];

const db = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "luxury_drop",
  connectionLimit: 10
});

app.use((req, res, next) => {
  if (req.originalUrl === "/api/payments/webhook") return next();
  return express.json()(req, res, next);
});
app.use(express.static(path.join(__dirname, "..", "public")));
app.use(
  "/api",
  rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-7",
    legacyHeaders: false
  })
);

function createToken(user) {
  return jwt.sign(
    { userId: user.id, email: user.email, isAdmin: Boolean(user.is_admin) },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function authRequired(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

function adminRequired(req, res, next) {
  if (!req.user?.isAdmin) return res.status(403).json({ error: "Admin required" });
  next();
}

async function releaseExpiredReservations() {
  await db.execute(
    `UPDATE numbers
     SET status = 'free', user_id = NULL, reserved_until = NULL
     WHERE status = 'reserved' AND reserved_until IS NOT NULL AND reserved_until < NOW()`
  );
}

setInterval(() => {
  releaseExpiredReservations().catch(() => {});
}, 60 * 1000);

app.get("/api/health", async (_req, res) => {
  await releaseExpiredReservations();
  return res.json({ status: "ok" });
});

app.post("/api/auth/register", async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const normalizedPassword = typeof password === "string" ? password : "";
  if (!normalizedEmail || !normalizedPassword || normalizedPassword.length < 6) {
    return res.status(400).json({ error: "Valid email and password (min 6 chars) required." });
  }

  const hash = await bcrypt.hash(normalizedPassword, 10);
  try {
    const [result] = await db.execute(
      "INSERT INTO users (email, password) VALUES (?, ?)",
      [normalizedEmail, hash]
    );
    const user = { id: result.insertId, email: normalizedEmail, is_admin: 0 };
    return res.status(201).json({ token: createToken(user), user: { email: user.email } });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "Email already registered." });
    }
    return res.status(500).json({ error: "Registration failed." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const normalizedPassword = typeof password === "string" ? password : "";
  if (!normalizedEmail || !normalizedPassword) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  const [rows] = await db.execute("SELECT * FROM users WHERE email = ?", [normalizedEmail]);
  const user = rows[0];
  if (!user) return res.status(401).json({ error: "Invalid credentials." });

  const ok = await bcrypt.compare(normalizedPassword, user.password);
  if (!ok) return res.status(401).json({ error: "Invalid credentials." });

  return res.json({
    token: createToken(user),
    user: { id: user.id, email: user.email, isAdmin: Boolean(user.is_admin) }
  });
});

app.get("/api/me", authRequired, async (req, res) => {
  const [owned] = await db.execute(
    `SELECT n.id, n.number, n.status, n.reserved_until, o.payment_status
     FROM numbers n
     LEFT JOIN orders o ON o.number_id = n.id AND o.user_id = ?
     WHERE n.user_id = ?
     ORDER BY n.number ASC`,
    [req.user.userId, req.user.userId]
  );
  res.json({ user: req.user, numbers: owned });
});

app.get("/api/numbers", async (_req, res) => {
  await releaseExpiredReservations();
  const [rows] = await db.execute(
    `SELECT id, number, status, user_id IS NOT NULL AS is_taken, reserved_until
     FROM numbers
     ORDER BY number ASC`
  );
  const left = rows.filter((n) => n.status === "free").length;
  res.json({
    total: 1000,
    left,
    specialNumbers: SPECIAL_NUMBERS,
    numbers: rows
  });
});

app.post("/api/numbers/:number/reserve", authRequired, async (req, res) => {
  const target = Number(req.params.number);
  if (!Number.isInteger(target) || target < 1 || target > 1000) {
    return res.status(400).json({ error: "Invalid number." });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute(
      `UPDATE numbers
       SET status = 'free', user_id = NULL, reserved_until = NULL
       WHERE status = 'reserved' AND reserved_until IS NOT NULL AND reserved_until < NOW()`
    );

    const [rows] = await conn.execute(
      "SELECT * FROM numbers WHERE number = ? FOR UPDATE",
      [target]
    );
    const item = rows[0];
    if (!item) {
      await conn.rollback();
      return res.status(404).json({ error: "Number not found." });
    }
    if (item.status !== "free") {
      await conn.rollback();
      return res.status(409).json({ error: "Number is not available." });
    }

    await conn.execute(
      `UPDATE numbers
       SET status = 'reserved', user_id = ?, reserved_until = DATE_ADD(NOW(), INTERVAL ? MINUTE)
       WHERE id = ?`,
      [req.user.userId, RESERVATION_MINUTES, item.id]
    );

    await conn.execute(
      `INSERT INTO orders (user_id, number_id, payment_status)
       VALUES (?, ?, 'pending')`,
      [req.user.userId, item.id]
    );

    await conn.commit();
    return res.json({
      ok: true,
      message: `#${target} reserved for ${RESERVATION_MINUTES} minutes.`,
      reservedUntilMinutes: RESERVATION_MINUTES
    });
  } catch {
    await conn.rollback();
    return res.status(500).json({ error: "Reservation failed." });
  } finally {
    conn.release();
  }
});

app.post("/api/payments/create-checkout-session", authRequired, async (req, res) => {
  if (!stripe) {
    return res.status(500).json({ error: "Stripe is not configured." });
  }

  const { number } = req.body;
  const target = Number(number);
  const [rows] = await db.execute("SELECT * FROM numbers WHERE number = ?", [target]);
  const n = rows[0];
  if (!n || n.status !== "reserved" || n.user_id !== req.user.userId) {
    return res.status(400).json({ error: "You must reserve this number first." });
  }

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["card"],
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: PRICE_CENTS,
          product_data: {
            name: `GASPERETY Number #${target}`,
            description: "Digital collectible identity + physical garment"
          }
        }
      }
    ],
    success_url: `${FRONTEND_BASE_URL}/dashboard.html?status=success`,
    cancel_url: `${FRONTEND_BASE_URL}/dashboard.html?status=cancelled`,
    metadata: {
      user_id: String(req.user.userId),
      number_id: String(n.id)
    }
  });

  await db.execute(
    "UPDATE orders SET stripe_checkout_session_id = ? WHERE user_id = ? AND number_id = ? AND payment_status = 'pending' ORDER BY id DESC LIMIT 1",
    [session.id, req.user.userId, n.id]
  );

  return res.json({ url: session.url });
});

app.post("/api/payments/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
    return res.status(400).send("Stripe webhook not configured");
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch {
    return res.status(400).send("Invalid signature");
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const numberId = Number(session.metadata.number_id);
    const userId = Number(session.metadata.user_id);
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute(
        `UPDATE numbers
         SET status = 'sold', reserved_until = NULL
         WHERE id = ? AND user_id = ?`,
        [numberId, userId]
      );
      await conn.execute(
        `UPDATE orders
         SET payment_status = 'paid'
         WHERE stripe_checkout_session_id = ?`,
        [session.id]
      );
      await conn.commit();
    } catch {
      await conn.rollback();
    } finally {
      conn.release();
    }
  }

  return res.json({ received: true });
});

app.get("/api/activity/live", async (_req, res) => {
  const [rows] = await db.execute(
    `SELECT
      CASE
        WHEN o.payment_status = 'paid' THEN CONCAT('User bought #', n.number)
        ELSE CONCAT('User reserved #', n.number)
      END AS message,
      o.created_at
     FROM orders o
     JOIN numbers n ON n.id = o.number_id
     ORDER BY o.created_at DESC
     LIMIT 8`
  );
  res.json(rows);
});

app.get("/api/admin/overview", authRequired, adminRequired, async (_req, res) => {
  const [[userCount]] = await db.execute("SELECT COUNT(*) AS count FROM users");
  const [[stats]] = await db.execute(
    `SELECT
       SUM(status = 'free') AS free_count,
       SUM(status = 'reserved') AS reserved_count,
       SUM(status = 'sold') AS sold_count
     FROM numbers`
  );
  const [recentOrders] = await db.execute(
    `SELECT o.id, u.email, n.number, o.payment_status, o.created_at
     FROM orders o
     JOIN users u ON u.id = o.user_id
     JOIN numbers n ON n.id = o.number_id
     ORDER BY o.created_at DESC
     LIMIT 30`
  );
  res.json({
    users: userCount.count,
    numbers: stats,
    recentOrders
  });
});

app.get("/api/admin/numbers", authRequired, adminRequired, async (_req, res) => {
  const [rows] = await db.execute(
    `SELECT n.number, n.status, n.reserved_until, u.email
     FROM numbers n
     LEFT JOIN users u ON u.id = n.user_id
     ORDER BY n.number ASC`
  );
  res.json({ numbers: rows });
});

app.patch("/api/admin/numbers/:number", authRequired, adminRequired, async (req, res) => {
  const target = Number(req.params.number);
  const { status } = req.body;
  const valid = ["free", "reserved", "sold"];
  if (!valid.includes(status)) return res.status(400).json({ error: "Invalid status." });

  const updateUser = status === "free" ? null : req.user.userId;
  const reserveUntil = status === "reserved" ? new Date(Date.now() + RESERVATION_MINUTES * 60000) : null;
  await db.execute(
    `UPDATE numbers
     SET status = ?, user_id = ?, reserved_until = ?
     WHERE number = ?`,
    [status, updateUser, reserveUntil, target]
  );
  res.json({ ok: true });
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

module.exports = app;
