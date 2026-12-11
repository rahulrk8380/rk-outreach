import express from 'express';
import { db, ensureUserSettings, logActivity } from '../db.js';
import { hashPassword, verifyPassword, signSessionToken } from '../crypto.js';
import {
  requireAuth,
  setSessionCookie,
  clearSessionCookie,
} from '../middleware/auth.js';

const router = express.Router();

router.post('/register', (req, res) => {
  const { name, email, company = '', password } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const passwordHash = hashPassword(password);
  const result = db
    .prepare(`INSERT INTO users (name, email, company, password_hash, role) VALUES (?, ?, ?, ?, 'owner')`)
    .run(name.trim(), normalizedEmail, company.trim(), passwordHash);

  const userId = Number(result.lastInsertRowid);
  ensureUserSettings(userId);
  logActivity(userId, {
    channel: 'system',
    action: 'Account created',
    status: 'success',
    details: `Registered workspace account for ${normalizedEmail}`,
  });

  const user = db
    .prepare(`SELECT id, name, email, company, role, created_at FROM users WHERE id = ?`)
    .get(userId);
  const token = signSessionToken({ userId: user.id });
  setSessionCookie(res, token);
  return res.status(201).json({ user });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email?.trim() || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const userRow = db
    .prepare(`SELECT * FROM users WHERE email = ?`)
    .get(normalizedEmail);

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  ensureUserSettings(userRow.id);
  const token = signSessionToken({ userId: userRow.id });
  setSessionCookie(res, token);

  const { password_hash, ...user } = userRow;
  return res.json({ user });
});

router.post('/demo', (_req, res) => {
  const demoUser = db
    .prepare(`SELECT * FROM users WHERE email IN ('admin@rkoutreach.app', 'admin@reachflow.app') ORDER BY id ASC LIMIT 1`)
    .get();
  if (!demoUser) {
    return res.status(404).json({ error: 'Demo workspace account is not enabled.' });
  }
  ensureUserSettings(demoUser.id);
  const token = signSessionToken({ userId: demoUser.id });
  setSessionCookie(res, token);
  const { password_hash, ...user } = demoUser;
  return res.json({ user });
});

router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  return res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

router.put('/profile', requireAuth, (req, res) => {
  const { name, company = '' } = req.body || {};
  if (!name?.trim()) {
    return res.status(400).json({ error: 'Name is required.' });
  }
  db.prepare(`UPDATE users SET name = ?, company = ? WHERE id = ?`).run(
    name.trim(),
    company.trim(),
    req.user.id
  );
  const user = db
    .prepare(`SELECT id, name, email, company, role, created_at FROM users WHERE id = ?`)
    .get(req.user.id);
  logActivity(req.user.id, {
    channel: 'system',
    action: 'Profile updated',
    status: 'info',
    details: `Updated account name/company for ${user.email}`,
  });
  return res.json({ user });
});

router.put('/password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current and new passwords are required.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  const userRow = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(req.user.id);
  if (!verifyPassword(currentPassword, userRow.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  const newHash = hashPassword(newPassword);
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(newHash, req.user.id);
  logActivity(req.user.id, {
    channel: 'system',
    action: 'Password changed',
    status: 'success',
    details: 'User updated account password.',
  });
  return res.json({ ok: true });
});

export default router;
