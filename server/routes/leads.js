import express from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import {
  db,
  normalizePhone,
  getUserDefaultCountryCode,
  normalizeLinkedInUrl,
  formatLinkedInHref,
  recomputeDuplicates,
  logActivity,
  seedSampleLeadsForUser,
} from '../db.js';
import { getWhatsAppStatus, checkWhatsAppDeliverability } from '../whatsappManager.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(xlsx|xls|csv)$/i.test(file.originalname || '');
    if (!ok) return cb(new Error('Only .xlsx, .xls, and .csv files are supported.'));
    cb(null, true);
  },
});

function splitFullName(fullName = '') {
  const clean = String(fullName || '').trim();
  if (!clean) return { first_name: '', last_name: '' };
  const parts = clean.split(/\s+/);
  return {
    first_name: parts[0] || '',
    last_name: parts.slice(1).join(' '),
  };
}

function syncNameFields({ name = '', first_name = '', last_name = '' }) {
  const n = String(name || '').trim();
  let fn = String(first_name || '').trim();
  let ln = String(last_name || '').trim();
  if (fn || ln) {
    return {
      name: n || `${fn} ${ln}`.trim() || 'Unnamed Lead',
      first_name: fn,
      last_name: ln,
    };
  }
  const split = splitFullName(n);
  return {
    name: n || 'Unnamed Lead',
    first_name: split.first_name,
    last_name: split.last_name,
  };
}

function detectColumnMapping(headers) {
  const norm = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const mapping = {
    name: '',
    first_name: '',
    last_name: '',
    company: '',
    designation: '',
    email: '',
    whatsapp_number: '',
    linkedin_url: '',
    country: '',
    state: '',
    lead_source: '',
    verification_status: '',
    whatsapp_opt_in: '',
    notes: '',
  };

  const matchers = [
    ['whatsapp_number', ['whatsapp number', 'whatsapp no', 'whatsapp', 'wa number', 'mobile number', 'mobile', 'phone number', 'phone', 'contact number', 'cell', 'tel']],
    ['linkedin_url', ['linkedin url', 'linkedin profile', 'linkedin link', 'linkedin', 'profile url', 'li url', 'social']],
    ['company', ['company name', 'company', 'organization', 'organisation', 'business name', 'business', 'account']],
    ['designation', ['designation', 'job title', 'title', 'role', 'position']],
    ['email', ['email address', 'work email', 'email', 'e mail', 'mail']],
    ['first_name', ['first name', 'firstname', 'given name']],
    ['last_name', ['last name', 'lastname', 'surname', 'family name']],
    ['name', ['contact name', 'full name', 'lead name', 'person name', 'name', 'contact']],
    ['country', ['country', 'nation']],
    ['state', ['state', 'province', 'region', 'location', 'city']],
    ['lead_source', ['lead source', 'source', 'origin', 'campaign source']],
    ['verification_status', ['verification status', 'verified', 'verification']],
    ['whatsapp_opt_in', ['whatsapp opt in', 'opt in', 'optin', 'consent', 'subscribed']],
    ['notes', ['notes', 'note', 'comments', 'remarks']],
  ];

  const usedHeaders = new Set();
  for (const [field, keywords] of matchers) {
    for (const kw of keywords) {
      const found = headers.find((h) => !usedHeaders.has(h) && norm(h) === kw);
      if (found) {
        mapping[field] = found;
        usedHeaders.add(found);
        break;
      }
    }
  }
  // Second pass: substring matching for anything still unassigned
  for (const [field, keywords] of matchers) {
    if (mapping[field]) continue;
    for (const kw of keywords) {
      const found = headers.find((h) => !usedHeaders.has(h) && norm(h).includes(kw));
      if (found) {
        mapping[field] = found;
        usedHeaders.add(found);
        break;
      }
    }
  }
  return mapping;
}

