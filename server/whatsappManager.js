import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason,
  Browsers,
} from '@whiskeysockets/baileys';
import {
  db,
  logActivity,
  normalizePhone,
  getUserDefaultCountryCode,
  inferCountryCodeFromPhone,
  reNormalizeUserLeads,
} from './db.js';
import { parseCookies, SESSION_COOKIE_NAME } from './middleware/auth.js';
import { verifySessionToken } from './crypto.js';

const BASE_DATA_DIR = process.env.REACHFLOW_DB_PATH
  ? path.dirname(process.env.REACHFLOW_DB_PATH)
  : path.resolve(process.cwd(), 'data');
const AUTH_ROOT_DIR = path.join(BASE_DATA_DIR, 'whatsapp-auth');

const silentLogger = pino({ level: 'silent' });

// Map<number, SessionState>
const sessions = new Map();
let ioInstance = null;
let cachedVersion = null;

function getSessionDir(userId) {
  return path.join(AUTH_ROOT_DIR, `user-${userId}`);
}

function getOrCreateState(userId) {
  if (!sessions.has(userId)) {
    sessions.set(userId, {
      userId,
      sock: null,
      status: 'Disconnected',
      qrDataUrl: '',
      qrExpiresAt: null,
      phoneNumber: '',
      displayName: '',
      error: '',
      reconnectAttempts: 0,
      qrTimer: null,
      reconnectTimer: null,
      manualDisconnect: false,
      connecting: false,
    });
  }
  return sessions.get(userId);
}

function clearTimers(state) {
  if (state.qrTimer) {
    clearTimeout(state.qrTimer);
    state.qrTimer = null;
  }
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
}

function extractPhoneFromJid(jid = '') {
  const userPart = String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
  return userPart ? `+${userPart}` : '';
}

