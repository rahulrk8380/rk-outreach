import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  recomputeDuplicates,
  reNormalizeUserLeads,
  getWhatsAppSentTodayCount,
  logActivity,
} from '../db.js';
import {
  encryptSecret,
  decryptSecret,
  signSessionToken,
  verifySessionToken,
} from '../crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { getWhatsAppStatus, disconnectWhatsApp, emitToUser } from '../whatsappManager.js';

const router = express.Router();

function getAppConfigPath() {
  const baseDir = process.env.REACHFLOW_DB_PATH
    ? path.dirname(process.env.REACHFLOW_DB_PATH)
    : path.resolve(process.cwd(), 'data');
  return path.join(baseDir, '.linkedin-app.enc');
}

function readSavedAppConfig() {
  try {
    const file = getAppConfigPath();
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf8').trim();
    const decrypted = decryptSecret(raw);
    return decrypted ? JSON.parse(decrypted) : null;
  } catch {
    return null;
  }
}

function saveServerLinkedInAppConfig(clientId, clientSecret) {
  const file = getAppConfigPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const payload = encryptSecret(JSON.stringify({ clientId, clientSecret }));
  fs.writeFileSync(file, payload, { mode: 0o600 });
}

function getLinkedInOAuthConfig(req) {
  const saved = readSavedAppConfig();
  const clientId = (process.env.LINKEDIN_CLIENT_ID || saved?.clientId || '').trim();
  const clientSecret = (process.env.LINKEDIN_CLIENT_SECRET || saved?.clientSecret || '').trim();
  const defaultRedirect = req
    ? `${req.protocol}://${req.get('host')}/api/settings/linkedin/callback`
    : 'http://localhost:3000/api/settings/linkedin/callback';
  const redirectUri = (process.env.LINKEDIN_REDIRECT_URI || '').trim() || defaultRedirect;
  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

function sendOAuthPopupResult(res, { ok, error = '', isPopup = true }) {
  if (!isPopup) {
    return res.redirect(
      ok
        ? '/?tab=settings&linkedin=connected'
        : `/?tab=settings&linkedin_error=${encodeURIComponent(error)}`
    );
  }
  const safePayload = JSON.stringify({
    type: 'rkoutreach:linkedin-oauth',
    ok: Boolean(ok),
    error: String(error || ''),
  });
  return res.status(200).send(`<!doctype html>
<html>
  <head><title>RK OUTREACH – LinkedIn Sign-In</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0f172a;color:#f8fafc;margin:0">
    <div style="text-align:center;padding:24px;max-width:360px;background:#1e293b;border-radius:16px;border:1px solid #334155">
      <h2 style="margin:0 0 8px">${ok ? 'LinkedIn Connected!' : 'LinkedIn Connection Failed'}</h2>
      <p style="font-size:14px;color:#cbd5e1;margin:0 0 16px">${
        ok ? 'You can close this window and return to RK OUTREACH.' : String(error).replace(/</g, '&lt;')
      }</p>
      <a href="/?tab=settings" style="color:#60a5fa;font-weight:600;text-decoration:none;font-size:13px">Return to RK OUTREACH</a>
    </div>
    <script>
      try {
        if (window.opener) {
          window.opener.postMessage(${safePayload}, window.location.origin);
          window.close();
        } else {
          window.location.href = ${JSON.stringify(
            ok
              ? '/?tab=settings&linkedin=connected'
              : `/?tab=settings&linkedin_error=${encodeURIComponent(error)}`
          )};
        }
      } catch (e) {}
    </script>
  </body>
</html>`);
}

function isTokenUnexpired(expiresAtIso) {
  if (!expiresAtIso) return true;
  const ts = Date.parse(expiresAtIso);
  return Number.isNaN(ts) || ts > Date.now();
}

function formatSettingsResponse(row, userId) {
  const liToken = decryptSecret(row.linkedin_access_token_enc);
  const liActive = Boolean(liToken) && isTokenUnexpired(row.linkedin_token_expires_at);
  const waLive = getWhatsAppStatus(userId);
  const oauthCfg = getLinkedInOAuthConfig();

  return {
    batch_size: row.batch_size,
    default_country_code: row.default_country_code,
    duplicate_strategy: row.duplicate_strategy,
    export_include_notes: Boolean(row.export_include_notes),
    linkedin_mode: liActive ? 'official_oauth' : row.linkedin_mode,
    linkedin_oauth_configured: oauthCfg.configured,
    linkedin_connected: liActive,
    linkedin_profile_name: liActive ? row.linkedin_profile_name || '' : '',
    linkedin_profile_email: liActive ? row.linkedin_profile_email || '' : '',
    linkedin_profile_picture: liActive ? row.linkedin_profile_picture || '' : '',
    linkedin_scopes: liActive ? row.linkedin_scopes || 'openid profile email' : '',
    linkedin_token_expires_at: liActive ? row.linkedin_token_expires_at || '' : '',
    linkedin_messaging_api_available: false,
    whatsapp_connected: waLive.connected,
    whatsapp_status: waLive.status,
    whatsapp_phone_number: waLive.phoneNumber,
    whatsapp_display_name: waLive.displayName,
    whatsapp_daily_limit: Number(row.whatsapp_daily_limit || 40),
    whatsapp_pacing_mode: row.whatsapp_pacing_mode || 'safe',
    whatsapp_sent_today: getWhatsAppSentTodayCount(userId),
    theme_preference: row.theme_preference === 'dark' ? 'dark' : 'light',
    notify_on_delivery: row.notify_on_delivery !== undefined ? Boolean(row.notify_on_delivery) : true,
    notify_on_failure: row.notify_on_failure !== undefined ? Boolean(row.notify_on_failure) : true,
    notify_on_schedule: row.notify_on_schedule !== undefined ? Boolean(row.notify_on_schedule) : true,
    updated_at: row.updated_at,
  };
}

// Public LinkedIn OAuth callback verified via HMAC-signed state
router.get('/linkedin/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;
  const parsedState = verifySessionToken(String(state || ''));
  const isPopup = Boolean(parsedState?.popup);

  if (error) {
    return sendOAuthPopupResult(res, {
      ok: false,
      error: String(error_description || error),
      isPopup,
    });
  }
  if (!parsedState?.userId || parsedState.purpose !== 'linkedin_oauth') {
    return sendOAuthPopupResult(res, {
      ok: false,
      error: 'Invalid or expired OAuth state',
      isPopup: false,
    });
  }

  const oauthCfg = getLinkedInOAuthConfig(req);
  if (!oauthCfg.configured) {
    return sendOAuthPopupResult(res, {
      ok: false,
      error: 'LinkedIn OAuth app is not configured on this server.',
      isPopup,
    });
  }

  try {
    const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: String(code || ''),
        client_id: oauthCfg.clientId,
        client_secret: oauthCfg.clientSecret,
        redirect_uri: oauthCfg.redirectUri,
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      return sendOAuthPopupResult(res, {
        ok: false,
        error: tokenData.error_description || 'LinkedIn token exchange failed',
        isPopup,
      });
    }

    const meRes = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!meRes.ok) {
      return sendOAuthPopupResult(res, {
        ok: false,
        error: 'Could not verify LinkedIn user profile after OAuth.',
        isPopup,
      });
    }
    const me = await meRes.json();
    const profileName =
      me.name || [me.given_name, me.family_name].filter(Boolean).join(' ') || 'LinkedIn Member';
    const profileEmail = me.email || '';
    const profilePicture = me.picture || '';
    const scopes = tokenData.scope || 'openid profile email';
    const expiresInSec = Number(tokenData.expires_in || 5184000);
    const expiresAt = new Date(Date.now() + expiresInSec * 1000).toISOString();

    db.prepare(
      `UPDATE settings SET
        linkedin_access_token_enc = ?,
        linkedin_profile_name = ?,
        linkedin_profile_email = ?,
        linkedin_profile_picture = ?,
        linkedin_scopes = ?,
        linkedin_token_expires_at = ?,
        linkedin_mode = 'official_oauth',
        updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      encryptSecret(tokenData.access_token),
      profileName,
      profileEmail,
      profilePicture,
      scopes,
      expiresAt,
      parsedState.userId
    );

    logActivity(parsedState.userId, {
      channel: 'linkedin',
      action: 'LinkedIn connected via OAuth',
      status: 'success',
      details: `Connected LinkedIn profile: ${profileName}${profileEmail ? ` (${profileEmail})` : ''}`,
    });

    const updatedRow = db.prepare(`SELECT * FROM settings WHERE user_id = ?`).get(parsedState.userId);
    emitToUser(parsedState.userId, 'linkedin:status', formatSettingsResponse(updatedRow, parsedState.userId));

    return sendOAuthPopupResult(res, { ok: true, isPopup });
  } catch (err) {
    return sendOAuthPopupResult(res, { ok: false, error: err.message, isPopup });
  }
});

router.use(requireAuth);

router.get('/', (req, res) => {
  const row = db.prepare(`SELECT * FROM settings WHERE user_id = ?`).get(req.user.id);
  return res.json({ settings: formatSettingsResponse(row, req.user.id) });
});

router.post('/linkedin/app-config', (req, res) => {
  const { clientId, clientSecret } = req.body || {};
  if (!String(clientId || '').trim() || !String(clientSecret || '').trim()) {
    return res.status(400).json({ error: 'Both LinkedIn App Client ID and Client Secret are required.' });
  }
  saveServerLinkedInAppConfig(String(clientId).trim(), String(clientSecret).trim());
  const row = db.prepare(`SELECT * FROM settings WHERE user_id = ?`).get(req.user.id);
  return res.json({ settings: formatSettingsResponse(row, req.user.id) });
});

router.get('/linkedin/auth-url', (req, res) => {
  const oauthCfg = getLinkedInOAuthConfig(req);
  if (!oauthCfg.configured) {
    return res.status(400).json({
      error:
        'LinkedIn OAuth app is not configured on this server yet. Complete the 1-time server app setup or set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in .env.',
      redirectUri: oauthCfg.redirectUri,
    });
  }
  const popup = req.query.popup === '1' || req.query.popup === 'true';
  const state = signSessionToken({ userId: req.user.id, purpose: 'linkedin_oauth', popup });
  const authUrl = `https://www.linkedin.com/oauth/v2/authorization?${new URLSearchParams({
    response_type: 'code',
    client_id: oauthCfg.clientId,
    redirect_uri: oauthCfg.redirectUri,
    state,
    scope: 'openid profile email',
  }).toString()}`;
  return res.json({ authUrl, redirectUri: oauthCfg.redirectUri });
});

router.post('/linkedin/verify', async (req, res) => {
  const row = db.prepare(`SELECT * FROM settings WHERE user_id = ?`).get(req.user.id);
  const token = decryptSecret(row?.linkedin_access_token_enc);
  if (!token || !isTokenUnexpired(row?.linkedin_token_expires_at)) {
    db.prepare(
      `UPDATE settings SET linkedin_access_token_enc = NULL, linkedin_profile_name = '',
       linkedin_profile_email = '', linkedin_profile_picture = '', linkedin_scopes = '',
       linkedin_token_expires_at = '' WHERE user_id = ?`
    ).run(req.user.id);
    return res.status(401).json({
      connected: false,
      error: 'LinkedIn is not connected or your token has expired. Click Connect LinkedIn to authorize.',
    });
  }

  try {
    const meRes = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!meRes.ok) {
      db.prepare(
        `UPDATE settings SET linkedin_access_token_enc = NULL, linkedin_profile_name = '',
         linkedin_profile_email = '', linkedin_profile_picture = '', linkedin_scopes = '',
         linkedin_token_expires_at = '' WHERE user_id = ?`
      ).run(req.user.id);
      return res.status(401).json({
        connected: false,
        error: 'LinkedIn OAuth token expired or revoked. Please click Reconnect LinkedIn.',
      });
    }
    const me = await meRes.json();
    const name =
      me.name || [me.given_name, me.family_name].filter(Boolean).join(' ') || 'LinkedIn Member';
    const picture = me.picture || '';
    db.prepare(
      `UPDATE settings SET linkedin_profile_name = ?, linkedin_profile_email = ?, linkedin_profile_picture = ? WHERE user_id = ?`
    ).run(name, me.email || '', picture, req.user.id);

    return res.json({ connected: true, name, email: me.email || '', picture });
  } catch (err) {
    return res.status(502).json({
      connected: false,
      error: `Could not reach LinkedIn API: ${err.message}`,
    });
  }
});

router.post('/linkedin/disconnect', (req, res) => {
  db.prepare(
    `UPDATE settings SET
      linkedin_access_token_enc = NULL,
      linkedin_profile_name = '',
      linkedin_profile_email = '',
      linkedin_profile_picture = '',
      linkedin_scopes = '',
      linkedin_token_expires_at = '',
      linkedin_mode = 'assisted',
      updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(req.user.id);
  logActivity(req.user.id, {
    channel: 'linkedin',
    action: 'LinkedIn disconnected',
    status: 'info',
    details: 'User disconnected LinkedIn OAuth session.',
  });
  const updated = db.prepare(`SELECT * FROM settings WHERE user_id = ?`).get(req.user.id);
  return res.json({ settings: formatSettingsResponse(updated, req.user.id) });
});