function buildLeadFilterQuery(userId, query = {}) {
  const where = ['user_id = ?'];
  const params = [userId];

  if (query.q && String(query.q).trim()) {
    const term = `%${String(query.q).trim()}%`;
    where.push(
      `(name LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR company LIKE ? OR designation LIKE ? OR email LIKE ? OR whatsapp_number LIKE ? OR linkedin_url LIKE ? OR country LIKE ? OR state LIKE ? OR lead_source LIKE ? OR notes LIKE ?)`
    );
    params.push(term, term, term, term, term, term, term, term, term, term, term, term);
  }

  if (query.channel === 'whatsapp') {
    where.push(`whatsapp_normalized != ''`);
  } else if (query.channel === 'linkedin') {
    where.push(`linkedin_normalized != ''`);
  }

  if (query.whatsappStatus && query.whatsappStatus !== 'all') {
    where.push(`whatsapp_status = ?`);
    params.push(query.whatsappStatus);
  }

  if (query.linkedinStatus && query.linkedinStatus !== 'all') {
    where.push(`linkedin_status = ?`);
    params.push(query.linkedinStatus);
  }

  if (query.duplicatesOnly === 'true' || query.duplicatesOnly === '1') {
    where.push(`is_duplicate = 1`);
  }

  if (query.optInOnly === 'true' || query.optInOnly === '1') {
    where.push(`whatsapp_opt_in = 1`);
  }

  if (query.deliverability && query.deliverability !== 'all') {
    where.push(`whatsapp_deliverability = ?`);
    params.push(query.deliverability);
  }

  if (query.verificationStatus && query.verificationStatus !== 'all') {
    where.push(`verification_status = ?`);
    params.push(query.verificationStatus);
  }

  if (query.country && query.country !== 'all') {
    where.push(`country = ?`);
    params.push(query.country);
  }

  return { whereSql: where.join(' AND '), params };
}

const LEAD_SORT_COLUMNS = {
  id: 'id',
  name: 'LOWER(name)',
  company: 'LOWER(company)',
  designation: 'LOWER(designation)',
  email: 'LOWER(email)',
  country: 'LOWER(country)',
  verification_status: 'LOWER(verification_status)',
  whatsapp_deliverability: 'LOWER(whatsapp_deliverability)',
  whatsapp_status: 'LOWER(whatsapp_status)',
  linkedin_status: 'LOWER(linkedin_status)',
  created_at: 'created_at',
};