function persistConnectedAccount(userId, phoneNumber, displayName) {
  try {
    const existing = db
      .prepare(`SELECT default_country_code FROM settings WHERE user_id = ?`)
      .get(userId);
    const inferredCc = inferCountryCodeFromPhone(phoneNumber);
    const shouldUpdateCc =
      Boolean(inferredCc) && (!existing?.default_country_code || existing.default_country_code === '1');

    db.prepare(
      `UPDATE settings SET
        whatsapp_verified_number = ?,
        whatsapp_verified_name = ?,
        whatsapp_verified_at = ?,
        default_country_code = CASE WHEN ? != '' THEN ? ELSE default_country_code END,
        updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      phoneNumber,
      displayName,
      phoneNumber ? new Date().toISOString() : '',
      shouldUpdateCc ? inferredCc : '',
      shouldUpdateCc ? inferredCc : '',
      userId
    );

    if (shouldUpdateCc && inferredCc !== '1') {
      reNormalizeUserLeads(userId);
    }
  } catch {
    // Ignore if user row doesn't exist
  }
}

export function getWhatsAppStatus(userId) {
  const state = getOrCreateState(Number(userId));
  return {
    status: state.status,
    connected: state.status === 'Connected' && Boolean(state.sock?.user),
    qrDataUrl: state.qrDataUrl || '',
    qrExpiresAt: state.qrExpiresAt || null,
    phoneNumber: state.phoneNumber || '',
    displayName: state.displayName || '',
    error: state.error || '',
  };
}

function emitStatus(userId) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit('whatsapp:status', getWhatsAppStatus(userId));
}

export function emitSendProgress(userId, payload) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit('whatsapp:send-progress', payload);
}

export function emitVerifyProgress(userId, payload) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit('whatsapp:verify-progress', payload);
}

export function emitToUser(userId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}

async function getBaileysVersion() {
  if (cachedVersion) return cachedVersion;
  try {
    const { version } = await fetchLatestBaileysVersion();
    cachedVersion = version;
    return version;
  } catch {
    return [2, 3000, 1015901307];
  }
}

async function closeSocketOnly(state) {
  clearTimers(state);
  if (state.sock) {
    try {
      state.sock.ev.removeAllListeners();
      state.sock.end(undefined);
    } catch {}
    state.sock = null;
  }
}

export async function startWhatsAppSession(userId, { forceFreshQr = false } = {}) {
  const uid = Number(userId);
  const state = getOrCreateState(uid);

  if (state.connecting) {
    return getWhatsAppStatus(uid);
  }

  state.connecting = true;
  state.manualDisconnect = false;
  state.error = '';

  try {
    await closeSocketOnly(state);

    const sessionDir = getSessionDir(uid);
    if (forceFreshQr && fs.existsSync(sessionDir)) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
      persistConnectedAccount(uid, '', '');
    }
    fs.mkdirSync(sessionDir, { recursive: true });

    state.status = 'Connecting';
    state.qrDataUrl = '';
    state.qrExpiresAt = null;
    emitStatus(uid);

    const { state: authState, saveCreds } = await useMultiFileAuthState(sessionDir);
    const version = await getBaileysVersion();

    const sock = makeWASocket({
      version,
      auth: authState,
      logger: silentLogger,
      browser: Browsers.appropriate('Chrome'),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      connectTimeoutMs: 30000,
      keepAliveIntervalMs: 25000,
      retryRequestDelayMs: 500,
    });

    state.sock = sock;

    sock.ev.on('creds.update', async () => {
      try {
        await saveCreds();
      } catch {}
    });

    sock.ev.on('connection.update', async (update) => {
      // Ignore events from stale sockets
      if (state.sock !== sock) return;

      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        clearTimers(state);
        try {
          state.qrDataUrl = await QRCode.toDataURL(qr, {
            width: 280,
            margin: 2,
            color: { dark: '#0f172a', light: '#ffffff' },
          });
        } catch {
          state.qrDataUrl = '';
        }
        state.status = 'Waiting for QR Scan';
        state.qrExpiresAt = Date.now() + 45000;
        state.error = '';
        emitStatus(uid);

        // Mark expired if not scanned or refreshed within 45s
        state.qrTimer = setTimeout(() => {
          if (state.sock === sock && state.status === 'Waiting for QR Scan') {
            state.status = 'QR Code Expired';
            state.qrDataUrl = '';
            state.qrExpiresAt = null;
            emitStatus(uid);
          }
        }, 45000);
      }

      if (connection === 'connecting' && !state.qrDataUrl) {
        state.status = 'Connecting';
        emitStatus(uid);
      }

      if (connection === 'open') {
        clearTimers(state);
        state.qrDataUrl = '';
        state.qrExpiresAt = null;
        state.reconnectAttempts = 0;
        state.error = '';
        state.status = 'Connected';
        state.phoneNumber = extractPhoneFromJid(sock.user?.id || '');
        state.displayName = sock.user?.name || 'WhatsApp Device';

        persistConnectedAccount(uid, state.phoneNumber, state.displayName);
        logActivity(uid, {
          channel: 'whatsapp',
          action: 'WhatsApp paired via QR',
          status: 'success',
          details: `Connected ${state.phoneNumber} (${state.displayName})`,
        });
        emitStatus(uid);
      }

      if (connection === 'close') {
        clearTimers(state);
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const reasonMsg = lastDisconnect?.error?.message || '';
        const wasRegistered = Boolean(authState?.creds?.registered || authState?.creds?.me?.id);

        if (state.manualDisconnect) {
          state.status = 'Disconnected';
          state.qrDataUrl = '';
          state.qrExpiresAt = null;
          emitStatus(uid);
          return;
        }

        // Logged out or unauthorized device removal
        if (
          statusCode === DisconnectReason.loggedOut ||
          statusCode === 401 ||
          statusCode === 403
        ) {
          fs.rmSync(sessionDir, { recursive: true, force: true });
          state.sock = null;
          state.qrDataUrl = '';
          state.qrExpiresAt = null;
          state.phoneNumber = '';
          state.displayName = '';
          persistConnectedAccount(uid, '', '');

          if (!wasRegistered || statusCode === 403) {
            state.status = 'Authentication Failed';
            state.error = reasonMsg || 'WhatsApp authentication failed. Please generate a new QR code.';
          } else {
            state.status = 'Disconnected';
            state.error = 'Device was logged out from WhatsApp mobile. Scan QR code to reconnect.';
          }

          logActivity(uid, {
            channel: 'whatsapp',
            action: 'WhatsApp session ended',
            status: 'warning',
            details: state.error,
          });
          emitStatus(uid);
          return;
        }

        // QR expired before pairing completed -> set expired and auto-refresh once
        if (!wasRegistered && (statusCode === DisconnectReason.timedOut || statusCode === 408)) {
          state.sock = null;
          state.status = 'QR Code Expired';
          state.qrDataUrl = '';
          state.qrExpiresAt = null;
          state.error = 'QR code expired. Generating a fresh QR code...';
          emitStatus(uid);

          if (state.reconnectAttempts < 3) {
            state.reconnectAttempts += 1;
            state.reconnectTimer = setTimeout(() => {
              if (!state.manualDisconnect) {
                startWhatsAppSession(uid).catch(() => {});
              }
            }, 1500);
          }
          return;
        }

        // Connection replaced by another socket instance (e.g. dev reload or duplicate session)
        if (statusCode === DisconnectReason.connectionReplaced || statusCode === 440) {
          state.sock = null;
          state.qrDataUrl = '';
          state.qrExpiresAt = null;
          state.status = 'Disconnected';
          state.error = 'Session paused because another connection opened. Click Reconnect to resume.';
          emitStatus(uid);
          return;
        }

        // Restart required (common right after scanning QR!) or transient drop on registered session
        if (
          statusCode === DisconnectReason.restartRequired ||
          (wasRegistered && state.reconnectAttempts < 12)
        ) {
          state.sock = null;
          state.status = 'Connecting';
          state.reconnectAttempts += 1;
          emitStatus(uid);

          const delay =
            statusCode === DisconnectReason.restartRequired
              ? 600
              : Math.min(15000, 1500 * state.reconnectAttempts);
          state.reconnectTimer = setTimeout(() => {
            if (!state.manualDisconnect) {
              startWhatsAppSession(uid).catch(() => {});
            }
          }, delay);
          return;
        }

        state.sock = null;
        state.qrDataUrl = '';
        state.qrExpiresAt = null;
        state.status = wasRegistered ? 'Disconnected' : 'Authentication Failed';
        state.error = reasonMsg || 'WhatsApp connection closed. Click Reconnect to try again.';
        emitStatus(uid);
      }
    });
  } catch (err) {
    state.status = 'Authentication Failed';
    state.error = err.message || 'Failed to initialize WhatsApp QR session.';
    emitStatus(uid);
  } finally {
    state.connecting = false;
  }

  return getWhatsAppStatus(uid);
}

export async function disconnectWhatsApp(userId, { unlink = true } = {}) {
  const uid = Number(userId);
  const state = getOrCreateState(uid);
  state.manualDisconnect = true;
  clearTimers(state);

  if (state.sock) {
    if (unlink) {
      try {
        await state.sock.logout();
      } catch {}
    }
    try {
      state.sock.ev.removeAllListeners();
      state.sock.end(undefined);
    } catch {}
    state.sock = null;
  }

  if (unlink) {
    const sessionDir = getSessionDir(uid);
    if (fs.existsSync(sessionDir)) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    }
    state.phoneNumber = '';
    state.displayName = '';
    persistConnectedAccount(uid, '', '');
  }

  state.qrDataUrl = '';
  state.qrExpiresAt = null;
  state.reconnectAttempts = 0;
  state.status = 'Disconnected';
  state.error = '';

  logActivity(uid, {
    channel: 'whatsapp',
    action: 'WhatsApp disconnected',
    status: 'info',
    details: unlink ? 'Device unlinked and saved session cleared.' : 'Session paused.',
  });

  emitStatus(uid);
  return getWhatsAppStatus(uid);
}

export async function reconnectWhatsApp(userId) {
  const uid = Number(userId);
  const state = getOrCreateState(uid);
  state.reconnectAttempts = 0;
  const sessionDir = getSessionDir(uid);
  const hasSavedCreds = fs.existsSync(path.join(sessionDir, 'creds.json'));
  return startWhatsAppSession(uid, { forceFreshQr: !hasSavedCreds });
}

export async function checkWhatsAppDeliverability(userId, leadIds = []) {
  const uid = Number(userId);
  const state = getOrCreateState(uid);

  if (state.status !== 'Connected' || !state.sock?.user) {
    throw new Error('WhatsApp is not connected. Pair your device via QR code in Settings → WhatsApp first.');
  }

  const defaultCc = getUserDefaultCountryCode(uid);
  let targetLeads = [];
  if (Array.isArray(leadIds) && leadIds.length > 0) {
    const placeholders = leadIds.map(() => '?').join(',');
    targetLeads = db
      .prepare(
        `SELECT id, name, whatsapp_number, whatsapp_normalized
         FROM leads
         WHERE user_id = ? AND id IN (${placeholders}) AND whatsapp_number != ''`
      )
      .all(uid, ...leadIds.map(Number));
  } else {
    targetLeads = db
      .prepare(
        `SELECT id, name, whatsapp_number, whatsapp_normalized
         FROM leads
         WHERE user_id = ? AND whatsapp_number != ''
         ORDER BY id ASC`
      )
      .all(uid);
  }

  if (!targetLeads.length) {
    return { checked: 0, deliverable: 0, undeliverable: 0, results: [] };
  }

  const updateStmt = db.prepare(
    `UPDATE leads
     SET whatsapp_normalized = ?,
         whatsapp_deliverability = ?,
         whatsapp_deliverability_note = ?,
         whatsapp_checked_at = datetime('now'),
         updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  );

  let deliverable = 0;
  let undeliverable = 0;
  const results = [];

  const validCandidates = [];
  for (const lead of targetLeads) {
    const digits = normalizePhone(lead.whatsapp_number, defaultCc);
    if (!digits || digits.length < 7) {
      updateStmt.run(digits, 'Undeliverable', 'Invalid phone number format', lead.id, uid);
      undeliverable++;
      results.push({
        id: lead.id,
        status: 'Undeliverable',
        note: 'Invalid phone number format',
      });
    } else {
      validCandidates.push({ lead, digits });
    }
  }

  const CHUNK_SIZE = 25;
  for (let i = 0; i < validCandidates.length; i += CHUNK_SIZE) {
    const chunk = validCandidates.slice(i, i + CHUNK_SIZE);
    const queryNumbers = chunk.map((c) => c.digits);
    let lookupResults = [];
    try {
      lookupResults = (await state.sock.onWhatsApp(...queryNumbers)) || [];
    } catch (err) {
      throw new Error(`WhatsApp number verification failed: ${err.message}`);
    }

    const existsByDigits = new Map();
    for (const item of lookupResults) {
      const cleanJidDigits = String(item?.jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
      if (cleanJidDigits) {
        existsByDigits.set(cleanJidDigits, Boolean(item.exists));
      }
    }

    for (const { lead, digits } of chunk) {
      const matched = existsByDigits.has(digits) ? existsByDigits.get(digits) : false;
      const status = matched ? 'Deliverable' : 'Undeliverable';
      const note = matched ? 'Registered on WhatsApp' : 'Not registered on WhatsApp';
      updateStmt.run(digits, status, note, lead.id, uid);
      if (matched) deliverable++;
      else undeliverable++;
      results.push({ id: lead.id, status, note, normalized: digits });
    }

    emitVerifyProgress(uid, {
      total: targetLeads.length,
      done: Math.min(targetLeads.length, results.length),
      deliverable,
      undeliverable,
    });

    if (i + CHUNK_SIZE < validCandidates.length) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  logActivity(uid, {
    channel: 'whatsapp',
    action: 'Checked WhatsApp number deliverability',
    status: 'info',
    details: `Checked ${targetLeads.length} number(s): ${deliverable} Deliverable, ${undeliverable} Undeliverable.`,
  });

  return {
    checked: targetLeads.length,
    deliverable,
    undeliverable,
    results,
  };
}

export async function sendWhatsAppMessage(userId, rawPhoneOrDigits, text, { leadId = null } = {}) {
  const uid = Number(userId);
  const state = getOrCreateState(uid);

  if (state.status !== 'Connected' || !state.sock?.user) {
    throw new Error('WhatsApp is not connected. Pair your device via QR code in Settings → WhatsApp.');
  }

  const defaultCc = getUserDefaultCountryCode(uid);
  const digits = normalizePhone(rawPhoneOrDigits, defaultCc);
  if (!digits || digits.length < 7) {
    if (leadId) {
      db.prepare(
        `UPDATE leads SET whatsapp_deliverability = 'Undeliverable',
         whatsapp_deliverability_note = 'Invalid phone number format',
         whatsapp_checked_at = datetime('now') WHERE id = ? AND user_id = ?`
      ).run(leadId, uid);
    }
    throw new Error('Undeliverable: Invalid recipient WhatsApp number.');
  }

  let targetJid = `${digits}@s.whatsapp.net`;
  try {
    const check = await state.sock.onWhatsApp(digits);
    if (Array.isArray(check) && check.length > 0) {
      if (!check[0].exists) {
        if (leadId) {
          db.prepare(
            `UPDATE leads SET whatsapp_normalized = ?, whatsapp_deliverability = 'Undeliverable',
             whatsapp_deliverability_note = 'Not registered on WhatsApp',
             whatsapp_checked_at = datetime('now') WHERE id = ? AND user_id = ?`
          ).run(digits, leadId, uid);
        }
        throw new Error(`Undeliverable: Number +${digits} is not registered on WhatsApp.`);
      }
      if (check[0].jid) {
        targetJid = check[0].jid;
      }
      if (leadId) {
        db.prepare(
          `UPDATE leads SET whatsapp_normalized = ?, whatsapp_deliverability = 'Deliverable',
           whatsapp_deliverability_note = 'Registered on WhatsApp',
           whatsapp_checked_at = datetime('now') WHERE id = ? AND user_id = ?`
        ).run(digits, leadId, uid);
      }
    }
  } catch (err) {
    if (err.message?.includes('not registered') || err.message?.includes('Undeliverable')) throw err;
  }

  // Simulate natural human typing presence before sending
  if (process.env.REACHFLOW_FAST_TEST !== '1') {
    try {
      await state.sock.presenceSubscribe(targetJid);
      await state.sock.sendPresenceUpdate('composing', targetJid);
      const typingMs = 1100 + Math.floor(Math.random() * 1100);
      await new Promise((r) => setTimeout(r, typingMs));
      await state.sock.sendPresenceUpdate('paused', targetJid);
    } catch {}
  }

  const result = await state.sock.sendMessage(targetJid, { text: String(text || '') });
  return {
    messageId: result?.key?.id || '',
    jid: targetJid,
  };
}

export function attachSocketIO(io) {
  ioInstance = io;

  io.use((socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie || '');
      const token = cookies[SESSION_COOKIE_NAME];
      const payload = verifySessionToken(token);
      if (!payload?.userId) {
        return next(new Error('Authentication required'));
      }
      socket.userId = Number(payload.userId);
      next();
    } catch {
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    const uid = socket.userId;
    socket.join(`user:${uid}`);
    socket.emit('whatsapp:status', getWhatsAppStatus(uid));

    socket.on('whatsapp:connect', ({ fresh = false } = {}) => {
      startWhatsAppSession(uid, { forceFreshQr: Boolean(fresh) }).catch(() => {});
    });

    socket.on('whatsapp:reconnect', () => {
      reconnectWhatsApp(uid).catch(() => {});
    });

    socket.on('whatsapp:disconnect', () => {
      disconnectWhatsApp(uid, { unlink: true }).catch(() => {});
    });
  });
}

export async function restoreSavedWhatsAppSessions() {
  if (!fs.existsSync(AUTH_ROOT_DIR)) return;
  const entries = fs.readdirSync(AUTH_ROOT_DIR, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('user-')) continue;
    const uid = Number(entry.name.replace('user-', ''));
    if (!uid) continue;
    const credsPath = path.join(AUTH_ROOT_DIR, entry.name, 'creds.json');
    if (!fs.existsSync(credsPath)) continue;
    try {
      const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
      if (creds?.registered || creds?.me?.id) {
        startWhatsAppSession(uid).catch(() => {});
      }
    } catch {}
  }
}
