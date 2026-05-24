const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
app.use(express.json());

const DB_FILE = path.join(__dirname, 'licenses.json');

function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ licenses: {} }, null, 2));
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

// Generate a license key
function generateKey() {
  const part = () => crypto.randomBytes(4).toString('hex').toUpperCase();
  return `NORI-${part()}-${part()}-${part()}`;
}

// ─── Verify License ────────────────────────────────────────────────────────────
app.post('/api/verify', (req, res) => {
  const { key, machine_id, guild_id } = req.body;

  if (!key) return res.json({ valid: false, message: 'No license key provided.' });

  const db = loadDB();
  const license = db.licenses[key];

  if (!license) return res.json({ valid: false, message: 'Invalid license key.' });

  if (license.revoked) return res.json({ valid: false, message: 'License has been revoked.' });

  // Lock to first machine that uses this key
  if (!license.machine_id) {
    license.machine_id = machine_id;
    license.activated_at = new Date().toISOString();
    license.last_seen = new Date().toISOString();
    saveDB(db);
    return res.json({ valid: true, message: `Welcome! License activated.` });
  }

  if (license.machine_id !== machine_id) {
    return res.json({ valid: false, message: 'License already used on another machine.' });
  }

  license.last_seen = new Date().toISOString();
  saveDB(db);
  return res.json({ valid: true, message: `License valid.` });
});

// ─── Admin: Add License ────────────────────────────────────────────────────────
app.post('/admin/add', (req, res) => {
  const { admin_password, custom_key } = req.body;
  const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'nori_admin_2024';

  if (admin_password !== ADMIN_PASS) return res.status(403).json({ error: 'Unauthorized' });

  const db = loadDB();
  const key = custom_key || generateKey();
  db.licenses[key] = {
    created_at: new Date().toISOString(),
    revoked: false,
    machine_id: null,
    activated_at: null,
    last_seen: null
  };
  saveDB(db);
  return res.json({ success: true, key });
});

// ─── Admin: Revoke License ─────────────────────────────────────────────────────
app.post('/admin/revoke', (req, res) => {
  const { admin_password, key } = req.body;
  const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'nori_admin_2024';

  if (admin_password !== ADMIN_PASS) return res.status(403).json({ error: 'Unauthorized' });

  const db = loadDB();
  if (!db.licenses[key]) return res.status(404).json({ error: 'Key not found' });

  db.licenses[key].revoked = true;
  saveDB(db);
  return res.json({ success: true, message: `License ${key} revoked.` });
});

// ─── Admin: List All ───────────────────────────────────────────────────────────
app.get('/admin/list', (req, res) => {
  const admin_password = req.query.password;
  const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'nori_admin_2024';

  if (admin_password !== ADMIN_PASS) return res.status(403).json({ error: 'Unauthorized' });

  const db = loadDB();
  return res.json(db.licenses);
});

app.get('/', (req, res) => res.json({ status: 'Nori License Server running' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`License server running on port ${PORT}`));