function buildLeadOrderBy(query = {}) {
  const col = LEAD_SORT_COLUMNS[query.sortBy] || 'id';
  const dir = String(query.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  return `${col} ${dir}, id DESC`;
}

router.get('/stats', (req, res) => {
  const userId = req.user.id;
  const leadCounts = db
    .prepare(
      `SELECT
        COUNT(*) AS totalLeads,
        SUM(CASE WHEN linkedin_normalized != '' THEN 1 ELSE 0 END) AS linkedinProfiles,
        SUM(CASE WHEN whatsapp_normalized != '' THEN 1 ELSE 0 END) AS whatsappNumbers,
        SUM(CASE WHEN is_duplicate = 1 THEN 1 ELSE 0 END) AS duplicates,
        COUNT(DISTINCT CASE WHEN duplicate_group != '' THEN duplicate_group END) AS duplicateGroups,
        SUM(CASE WHEN whatsapp_opt_in = 1 THEN 1 ELSE 0 END) AS optedInLeads,
        SUM(CASE WHEN verification_status = 'Verified' OR whatsapp_deliverability = 'Deliverable' THEN 1 ELSE 0 END) AS verifiedContacts,
        SUM(CASE WHEN whatsapp_deliverability = 'Deliverable' THEN 1 ELSE 0 END) AS deliverableCount,
        SUM(CASE WHEN whatsapp_deliverability = 'Undeliverable' THEN 1 ELSE 0 END) AS undeliverableCount,
        SUM(CASE WHEN linkedin_status IN ('Accepted', 'Replied') THEN 1 ELSE 0 END) AS responsesCount,
        SUM(CASE WHEN linkedin_status = 'Pending' THEN 1 ELSE 0 END) AS linkedinPending,
        SUM(CASE WHEN linkedin_status = 'Approved' THEN 1 ELSE 0 END) AS linkedinApproved,
        SUM(CASE WHEN linkedin_status IN ('Sent', 'Connection Prepared', 'Followed') THEN 1 ELSE 0 END) AS linkedinActioned,
        SUM(CASE WHEN whatsapp_status = 'Sent' THEN 1 ELSE 0 END) AS whatsappLeadsSent,
        SUM(CASE WHEN whatsapp_status = 'Failed' THEN 1 ELSE 0 END) AS whatsappLeadsFailed,
        SUM(CASE WHEN whatsapp_status = 'Pending' THEN 1 ELSE 0 END) AS whatsappLeadsPending
       FROM leads WHERE user_id = ?`
    )
    .get(userId);

  const msgCounts = db
    .prepare(
      `SELECT
        SUM(CASE WHEN delivery_status = 'sent' THEN 1 ELSE 0 END) AS messagesSent,
        SUM(CASE WHEN delivery_status = 'pending' AND approval_status != 'rejected' THEN 1 ELSE 0 END) AS pendingMessages,
        SUM(CASE WHEN delivery_status = 'failed' THEN 1 ELSE 0 END) AS failedMessages,
        SUM(CASE WHEN approval_status = 'approved' AND delivery_status = 'pending' THEN 1 ELSE 0 END) AS approvedReady,
        SUM(CASE WHEN approval_status = 'draft' AND delivery_status = 'pending' THEN 1 ELSE 0 END) AS awaitingApproval,
        SUM(CASE WHEN channel = 'whatsapp' AND delivery_status = 'sent' THEN 1 ELSE 0 END) AS whatsappSent,
        SUM(CASE WHEN channel = 'whatsapp' AND delivery_status = 'pending' AND approval_status != 'rejected' THEN 1 ELSE 0 END) AS whatsappPending,
        SUM(CASE WHEN channel = 'whatsapp' AND delivery_status = 'failed' THEN 1 ELSE 0 END) AS whatsappFailed,
        SUM(CASE WHEN channel = 'linkedin' AND delivery_status = 'sent' THEN 1 ELSE 0 END) AS linkedinSent,
        SUM(CASE WHEN channel = 'linkedin' AND delivery_status = 'pending' AND approval_status != 'rejected' THEN 1 ELSE 0 END) AS linkedinPendingMsgs,
        SUM(CASE WHEN channel = 'linkedin' AND delivery_status = 'failed' THEN 1 ELSE 0 END) AS linkedinFailedMsgs
       FROM messages WHERE user_id = ?`
    )
    .get(userId);

  const timelineRows = db
    .prepare(
      `SELECT
        substr(COALESCE(NULLIF(sent_at, ''), NULLIF(scheduled_at, ''), created_at), 1, 10) AS day,
        SUM(CASE WHEN delivery_status = 'sent' THEN 1 ELSE 0 END) AS sent,
        SUM(CASE WHEN delivery_status = 'pending' AND approval_status != 'rejected' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN delivery_status = 'failed' THEN 1 ELSE 0 END) AS failed
       FROM messages
       WHERE user_id = ?
       GROUP BY day
       ORDER BY day DESC
       LIMIT 14`
    )
    .all(userId);

  const timelineMap = new Map(timelineRows.map((r) => [r.day, r]));
  const dailyTimeline = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const hit = timelineMap.get(d);
    dailyTimeline.push({
      date: d,
      label: d.slice(5),
      sent: Number(hit?.sent || 0),
      pending: Number(hit?.pending || 0),
      failed: Number(hit?.failed || 0),
    });
  }

  return res.json({
    totalLeads: Number(leadCounts?.totalLeads || 0),
    linkedinProfiles: Number(leadCounts?.linkedinProfiles || 0),
    whatsappNumbers: Number(leadCounts?.whatsappNumbers || 0),
    duplicates: Number(leadCounts?.duplicates || 0),
    duplicateGroups: Number(leadCounts?.duplicateGroups || 0),
    optedInLeads: Number(leadCounts?.optedInLeads || 0),
    verifiedContacts: Number(leadCounts?.verifiedContacts || 0),
    deliverableCount: Number(leadCounts?.deliverableCount || 0),
    undeliverableCount: Number(leadCounts?.undeliverableCount || 0),
    responsesCount: Number(leadCounts?.responsesCount || 0),
    messagesSent: Number(msgCounts?.messagesSent || 0),
    pendingMessages: Number(msgCounts?.pendingMessages || 0),
    failedMessages: Number(msgCounts?.failedMessages || 0),
    approvedReady: Number(msgCounts?.approvedReady || 0),
    awaitingApproval: Number(msgCounts?.awaitingApproval || 0),
    whatsappSent: Number(msgCounts?.whatsappSent || 0),
    linkedinSent: Number(msgCounts?.linkedinSent || 0),
    channelBreakdown: {
      whatsapp: {
        leads: Number(leadCounts?.whatsappNumbers || 0),
        deliverable: Number(leadCounts?.deliverableCount || 0),
        sent: Number(msgCounts?.whatsappSent || 0),
        pending: Number(msgCounts?.whatsappPending || 0),
        failed: Number(msgCounts?.whatsappFailed || 0),
      },
      linkedin: {
        leads: Number(leadCounts?.linkedinProfiles || 0),
        pending: Number(leadCounts?.linkedinPending || 0),
        approved: Number(leadCounts?.linkedinApproved || 0),
        actioned: Number(leadCounts?.linkedinActioned || 0),
        responses: Number(leadCounts?.responsesCount || 0),
        sent: Number(msgCounts?.linkedinSent || 0),
        queued: Number(msgCounts?.linkedinPendingMsgs || 0),
        failed: Number(msgCounts?.linkedinFailedMsgs || 0),
      },
    },
    dailyTimeline,
  });
});

