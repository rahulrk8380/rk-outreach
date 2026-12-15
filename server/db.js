import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './crypto.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = process.env.REACHFLOW_DB_PATH || path.join(DATA_DIR, 'reachflow.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    company TEXT DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'owner',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    first_name TEXT NOT NULL DEFAULT '',
    last_name TEXT NOT NULL DEFAULT '',
    designation TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    whatsapp_number TEXT NOT NULL DEFAULT '',
    whatsapp_normalized TEXT NOT NULL DEFAULT '',
    linkedin_url TEXT NOT NULL DEFAULT '',
    linkedin_normalized TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    lead_source TEXT NOT NULL DEFAULT 'Import / Manual',
    verification_status TEXT NOT NULL DEFAULT 'Unverified',
    whatsapp_opt_in INTEGER NOT NULL DEFAULT 0,
    linkedin_status TEXT NOT NULL DEFAULT 'Not Started',
    whatsapp_status TEXT NOT NULL DEFAULT 'Not Started',
    whatsapp_deliverability TEXT NOT NULL DEFAULT 'Not Checked',
    whatsapp_deliverability_note TEXT NOT NULL DEFAULT '',
    whatsapp_checked_at TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    is_duplicate INTEGER NOT NULL DEFAULT 0,
    duplicate_group TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_leads_user ON leads(user_id);
  CREATE INDEX IF NOT EXISTS idx_leads_wa ON leads(user_id, whatsapp_normalized);
  CREATE INDEX IF NOT EXISTS idx_leads_li ON leads(user_id, linkedin_normalized);

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    lead_id INTEGER NOT NULL,
    channel TEXT NOT NULL CHECK(channel IN ('linkedin', 'whatsapp')),
    workflow_type TEXT NOT NULL DEFAULT 'direct_message',
    template_name TEXT NOT NULL DEFAULT '',
    template_language TEXT NOT NULL DEFAULT 'en_US',
    body TEXT NOT NULL,
    approval_status TEXT NOT NULL DEFAULT 'draft' CHECK(approval_status IN ('draft', 'approved', 'rejected')),
    delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK(delivery_status IN ('pending', 'sent', 'failed')),
    external_message_id TEXT NOT NULL DEFAULT '',
    error_message TEXT NOT NULL DEFAULT '',
    batch_id TEXT NOT NULL DEFAULT '',
    scheduled_at TEXT,
    approved_at TEXT,
    sent_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(user_id, channel, approval_status, delivery_status);

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    lead_id INTEGER,
    message_id INTEGER,
    channel TEXT NOT NULL DEFAULT 'system',
    action TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'info',
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS settings (
    user_id INTEGER PRIMARY KEY,
    batch_size INTEGER NOT NULL DEFAULT 25 CHECK(batch_size IN (25, 50, 100)),
    default_country_code TEXT NOT NULL DEFAULT '1',
    duplicate_strategy TEXT NOT NULL DEFAULT 'phone_or_linkedin',
    export_include_notes INTEGER NOT NULL DEFAULT 1,
    linkedin_mode TEXT NOT NULL DEFAULT 'assisted',
    linkedin_client_id TEXT NOT NULL DEFAULT '',
    linkedin_client_secret_enc TEXT,
    whatsapp_mode TEXT NOT NULL DEFAULT 'direct_chat',
    whatsapp_phone_number_id TEXT NOT NULL DEFAULT '',
    whatsapp_business_account_id TEXT NOT NULL DEFAULT '',
    whatsapp_access_token_enc TEXT,
    whatsapp_default_template TEXT NOT NULL DEFAULT 'hello_world',
    whatsapp_default_lang TEXT NOT NULL DEFAULT 'en_US',
    whatsapp_web_connected INTEGER NOT NULL DEFAULT 0,
    linkedin_session_connected INTEGER NOT NULL DEFAULT 0,
    linkedin_profile_name TEXT NOT NULL DEFAULT '',
    linkedin_profile_email TEXT NOT NULL DEFAULT '',
    linkedin_profile_picture TEXT NOT NULL DEFAULT '',
    linkedin_scopes TEXT NOT NULL DEFAULT '',
    linkedin_token_expires_at TEXT NOT NULL DEFAULT '',
    linkedin_access_token_enc TEXT,
    whatsapp_verified_number TEXT NOT NULL DEFAULT '',
    whatsapp_verified_name TEXT NOT NULL DEFAULT '',
    whatsapp_verified_at TEXT NOT NULL DEFAULT '',
    whatsapp_daily_limit INTEGER NOT NULL DEFAULT 40,
    whatsapp_pacing_mode TEXT NOT NULL DEFAULT 'safe',
    whatsapp_schedule_interval_sec INTEGER NOT NULL DEFAULT 10,
    theme_preference TEXT NOT NULL DEFAULT 'light',
    notify_on_delivery INTEGER NOT NULL DEFAULT 1,
    notify_on_failure INTEGER NOT NULL DEFAULT 1,
    notify_on_schedule INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS linkedin_campaigns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    template_body TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'running', 'paused', 'completed', 'stopped')),
    total_count INTEGER NOT NULL DEFAULT 0,
    eligible_count INTEGER NOT NULL DEFAULT 0,
    invalid_count INTEGER NOT NULL DEFAULT 0,
    duplicate_count INTEGER NOT NULL DEFAULT 0,
    started_at TEXT,
    completed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS linkedin_campaign_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    campaign_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    lead_id INTEGER,
    prospect_name TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    job_title TEXT NOT NULL DEFAULT '',
    linkedin_url TEXT NOT NULL DEFAULT '',
    linkedin_normalized TEXT NOT NULL DEFAULT '',
    personalized_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending',
    error_note TEXT NOT NULL DEFAULT '',
    processed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (campaign_id) REFERENCES linkedin_campaigns(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_li_campaigns_user ON linkedin_campaigns(user_id, id DESC);
  CREATE INDEX IF NOT EXISTS idx_li_camp_items_camp ON linkedin_campaign_items(campaign_id, id ASC);
`);

// Safe migrations for existing databases
for (const colSql of [
  `ALTER TABLE settings ADD COLUMN whatsapp_web_connected INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE settings ADD COLUMN linkedin_session_connected INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE settings ADD COLUMN linkedin_profile_name TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE settings ADD COLUMN linkedin_profile_email TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE settings ADD COLUMN linkedin_profile_picture TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE settings ADD COLUMN linkedin_scopes TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE settings ADD COLUMN linkedin_token_expires_at TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE settings ADD COLUMN linkedin_access_token_enc TEXT`,
  `ALTER TABLE settings ADD COLUMN whatsapp_verified_number TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE settings ADD COLUMN whatsapp_verified_name TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE settings ADD COLUMN whatsapp_verified_at TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE leads ADD COLUMN whatsapp_deliverability TEXT NOT NULL DEFAULT 'Not Checked'`,
  `ALTER TABLE leads ADD COLUMN whatsapp_deliverability_note TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE leads ADD COLUMN whatsapp_checked_at TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE settings ADD COLUMN whatsapp_daily_limit INTEGER NOT NULL DEFAULT 40`,
  `ALTER TABLE settings ADD COLUMN whatsapp_pacing_mode TEXT NOT NULL DEFAULT 'safe'`,
  `ALTER TABLE settings ADD COLUMN whatsapp_schedule_interval_sec INTEGER NOT NULL DEFAULT 10`,
  `ALTER TABLE messages ADD COLUMN scheduled_at TEXT`,
  `ALTER TABLE leads ADD COLUMN first_name TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE leads ADD COLUMN last_name TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE leads ADD COLUMN designation TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE leads ADD COLUMN country TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE leads ADD COLUMN state TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE leads ADD COLUMN lead_source TEXT NOT NULL DEFAULT 'Import / Manual'`,
  `ALTER TABLE leads ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'Unverified'`,
  `ALTER TABLE settings ADD COLUMN theme_preference TEXT NOT NULL DEFAULT 'light'`,
  `ALTER TABLE settings ADD COLUMN notify_on_delivery INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE settings ADD COLUMN notify_on_failure INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE settings ADD COLUMN notify_on_schedule INTEGER NOT NULL DEFAULT 1`,
]) {
  try {
    db.exec(colSql);
  } catch {
    // Column already exists
  }
}

// Safely backfill first_name / last_name for existing rows where empty
try {
  const rowsToSplit = db
    .prepare(`SELECT id, name FROM leads WHERE first_name = '' AND name != ''`)
    .all();
  if (rowsToSplit.length > 0) {
    const upd = db.prepare(`UPDATE leads SET first_name = ?, last_name = ? WHERE id = ?`);
    db.exec('BEGIN');
    for (const r of rowsToSplit) {
      const parts = String(r.name || '').trim().split(/\s+/);
      const fn = parts[0] || '';
      const ln = parts.slice(1).join(' ');
      upd.run(fn, ln, r.id);
    }
    db.exec('COMMIT');
  }
} catch {
  try {
    db.exec('ROLLBACK');
  } catch {}
}

export function inferCountryCodeFromPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits || digits.length < 11) return '';
  const threeDigit = [
    '971', '966', '965', '974', '973', '968', '977', '880', '234', '254', '353', '351', '358',
  ];
  for (const code of threeDigit) {
    if (digits.startsWith(code) && digits.length >= 11) return code;
  }
  const twoDigit = [
    '91', '44', '49', '33', '39', '34', '31', '32', '41', '43', '46', '47', '48', '52', '55',
    '60', '61', '62', '63', '64', '65', '66', '81', '82', '84', '86', '90', '92', '93', '94',
    '95', '98', '20', '27',
  ];
  for (const code of twoDigit) {
    if (digits.startsWith(code) && digits.length >= 11) return code;
  }
  if (digits.startsWith('1') && digits.length === 11) return '1';
  if (digits.startsWith('7') && digits.length === 11) return '7';
  return '';
}

export function getWhatsAppSentTodayCount(userId) {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM messages
       WHERE user_id = ? AND channel = 'whatsapp' AND delivery_status = 'sent'
         AND date(sent_at) = date('now')`
    )
    .get(userId);
  return Number(row?.cnt || 0);
}