router.put('/', (req, res) => {
  const existing = db.prepare(`SELECT * FROM settings WHERE user_id = ?`).get(req.user.id);
  const body = req.body || {};

  const batchSize = [25, 50, 100].includes(Number(body.batch_size))
    ? Number(body.batch_size)
    : existing.batch_size;
  const defaultCountryCode =
    body.default_country_code !== undefined
      ? String(body.default_country_code).replace(/\D/g, '') || '1'
      : existing.default_country_code;
  const duplicateStrategy = ['phone_or_linkedin', 'strict_all'].includes(body.duplicate_strategy)
    ? body.duplicate_strategy
    : existing.duplicate_strategy;
  const exportIncludeNotes =
    body.export_include_notes !== undefined
      ? body.export_include_notes
        ? 1
        : 0
      : existing.export_include_notes;
  const whatsappDailyLimit = [15, 25, 40, 75, 100].includes(Number(body.whatsapp_daily_limit))
    ? Number(body.whatsapp_daily_limit)
    : Number(existing.whatsapp_daily_limit || 40);
  const whatsappPacingMode = ['conservative', 'safe', 'moderate'].includes(body.whatsapp_pacing_mode)
    ? body.whatsapp_pacing_mode
    : existing.whatsapp_pacing_mode || 'safe';
  const themePreference = ['light', 'dark'].includes(body.theme_preference)
    ? body.theme_preference
    : existing.theme_preference || 'light';
  const notifyOnDelivery =
    body.notify_on_delivery !== undefined
      ? body.notify_on_delivery
        ? 1
        : 0
      : existing.notify_on_delivery ?? 1;
  const notifyOnFailure =
    body.notify_on_failure !== undefined
      ? body.notify_on_failure
        ? 1
        : 0
      : existing.notify_on_failure ?? 1;
  const notifyOnSchedule =
    body.notify_on_schedule !== undefined
      ? body.notify_on_schedule
        ? 1
        : 0
      : existing.notify_on_schedule ?? 1;

  db.prepare(
    `UPDATE settings SET
      batch_size = ?, default_country_code = ?, duplicate_strategy = ?, export_include_notes = ?,
      whatsapp_daily_limit = ?, whatsapp_pacing_mode = ?,
      theme_preference = ?, notify_on_delivery = ?, notify_on_failure = ?, notify_on_schedule = ?,
      updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(
    batchSize,
    defaultCountryCode,
    duplicateStrategy,
    exportIncludeNotes,
    whatsappDailyLimit,
    whatsappPacingMode,
    themePreference,
    notifyOnDelivery,
    notifyOnFailure,
    notifyOnSchedule,
    req.user.id
  );

  if (duplicateStrategy !== existing.duplicate_strategy) {
    recomputeDuplicates(req.user.id);
  }
  if (defaultCountryCode !== existing.default_country_code) {
    reNormalizeUserLeads(req.user.id);
  }

  logActivity(req.user.id, {
    channel: 'system',
    action: 'Settings updated',
    status: 'info',
    details: `Batch size: ${batchSize}.`,
  });

  const updated = db.prepare(`SELECT * FROM settings WHERE user_id = ?`).get(req.user.id);
  return res.json({ settings: formatSettingsResponse(updated, req.user.id) });
});

router.post('/clear-credentials', async (req, res) => {
  const { provider } = req.body || {};
  if (provider === 'whatsapp') {
    await disconnectWhatsApp(req.user.id, { unlink: true });
  } else if (provider === 'linkedin') {
    db.prepare(
      `UPDATE settings SET linkedin_client_secret_enc = NULL, linkedin_client_id = '',
       linkedin_access_token_enc = NULL, linkedin_profile_name = '', linkedin_profile_email = '',
       linkedin_profile_picture = '', linkedin_scopes = '', linkedin_token_expires_at = '',
       linkedin_mode = 'assisted' WHERE user_id = ?`
    ).run(req.user.id);
  }
  const updated = db.prepare(`SELECT * FROM settings WHERE user_id = ?`).get(req.user.id);
  return res.json({ settings: formatSettingsResponse(updated, req.user.id) });
});

export default router;