router.get('/', (req, res) => {
  const { whereSql, params } = buildLeadFilterQuery(req.user.id, req.query);
  const orderBy = buildLeadOrderBy(req.query);
  const rows = db
    .prepare(`SELECT * FROM leads WHERE ${whereSql} ORDER BY ${orderBy}`)
    .all(...params);
  return res.json({ leads: rows });
});

router.post('/parse-upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please select an Excel (.xlsx, .xls) or CSV file.' });
  }
  try {
    const workbook = XLSX.read(req.file.buffer, { type: 'buffer', raw: false });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return res.status(400).json({ error: 'The uploaded file has no readable sheets.' });
    }
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    if (!rows.length) {
      return res.status(400).json({ error: 'The uploaded file is empty.' });
    }
    const headers = Object.keys(rows[0]);
    const mapping = detectColumnMapping(headers);

    return res.json({
      fileName: req.file.originalname,
      sheetName: firstSheetName,
      totalRows: rows.length,
      headers,
      detectedMapping: mapping,
      previewRows: rows.slice(0, 8),
      rows,
    });
  } catch (err) {
    return res.status(400).json({ error: `Failed to parse spreadsheet: ${err.message}` });
  }
});

router.post('/import', async (req, res) => {
  const {
    rows,
    mapping,
    defaultOptIn = false,
    autoCheckWhatsApp = true,
    fileName = 'upload',
  } = req.body || {};
  if (!Array.isArray(rows) || !rows.length) {
    return res.status(400).json({ error: 'No rows provided to import.' });
  }
  if (!mapping || typeof mapping !== 'object') {
    return res.status(400).json({ error: 'Column mapping is required.' });
  }

  const countryCode = getUserDefaultCountryCode(req.user.id);

  const insertStmt = db.prepare(`
    INSERT INTO leads (
      user_id, name, first_name, last_name, company, designation, email,
      whatsapp_number, whatsapp_normalized, linkedin_url, linkedin_normalized,
      country, state, lead_source, verification_status, whatsapp_opt_in, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let imported = 0;
  let skippedEmpty = 0;
  const importedIds = [];

  db.exec('BEGIN');
  try {
    for (const row of rows) {
      const rawName = mapping.name ? String(row[mapping.name] ?? '').trim() : '';
      const rawFirst = mapping.first_name ? String(row[mapping.first_name] ?? '').trim() : '';
      const rawLast = mapping.last_name ? String(row[mapping.last_name] ?? '').trim() : '';
      const synced = syncNameFields({ name: rawName, first_name: rawFirst, last_name: rawLast });
      const company = mapping.company ? String(row[mapping.company] ?? '').trim() : '';
      const designation = mapping.designation ? String(row[mapping.designation] ?? '').trim() : '';
      const email = mapping.email ? String(row[mapping.email] ?? '').trim() : '';
      const rawPhone = mapping.whatsapp_number ? String(row[mapping.whatsapp_number] ?? '').trim() : '';
      const rawLinkedin = mapping.linkedin_url ? String(row[mapping.linkedin_url] ?? '').trim() : '';
      const country = mapping.country ? String(row[mapping.country] ?? '').trim() : '';
      const state = mapping.state ? String(row[mapping.state] ?? '').trim() : '';
      const leadSource = mapping.lead_source ? String(row[mapping.lead_source] ?? '').trim() : 'Spreadsheet Import';
      const verificationStatus = mapping.verification_status
        ? String(row[mapping.verification_status] ?? '').trim() || 'Unverified'
        : 'Unverified';
      const notes = mapping.notes ? String(row[mapping.notes] ?? '').trim() : '';

      let optIn = defaultOptIn ? 1 : 0;
      if (mapping.whatsapp_opt_in) {
        const rawOpt = String(row[mapping.whatsapp_opt_in] ?? '').trim().toLowerCase();
        if (['1', 'true', 'yes', 'y', 'opted-in', 'opted in'].includes(rawOpt)) optIn = 1;
        else if (['0', 'false', 'no', 'n'].includes(rawOpt)) optIn = 0;
      }

      if (!rawName && !rawFirst && !rawLast && !company && !email && !rawPhone && !rawLinkedin) {
        skippedEmpty++;
        continue;
      }

      const waNorm = normalizePhone(rawPhone, countryCode);
      const liHref = formatLinkedInHref(rawLinkedin);
      const liNorm = normalizeLinkedInUrl(rawLinkedin);

      const info = insertStmt.run(
        req.user.id,
        synced.name,
        synced.first_name,
        synced.last_name,
        company,
        designation,
        email,
        rawPhone,
        waNorm,
        liHref,
        liNorm,
        country,
        state,
        leadSource,
        verificationStatus,
        optIn,
        notes
      );
      importedIds.push(Number(info.lastInsertRowid));
      imported++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: `Import failed: ${err.message}` });
  }

  recomputeDuplicates(req.user.id);
  const dupCount = db
    .prepare(`SELECT COUNT(*) AS cnt FROM leads WHERE user_id = ? AND is_duplicate = 1`)
    .get(req.user.id)?.cnt || 0;

  let checkedCount = 0;
  let deliverableCount = 0;
  let undeliverableCount = 0;
  if (autoCheckWhatsApp && importedIds.length > 0 && getWhatsAppStatus(req.user.id).connected) {
    try {
      const checkRes = await checkWhatsAppDeliverability(req.user.id, importedIds);
      checkedCount = checkRes.checked;
      deliverableCount = checkRes.deliverable;
      undeliverableCount = checkRes.undeliverable;
    } catch {}
  }

  logActivity(req.user.id, {
    channel: 'system',
    action: 'Lead spreadsheet imported',
    status: 'success',
    details: `Imported ${imported} leads from "${fileName}" (${skippedEmpty} empty skipped, ${dupCount} duplicates${
      checkedCount > 0
        ? `, WhatsApp verified: ${deliverableCount} Deliverable / ${undeliverableCount} Undeliverable`
        : ''
    }).`,
  });

  return res.status(201).json({
    imported,
    skippedEmpty,
    flaggedDuplicates: dupCount,
    checkedCount,
    deliverableCount,
    undeliverableCount,
  });
});

router.post('/', (req, res) => {
  const {
    name = '',
    first_name = '',
    last_name = '',
    company = '',
    designation = '',
    email = '',
    whatsapp_number = '',
    linkedin_url = '',
    country = '',
    state = '',
    lead_source = 'Manual Entry',
    verification_status = 'Unverified',
    whatsapp_opt_in = false,
    notes = '',
  } = req.body || {};

  const synced = syncNameFields({ name, first_name, last_name });
  if (
    !name.trim() &&
    !first_name.trim() &&
    !last_name.trim() &&
    !company.trim() &&
    !whatsapp_number.trim() &&
    !linkedin_url.trim()
  ) {
    return res.status(400).json({ error: 'Provide at least a name, WhatsApp number, or LinkedIn URL.' });
  }

  const countryCode = getUserDefaultCountryCode(req.user.id);

  const liHref = formatLinkedInHref(linkedin_url);
  const result = db
    .prepare(
      `INSERT INTO leads (
        user_id, name, first_name, last_name, company, designation, email,
        whatsapp_number, whatsapp_normalized, linkedin_url, linkedin_normalized,
        country, state, lead_source, verification_status, whatsapp_opt_in, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.id,
      synced.name,
      synced.first_name,
      synced.last_name,
      company.trim(),
      designation.trim(),
      email.trim(),
      whatsapp_number.trim(),
      normalizePhone(whatsapp_number, countryCode),
      liHref,
      normalizeLinkedInUrl(liHref),
      country.trim(),
      state.trim(),
      lead_source.trim() || 'Manual Entry',
      verification_status.trim() || 'Unverified',
      whatsapp_opt_in ? 1 : 0,
      notes.trim()
    );

  recomputeDuplicates(req.user.id);
  const lead = db.prepare(`SELECT * FROM leads WHERE id = ?`).get(Number(result.lastInsertRowid));
  logActivity(req.user.id, {
    leadId: lead.id,
    channel: 'system',
    action: 'Lead added',
    status: 'info',
    details: `Added ${lead.name} (${lead.company || 'No company'})`,
  });
  return res.status(201).json({ lead });
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare(`SELECT * FROM leads WHERE id = ? AND user_id = ?`)
    .get(id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Lead not found.' });
  }

  const countryCode = getUserDefaultCountryCode(req.user.id);

  const synced = syncNameFields({
    name: req.body.name !== undefined ? req.body.name : existing.name,
    first_name:
      req.body.first_name !== undefined
        ? req.body.first_name
        : req.body.name !== undefined
          ? ''
          : existing.first_name,
    last_name:
      req.body.last_name !== undefined
        ? req.body.last_name
        : req.body.name !== undefined
          ? ''
          : existing.last_name,
  });
  const company = req.body.company !== undefined ? String(req.body.company).trim() : existing.company;
  const designation =
    req.body.designation !== undefined ? String(req.body.designation).trim() : existing.designation || '';
  const email = req.body.email !== undefined ? String(req.body.email).trim() : existing.email;
  const whatsapp_number =
    req.body.whatsapp_number !== undefined
      ? String(req.body.whatsapp_number).trim()
      : existing.whatsapp_number;
  const rawLi =
    req.body.linkedin_url !== undefined
      ? String(req.body.linkedin_url).trim()
      : existing.linkedin_url;
  const linkedin_url = formatLinkedInHref(rawLi);
  const country = req.body.country !== undefined ? String(req.body.country).trim() : existing.country || '';
  const state = req.body.state !== undefined ? String(req.body.state).trim() : existing.state || '';
  const lead_source =
    req.body.lead_source !== undefined ? String(req.body.lead_source).trim() : existing.lead_source || '';
  const verification_status =
    req.body.verification_status !== undefined
      ? String(req.body.verification_status).trim()
      : existing.verification_status || 'Unverified';
  const whatsapp_opt_in =
    req.body.whatsapp_opt_in !== undefined
      ? req.body.whatsapp_opt_in
        ? 1
        : 0
      : existing.whatsapp_opt_in;
  const linkedin_status =
    req.body.linkedin_status !== undefined ? req.body.linkedin_status : existing.linkedin_status;
  const whatsapp_status =
    req.body.whatsapp_status !== undefined ? req.body.whatsapp_status : existing.whatsapp_status;
  const notes = req.body.notes !== undefined ? String(req.body.notes).trim() : existing.notes;

  const whatsapp_deliverability =
    whatsapp_number !== existing.whatsapp_number
      ? 'Not Checked'
      : existing.whatsapp_deliverability;
  const whatsapp_deliverability_note =
    whatsapp_number !== existing.whatsapp_number ? '' : existing.whatsapp_deliverability_note;
  const whatsapp_checked_at =
    whatsapp_number !== existing.whatsapp_number ? '' : existing.whatsapp_checked_at;

  db.prepare(
    `UPDATE leads SET
      name = ?, first_name = ?, last_name = ?, company = ?, designation = ?,
      email = ?, whatsapp_number = ?, whatsapp_normalized = ?,
      linkedin_url = ?, linkedin_normalized = ?, country = ?, state = ?,
      lead_source = ?, verification_status = ?, whatsapp_opt_in = ?,
      linkedin_status = ?, whatsapp_status = ?, whatsapp_deliverability = ?,
      whatsapp_deliverability_note = ?, whatsapp_checked_at = ?,
      notes = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
    synced.name,
    synced.first_name,
    synced.last_name,
    company,
    designation,
    email,
    whatsapp_number,
    normalizePhone(whatsapp_number, countryCode),
    linkedin_url,
    normalizeLinkedInUrl(linkedin_url),
    country,
    state,
    lead_source,
    verification_status,
    whatsapp_opt_in,
    linkedin_status,
    whatsapp_status,
    whatsapp_deliverability,
    whatsapp_deliverability_note,
    whatsapp_checked_at,
    notes,
    id,
    req.user.id
  );

  recomputeDuplicates(req.user.id);
  const updated = db.prepare(`SELECT * FROM leads WHERE id = ?`).get(id);
  return res.json({ lead: updated });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare(`SELECT id, name FROM leads WHERE id = ? AND user_id = ?`)
    .get(id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Lead not found.' });
  }
  db.prepare(`DELETE FROM leads WHERE id = ? AND user_id = ?`).run(id, req.user.id);
  recomputeDuplicates(req.user.id);
  logActivity(req.user.id, {
    channel: 'system',
    action: 'Lead deleted',
    status: 'info',
    details: `Deleted lead "${existing.name}"`,
  });
  return res.json({ ok: true });
});

router.post('/bulk-delete', (req, res) => {
  const { ids, deleteAll = false } = req.body || {};
  if (deleteAll) {
    const resDel = db.prepare(`DELETE FROM leads WHERE user_id = ?`).run(req.user.id);
    logActivity(req.user.id, {
      channel: 'system',
      action: 'All leads cleared',
      status: 'warning',
      details: `Removed ${resDel.changes} leads from database.`,
    });
    return res.json({ deleted: Number(resDel.changes) });
  }
  if (!Array.isArray(ids) || !ids.length) {
    return res.status(400).json({ error: 'No lead IDs provided.' });
  }
  const placeholders = ids.map(() => '?').join(',');
  const resDel = db
    .prepare(`DELETE FROM leads WHERE user_id = ? AND id IN (${placeholders})`)
    .run(req.user.id, ...ids.map(Number));
  recomputeDuplicates(req.user.id);
  return res.json({ deleted: Number(resDel.changes) });
});

router.post('/load-sample', (req, res) => {
  seedSampleLeadsForUser(req.user.id);
  return res.json({ ok: true });
});

router.get('/duplicates', (req, res) => {
  const dupLeads = db
    .prepare(
      `SELECT * FROM leads WHERE user_id = ? AND is_duplicate = 1 ORDER BY duplicate_group ASC, id ASC`
    )
    .all(req.user.id);

  const groupsMap = new Map();
  for (const lead of dupLeads) {
    if (!groupsMap.has(lead.duplicate_group)) {
      groupsMap.set(lead.duplicate_group, []);
    }
    groupsMap.get(lead.duplicate_group).push(lead);
  }

  const groups = Array.from(groupsMap.entries()).map(([groupId, items]) => ({
    groupId,
    records: items,
    keepId: items[0]?.id,
    duplicateIds: items.slice(1).map((r) => r.id),
  }));

  return res.json({ groups, totalDuplicateRecords: dupLeads.length });
});

router.post('/duplicates/resolve', (req, res) => {
  const { mode = 'auto_merge', deleteIds = [] } = req.body || {};

  if (mode === 'delete_ids') {
    if (!Array.isArray(deleteIds) || !deleteIds.length) {
      return res.status(400).json({ error: 'Select at least one duplicate record to remove.' });
    }
    const placeholders = deleteIds.map(() => '?').join(',');
    const delRes = db
      .prepare(`DELETE FROM leads WHERE user_id = ? AND id IN (${placeholders})`)
      .run(req.user.id, ...deleteIds.map(Number));
    recomputeDuplicates(req.user.id);
    logActivity(req.user.id, {
      channel: 'system',
      action: 'Duplicates removed',
      status: 'success',
      details: `Removed ${delRes.changes} duplicate lead record(s).`,
    });
    return res.json({ removed: Number(delRes.changes) });
  }

  // Auto-merge: keep earliest record in each group, fill any empty fields from duplicates, delete duplicates
  const dupLeads = db
    .prepare(
      `SELECT * FROM leads WHERE user_id = ? AND is_duplicate = 1 ORDER BY duplicate_group ASC, id ASC`
    )
    .all(req.user.id);

  const groups = new Map();
  for (const l of dupLeads) {
    if (!groups.has(l.duplicate_group)) groups.set(l.duplicate_group, []);
    groups.get(l.duplicate_group).push(l);
  }

  let mergedGroups = 0;
  let removed = 0;

  db.exec('BEGIN');
  try {
    for (const records of groups.values()) {
      if (records.length < 2) continue;
      const primary = { ...records[0] };
      const extras = records.slice(1);
      for (const ex of extras) {
        if (!primary.company && ex.company) primary.company = ex.company;
        if (!primary.email && ex.email) primary.email = ex.email;
        if (!primary.whatsapp_number && ex.whatsapp_number) {
          primary.whatsapp_number = ex.whatsapp_number;
          primary.whatsapp_normalized = ex.whatsapp_normalized;
        }
        if (!primary.linkedin_url && ex.linkedin_url) {
          primary.linkedin_url = ex.linkedin_url;
          primary.linkedin_normalized = ex.linkedin_normalized;
        }
        if (!primary.whatsapp_opt_in && ex.whatsapp_opt_in) primary.whatsapp_opt_in = 1;
        if (ex.notes && !primary.notes.includes(ex.notes)) {
          primary.notes = primary.notes ? `${primary.notes} | ${ex.notes}` : ex.notes;
        }
      }

      db.prepare(
        `UPDATE leads SET company = ?, email = ?, whatsapp_number = ?, whatsapp_normalized = ?,
         linkedin_url = ?, linkedin_normalized = ?, whatsapp_opt_in = ?, notes = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      ).run(
        primary.company,
        primary.email,
        primary.whatsapp_number,
        primary.whatsapp_normalized,
        primary.linkedin_url,
        primary.linkedin_normalized,
        primary.whatsapp_opt_in,
        primary.notes,
        primary.id,
        req.user.id
      );

      for (const ex of extras) {
        db.prepare(`DELETE FROM leads WHERE id = ? AND user_id = ?`).run(ex.id, req.user.id);
        removed++;
      }
      mergedGroups++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: `Deduplication failed: ${err.message}` });
  }

  recomputeDuplicates(req.user.id);
  logActivity(req.user.id, {
    channel: 'system',
    action: 'Duplicates merged & cleaned',
    status: 'success',
    details: `Merged ${mergedGroups} duplicate group(s) and removed ${removed} duplicate record(s).`,
  });
  return res.json({ mergedGroups, removed });
});