export function getUserDefaultCountryCode(userId) {
  const row = db
    .prepare(`SELECT default_country_code, whatsapp_verified_number FROM settings WHERE user_id = ?`)
    .get(userId);
  const configured = String(row?.default_country_code || '').replace(/\D/g, '');
  if (configured && configured !== '1') return configured;
  const inferred = inferCountryCodeFromPhone(row?.whatsapp_verified_number || '');
  return inferred || configured || '1';
}

export function normalizePhone(raw, defaultCountryCode = '1') {
  if (!raw) return '';
  const str = String(raw).trim();
  const hasPlus = str.startsWith('+');
  let digits = str.replace(/\D/g, '');
  if (!digits) return '';
  const cc = String(defaultCountryCode || '1').replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (!hasPlus && digits.length === 11 && digits.startsWith('0') && cc) {
    digits = `${cc}${digits.slice(1)}`;
  } else if (!hasPlus && digits.length === 10 && cc) {
    digits = `${cc}${digits}`;
  }
  return digits;
}

export function reNormalizeUserLeads(userId) {
  const cc = getUserDefaultCountryCode(userId);
  const rows = db
    .prepare(`SELECT id, whatsapp_number FROM leads WHERE user_id = ? AND whatsapp_number != ''`)
    .all(userId);
  const stmt = db.prepare(
    `UPDATE leads SET whatsapp_normalized = ? WHERE id = ? AND user_id = ?`
  );
  db.exec('BEGIN');
  try {
    for (const r of rows) {
      stmt.run(normalizePhone(r.whatsapp_number, cc), r.id, userId);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  recomputeDuplicates(userId);
}

export function normalizeLinkedInUrl(raw) {
  if (!raw) return '';
  let str = String(raw).trim();
  if (!str) return '';
  if (!/^https?:\/\//i.test(str)) {
    str = str.startsWith('linkedin.com') || str.startsWith('www.linkedin.com')
      ? `https://${str}`
      : `https://www.linkedin.com/in/${str.replace(/^@/, '')}`;
  }
  try {
    const u = new URL(str);
    const cleanPath = u.pathname.replace(/\/+$/, '').toLowerCase();
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${cleanPath}`;
  } catch {
    return str.toLowerCase().replace(/\/+$/, '');
  }
}

export function formatLinkedInHref(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  if (!str) return '';
  if (/^https?:\/\//i.test(str)) return str;
  if (str.includes('linkedin.com')) return `https://${str}`;
  return `https://www.linkedin.com/in/${str.replace(/^@/, '')}`;
}

export function recomputeDuplicates(userId) {
  const leads = db
    .prepare(
      `SELECT id, name, company, email, whatsapp_normalized, linkedin_normalized
       FROM leads WHERE user_id = ? ORDER BY id ASC`
    )
    .all(userId);

  const settings = db
    .prepare(`SELECT duplicate_strategy FROM settings WHERE user_id = ?`)
    .get(userId);
  const strategy = settings?.duplicate_strategy || 'phone_or_linkedin';

  const keyToIds = new Map();
  const addKey = (key, id) => {
    if (!key) return;
    if (!keyToIds.has(key)) keyToIds.set(key, []);
    keyToIds.get(key).push(id);
  };

  for (const lead of leads) {
    if (lead.whatsapp_normalized) addKey(`wa:${lead.whatsapp_normalized}`, lead.id);
    if (lead.linkedin_normalized) addKey(`li:${lead.linkedin_normalized}`, lead.id);
    if (strategy === 'strict_all') {
      if (lead.email && lead.email.trim()) addKey(`em:${lead.email.trim().toLowerCase()}`, lead.id);
      if (lead.name && lead.company) {
        addKey(`nc:${lead.name.trim().toLowerCase()}|${lead.company.trim().toLowerCase()}`, lead.id);
      }
    }
  }

  // Build connected components for duplicate groups
  const parent = new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    if (parent.get(x) !== x) parent.set(x, find(parent.get(x)));
    return parent.get(x);
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  const dupKeysPerId = new Map();
  for (const [key, ids] of keyToIds.entries()) {
    if (ids.length > 1) {
      for (let i = 1; i < ids.length; i++) {
        union(ids[0], ids[i]);
      }
      for (const id of ids) {
        if (!dupKeysPerId.has(id)) dupKeysPerId.set(id, []);
        dupKeysPerId.get(id).push(key);
      }
    }
  }

  const rootCounts = new Map();
  for (const id of dupKeysPerId.keys()) {
    const r = find(id);
    rootCounts.set(r, (rootCounts.get(r) || 0) + 1);
  }

  const updateStmt = db.prepare(
    `UPDATE leads SET is_duplicate = ?, duplicate_group = ? WHERE id = ? AND user_id = ?`
  );

  db.exec('BEGIN');
  try {
    for (const lead of leads) {
      if (dupKeysPerId.has(lead.id) && rootCounts.get(find(lead.id)) > 1) {
        const groupId = `grp-${find(lead.id)}`;
        updateStmt.run(1, groupId, lead.id, userId);
      } else {
        updateStmt.run(0, '', lead.id, userId);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function logActivity(userId, { leadId = null, messageId = null, channel = 'system', action, status = 'info', details = '' }) {
  db.prepare(
    `INSERT INTO activity_logs (user_id, lead_id, message_id, channel, action, status, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(userId, leadId, messageId, channel, action, status, details);
}

export function ensureUserSettings(userId) {
  db.prepare(`INSERT OR IGNORE INTO settings (user_id) VALUES (?)`).run(userId);
}

export function seedSampleLeadsForUser(userId) {
  const sampleLeads = [
    {
      name: 'Priya Sharma',
      company: 'FinStack Solutions',
      email: 'priya.sharma@finstack.io',
      whatsapp_number: '+14155550142',
      linkedin_url: 'https://www.linkedin.com/in/priya-sharma-finstack',
      whatsapp_opt_in: 1,
      linkedin_status: 'Sent',
      whatsapp_status: 'Sent',
      notes: 'VP of Growth, requested Q2 deck',
    },
    {
      name: 'Marcus Vance',
      company: 'CloudBridge Labs',
      email: 'marcus@cloudbridgelabs.com',
      whatsapp_number: '+14155550188',
      linkedin_url: 'https://www.linkedin.com/in/marcus-vance-cloud',
      whatsapp_opt_in: 1,
      linkedin_status: 'Connection Prepared',
      whatsapp_status: 'Pending',
      notes: 'Met at SaaS Summit',
    },
    {
      name: 'Elena Rostova',
      company: 'Nordic Freight AI',
      email: 'elena@nordicfreight.ai',
      whatsapp_number: '+447700900412',
      linkedin_url: 'https://www.linkedin.com/in/elena-rostova-logistics',
      whatsapp_opt_in: 1,
      linkedin_status: 'Followed',
      whatsapp_status: 'Not Started',
      notes: 'Head of Partnerships',
    },
    {
      name: 'David Chen',
      company: 'Apex Retail Systems',
      email: 'dchen@apexretail.co',
      whatsapp_number: '+14155550199',
      linkedin_url: 'https://www.linkedin.com/in/davidchen-apex',
      whatsapp_opt_in: 0,
      linkedin_status: 'Not Started',
      whatsapp_status: 'Failed',
      notes: 'Pending WhatsApp opt-in confirmation',
    },
    {
      name: 'Sofia Mendoza',
      company: 'Veridian Health',
      email: 'sofia@veridianhealth.org',
      whatsapp_number: '+16505550134',
      linkedin_url: 'https://www.linkedin.com/in/sofia-mendoza-health',
      whatsapp_opt_in: 1,
      linkedin_status: 'Not Started',
      whatsapp_status: 'Pending',
      notes: 'Director of Operations',
    },
    {
      name: 'Priya Sharma (Alt)',
      company: 'FinStack Solutions',
      email: 'priya@finstack.io',
      whatsapp_number: '+1 415-555-0142',
      linkedin_url: 'https://linkedin.com/in/priya-sharma-finstack/',
      whatsapp_opt_in: 1,
      linkedin_status: 'Not Started',
      whatsapp_status: 'Not Started',
      notes: 'Duplicate record from second event CSV',
    },
    {
      name: 'Liam OConnor',
      company: 'Harbor Logistics',
      email: 'liam@harborlogistics.com',
      whatsapp_number: '+13125550171',
      linkedin_url: '',
      whatsapp_opt_in: 1,
      linkedin_status: 'Not Started',
      whatsapp_status: 'Sent',
      notes: 'WhatsApp-first enterprise contact',
    },
    {
      name: 'Amara Okafor',
      company: 'Pulse Commerce',
      email: 'amara@pulsecommerce.io',
      whatsapp_number: '',
      linkedin_url: 'https://www.linkedin.com/in/amara-okafor-commerce',
      whatsapp_opt_in: 0,
      linkedin_status: 'Not Started',
      whatsapp_status: 'Not Started',
      notes: 'LinkedIn outreach target',
    },
  ];

  const insertLead = db.prepare(`
    INSERT INTO leads (
      user_id, name, company, email, whatsapp_number, whatsapp_normalized,
      linkedin_url, linkedin_normalized, whatsapp_opt_in, linkedin_status,
      whatsapp_status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const l of sampleLeads) {
      insertLead.run(
        userId,
        l.name,
        l.company,
        l.email,
        l.whatsapp_number,
        normalizePhone(l.whatsapp_number),
        l.linkedin_url,
        normalizeLinkedInUrl(l.linkedin_url),
        l.whatsapp_opt_in,
        l.linkedin_status,
        l.whatsapp_status,
        l.notes
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  recomputeDuplicates(userId);

  // Seed a couple of sample message queue records so Message Management & Dashboard look cohesive
  const allLeads = db.prepare(`SELECT id, name, company, whatsapp_status, linkedin_status FROM leads WHERE user_id = ?`).all(userId);
  const insertMsg = db.prepare(`
    INSERT INTO messages (
      user_id, lead_id, channel, workflow_type, body, approval_status, delivery_status, batch_id, approved_at, sent_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const lead of allLeads) {
    if (lead.name === 'Priya Sharma') {
      insertMsg.run(
        userId,
        lead.id,
        'whatsapp',
        'whatsapp_direct',
        `Hi Priya, great connecting regarding FinStack Solutions! Happy to share our Q2 overview whenever works best.`,
        'approved',
        'sent',
        'batch-initial',
        new Date().toISOString(),
        new Date().toISOString()
      );
      insertMsg.run(
        userId,
        lead.id,
        'linkedin',
        'connection_note',
        `Hi Priya, enjoyed learning about FinStack Solutions' growth roadmap—would love to connect here!`,
        'approved',
        'sent',
        'batch-initial',
        new Date().toISOString(),
        new Date().toISOString()
      );
    } else if (lead.name === 'Marcus Vance') {
      insertMsg.run(
        userId,
        lead.id,
        'whatsapp',
        'whatsapp_direct',
        `Hi Marcus, following up from the SaaS Summit—are you open to a quick 10-min chat about CloudBridge Labs?`,
        'draft',
        'pending',
        'batch-q2',
        null,
        null
      );
    } else if (lead.name === 'Sofia Mendoza') {
      insertMsg.run(
        userId,
        lead.id,
        'whatsapp',
        'whatsapp_direct',
        `Hello Sofia, we help teams like Veridian Health streamline partner outreach. Can I send a brief walkthrough?`,
        'approved',
        'pending',
        'batch-q2',
        new Date().toISOString(),
        null
      );
    }
  }

  logActivity(userId, {
    channel: 'system',
    action: 'Workspace initialized',
    status: 'success',
    details: 'Loaded 8 sample leads (including 1 duplicate pair for testing duplicate detection).',
  });
}

export function ensureDefaultWorkspaceUser() {
  try {
    const oldDemo = db.prepare(`SELECT id FROM users WHERE email = 'admin@reachflow.app'`).get();
    const newDemo = db.prepare(`SELECT id FROM users WHERE email = 'admin@rkoutreach.app'`).get();
    if (oldDemo && !newDemo) {
      db.prepare(
        `UPDATE users SET email = 'admin@rkoutreach.app', company = CASE WHEN company = 'ReachFlow Workspace' THEN 'RK OUTREACH Workspace' ELSE company END WHERE id = ?`
      ).run(oldDemo.id);
    }
  } catch {}

  const existing = db.prepare(`SELECT id FROM users LIMIT 1`).get();
  if (!existing) {
    const hash = hashPassword('ReachFlow2026!');
    const res = db
      .prepare(`INSERT INTO users (name, email, company, password_hash, role) VALUES (?, ?, ?, ?, ?)`)
      .run('Alex Rivera', 'admin@rkoutreach.app', 'RK OUTREACH Workspace', hash, 'owner');
    const userId = Number(res.lastInsertRowid);
    ensureUserSettings(userId);
    seedSampleLeadsForUser(userId);
  }
}

ensureDefaultWorkspaceUser();
