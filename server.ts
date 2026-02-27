import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database("complaints.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'student' -- 'student' or 'admin'
  );

  CREATE TABLE IF NOT EXISTS complaints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT DEFAULT 'pending', -- 'pending', 'in-progress', 'resolved'
    response TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES users(id)
  );
`);

// Seed Admin if not exists
const adminExists = db.prepare("SELECT * FROM users WHERE role = 'admin'").get();
if (!adminExists) {
  db.prepare("INSERT INTO users (email, password, role) VALUES (?, ?, ?)").run(
    "admin@college.edu",
    "admin123",
    "admin"
  );
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // --- API Routes ---

  // Auth
  app.post("/api/login", (req, res) => {
    const { email, password } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE email = ? AND password = ?").get(email, password) as any;
    if (user) {
      res.json({ success: true, user: { id: user.id, email: user.email, role: user.role } });
    } else {
      res.status(401).json({ success: false, message: "Invalid credentials" });
    }
  });

  app.post("/api/register", (req, res) => {
    const { email, password } = req.body;
    try {
      const result = db.prepare("INSERT INTO users (email, password) VALUES (?, ?)").run(email, password);
      res.json({ success: true, userId: result.lastInsertRowid });
    } catch (error) {
      res.status(400).json({ success: false, message: "Email already exists" });
    }
  });

  // Complaints
  app.post("/api/complaints", (req, res) => {
    const { studentId, category, description } = req.body;
    db.prepare("INSERT INTO complaints (student_id, category, description) VALUES (?, ?, ?)").run(studentId, category, description);
    res.json({ success: true });
  });

  app.get("/api/complaints/student/:id", (req, res) => {
    const complaints = db.prepare("SELECT * FROM complaints WHERE student_id = ? ORDER BY created_at DESC").all(req.params.id);
    res.json(complaints);
  });

  app.get("/api/complaints/admin", (req, res) => {
    const complaints = db.prepare(`
      SELECT c.*, u.email as student_email 
      FROM complaints c 
      JOIN users u ON c.student_id = u.id 
      ORDER BY created_at DESC
    `).all();
    res.json(complaints);
  });

  app.patch("/api/complaints/:id", (req, res) => {
    const { status, response } = req.body;
    db.prepare("UPDATE complaints SET status = ?, response = ? WHERE id = ?").run(status, response, req.params.id);
    res.json({ success: true });
  });

  // --- Vite Middleware ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