router.get('/export', (req, res) => {
  const { whereSql, params } = buildLeadFilterQuery(req.user.id, req.query);
  const orderBy = buildLeadOrderBy(req.query);
  const format = String(req.query.format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
  const rows = db
    .prepare(`SELECT * FROM leads WHERE ${whereSql} ORDER BY ${orderBy}`)
    .all(...params);
  const settings = db
    .prepare(`SELECT export_include_notes FROM settings WHERE user_id = ?`)
    .get(req.user.id);
  const includeNotes = settings ? Boolean(settings.export_include_notes) : true;

  const exportRows = rows.map((r) => {
    const split = splitFullName(r.name);
    const base = {
      Name: r.name,
      'First Name': r.first_name || split.first_name,
      'Last Name': r.last_name || split.last_name,
      Company: r.company,
      Designation: r.designation || '',
      Email: r.email,
      'WhatsApp Number': r.whatsapp_number,
      'Normalized Number': r.whatsapp_normalized,
      'WhatsApp Deliverability': r.whatsapp_deliverability || 'Not Checked',
      'LinkedIn URL': r.linkedin_url,
      Country: r.country || '',
      State: r.state || '',
      'Lead Source': r.lead_source || '',
      'Verification Status': r.verification_status || 'Unverified',
      'WhatsApp Opt-In': r.whatsapp_opt_in ? 'Yes' : 'No',
      'WhatsApp Status': r.whatsapp_status,
      'LinkedIn Status': r.linkedin_status,
      Duplicate: r.is_duplicate ? 'Yes' : 'No',
    };
    if (includeNotes) base.Notes = r.notes;
    return base;
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(exportRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Leads');
  const dateStr = new Date().toISOString().slice(0, 10);

  logActivity(req.user.id, {
    channel: 'system',
    action: `Leads exported to ${format.toUpperCase()}`,
    status: 'info',
    details: `Exported ${exportRows.length} filtered lead record(s) to ${format.toUpperCase()}.`,
  });

  if (format === 'csv') {
    const csvStr = XLSX.utils.sheet_to_csv(ws);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="rk-outreach-leads-${dateStr}.csv"`);
    return res.send(csvStr);
  }

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="rk-outreach-leads-${dateStr}.xlsx"`);
  return res.send(buffer);
});

router.get('/sample-template', (_req, res) => {
  const sample = [
    {
      'First Name': 'Jane',
      'Last Name': 'Doe',
      Company: 'Acme Growth Inc',
      Designation: 'Head of Growth',
      Email: 'jane@acmegrowth.com',
      'WhatsApp Number': '+14155550101',
      'LinkedIn URL': 'https://www.linkedin.com/in/jane-doe-acme',
      Country: 'United States',
      State: 'California',
      'Lead Source': 'Inbound Webinar',
      'WhatsApp Opt-In': 'Yes',
      Notes: 'Decision maker',
    },
    {
      'First Name': 'Rahul',
      'Last Name': 'Mehta',
      Company: 'Velocity Cloud',
      Designation: 'VP Sales',
      Email: 'rahul@velocitycloud.io',
      'WhatsApp Number': '+919820012345',
      'LinkedIn URL': 'https://www.linkedin.com/in/rahul-mehta-cloud',
      Country: 'India',
      State: 'Maharashtra',
      'Lead Source': 'Partner Referral',
      'WhatsApp Opt-In': 'Yes',
      Notes: 'Interested in enterprise rollout',
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sample);
  XLSX.utils.book_append_sheet(wb, ws, 'Template');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="rk-outreach-sample-template.xlsx"');
  return res.send(buffer);
});

export default router;
