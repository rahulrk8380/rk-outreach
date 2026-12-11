import { db } from '../db.js';
import { verifySessionToken } from '../crypto.js';

export const SESSION_COOKIE_NAME = 'rf_session';

export function parseCookies(cookieHeader = '') {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        cookies[k] = decodeURIComponent(v);
      } catch {
        cookies[k] = v;
      }
    }
  }
  return cookies;
}

export function requireAuth(req, res, next) {
  const cookies = parseCookies(req.headers.cookie);
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  const token = cookies[SESSION_COOKIE_NAME] || bearer;
  const payload = verifySessionToken(token);
  if (!payload || !payload.userId) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const user = db
    .prepare(`SELECT id, name, email, company, role, created_at FROM users WHERE id = ?`)
    .get(payload.userId);
  if (!user) {
    return res.status(401).json({ error: 'User session is no longer valid' });
  }
  req.user = user;
  next();
}

export function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 7}`,
  ];
  if (isProd && process.env.COOKIE_SECURE === 'true') {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}
