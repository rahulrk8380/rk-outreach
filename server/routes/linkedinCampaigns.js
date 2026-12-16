import express from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import {
  db,
  normalizeLinkedInUrl,
  recomputeDuplicates,
  logActivity,
} from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { renderPersonalizedMessage } from './messages.js';

const router = express.Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

export function validateLinkedInProfileUrl(rawUrl) {
  const raw = String(rawUrl || '').trim();
  if (!raw) {
    return { valid: false, formattedUrl: '', normalizedUrl: '', reason: 'Missing LinkedIn URL' };
  }
  if (/\s/.test(raw)) {
    return { valid: false, formattedUrl: '', normalizedUrl: '', reason: 'URL contains spaces' };
  }

  let candidate = raw;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^([a-z0-9-]+\.)?linkedin\.com\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return {
        valid: false,
        formattedUrl: '',
        normalizedUrl: '',
        reason: 'Must be a valid linkedin.com/in/... profile URL',
      };
    }
  }

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) {
      return {
        valid: false,
        formattedUrl: '',
        normalizedUrl: '',
        reason: 'Domain is not linkedin.com',
      };
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const isProfilePath =
      /^\/in\/[^/]+$/i.test(cleanPath) || /^\/pub\/[^/]+/i.test(cleanPath);
    if (!isProfilePath) {
      return {
        valid: false,
        formattedUrl: '',
        normalizedUrl: '',
        reason: 'Expected a LinkedIn profile path (/in/username)',
      };
    }

    const formattedUrl = `https://www.linkedin.com${cleanPath}`;
    const normalizedUrl = normalizeLinkedInUrl(formattedUrl);
    return { valid: true, formattedUrl, normalizedUrl, reason: '' };
  } catch {
    return { valid: false, formattedUrl: '', normalizedUrl: '', reason: 'Malformed URL' };
  }
}

function detectCampaignColumns(headers = []) {
  const norm = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const mapping = {
    name: '',
    first_name: '',
    last_name: '',
    company: '',
    job_title: '',
    linkedin_url: '',
  };

  const matchers = [
    ['linkedin_url', ['linkedin profile url', 'linkedin url', 'linkedin link', 'linkedin profile', 'linkedin', 'profile url', 'li url']],
    ['job_title', ['job title', 'designation', 'title', 'role', 'position']],
    ['company', ['company name', 'company', 'organization', 'organisation', 'business']],
    ['first_name', ['first name', 'firstname', 'given name']],
    ['last_name', ['last name', 'lastname', 'surname']],
    ['name', ['prospect name', 'contact name', 'full name', 'lead name', 'name']],
  ];

  for (const header of headers) {
    const hNorm = norm(header);
    for (const [field, keywords] of matchers) {
      if (mapping[field]) continue;
      if (keywords.some((k) => hNorm === k || hNorm.includes(k))) {
        mapping[field] = header;
        break;
      }
    }
  }
  return mapping;
}

function buildCampaignSummary(campaignRow) {
  const stats = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status NOT IN ('Pending', 'Processing') THEN 1 ELSE 0 END) AS processed,
        SUM(CASE WHEN status = 'Sent' THEN 1 ELSE 0 END) AS sent,
        SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'Processing' THEN 1 ELSE 0 END) AS processing,
        SUM(CASE WHEN status = 'Already connected' THEN 1 ELSE 0 END) AS alreadyConnected,
        SUM(CASE WHEN status IN ('Pending on LinkedIn', 'Connect unavailable') THEN 1 ELSE 0 END) AS otherCompleted,
        SUM(CASE WHEN status IN ('Failed', 'Invalid URL', 'Duplicate URL') THEN 1 ELSE 0 END) AS failedSkipped
       FROM linkedin_campaign_items WHERE campaign_id = ?`
    )
    .get(campaignRow.id);

  return {
    ...campaignRow,
    stats: {
      total: Number(stats?.total || 0),
      processed: Number(stats?.processed || 0),
      sent: Number(stats?.sent || 0),
      pending: Number(stats?.pending || 0),
      processing: Number(stats?.processing || 0),
      alreadyConnected: Number(stats?.alreadyConnected || 0),
      otherCompleted: Number(stats?.otherCompleted || 0),
      failedSkipped: Number(stats?.failedSkipped || 0),
    },
  };
}

function advanceNextEligibleItem(campaignId) {
  const existingProcessing = db
    .prepare(
      `SELECT id FROM linkedin_campaign_items
       WHERE campaign_id = ? AND status = 'Processing'
       ORDER BY id ASC LIMIT 1`
    )
    .get(campaignId);
  if (existingProcessing) return existingProcessing.id;

  const nextPending = db
    .prepare(
      `SELECT id FROM linkedin_campaign_items
       WHERE campaign_id = ? AND status = 'Pending'
       ORDER BY id ASC LIMIT 1`
    )
    .get(campaignId);

  if (nextPending) {
    db.prepare(
      `UPDATE linkedin_campaign_items SET status = 'Processing', updated_at = datetime('now') WHERE id = ?`
    ).run(nextPending.id);
    return nextPending.id;
  }

  db.prepare(
    `UPDATE linkedin_campaigns
     SET status = 'completed', completed_at = COALESCE(completed_at, datetime('now')), updated_at = datetime('now')
     WHERE id = ? AND status IN ('running', 'paused')`
  ).run(campaignId);
  return null;
}

router.get('/', (req, res) => {
  const rows = db
    .prepare(`SELECT * FROM linkedin_campaigns WHERE user_id = ? ORDER BY id DESC`)
    .all(req.user.id);
  return res.json({ campaigns: rows.map(buildCampaignSummary) });
});

router.post('/preview-upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please select an Excel (.xlsx, .xls) or CSV file.' });
  }

  let workbook;
  try {
    workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
  } catch {
    return res.status(400).json({ error: 'Could not read file. Ensure it is a valid .xlsx, .xls, or .csv spreadsheet.' });
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return res.status(400).json({ error: 'Spreadsheet has no sheets.' });
  }

  const rawRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });
  if (!rawRows.length) {
    return res.status(400).json({ error: 'Uploaded spreadsheet contains no rows.' });
  }

  const headers = Object.keys(rawRows[0] || {});
  const mapping = detectCampaignColumns(headers);

  const existingLeadUrls = new Set(
    db
      .prepare(`SELECT linkedin_normalized FROM leads WHERE user_id = ? AND linkedin_normalized != ''`)
      .all(req.user.id)
      .map((r) => r.linkedin_normalized)
  );

  const seenInUpload = new Set();
  const validated = [];
  let eligibleCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const fullNameRaw = mapping.name ? String(r[mapping.name] ?? '').trim() : '';
    const fn = mapping.first_name ? String(r[mapping.first_name] ?? '').trim() : '';
    const ln = mapping.last_name ? String(r[mapping.last_name] ?? '').trim() : '';
    const prospect_name = fullNameRaw || `${fn} ${ln}`.trim() || `Prospect ${i + 1}`;
    const company = mapping.company ? String(r[mapping.company] ?? '').trim() : '';
    const job_title = mapping.job_title ? String(r[mapping.job_title] ?? '').trim() : '';
    const rawUrl = mapping.linkedin_url ? String(r[mapping.linkedin_url] ?? '').trim() : '';

    const check = validateLinkedInProfileUrl(rawUrl);
    let validationStatus = 'Pending';
    let errorNote = '';

    if (!check.valid) {
      validationStatus = 'Invalid URL';
      errorNote = check.reason;
      invalidCount++;
    } else if (seenInUpload.has(check.normalizedUrl)) {
      validationStatus = 'Duplicate URL';
      errorNote = 'Duplicate LinkedIn profile URL in file';
      duplicateCount++;
    } else {
      seenInUpload.add(check.normalizedUrl);
      eligibleCount++;
    }

    validated.push({
      prospect_name,
      company,
      job_title,
      linkedin_url: check.valid ? check.formattedUrl : rawUrl,
      linkedin_normalized: check.normalizedUrl,
      status: validationStatus,
      error_note: errorNote,
      inLeadDatabase: check.valid ? existingLeadUrls.has(check.normalizedUrl) : false,
    });
  }

  return res.json({
    fileName: req.file.originalname,
    totalRows: validated.length,
    eligibleCount,
    invalidCount,
    duplicateCount,
    mapping,
    prospects: validated,
  });
});

router.post('/', (req, res) => {
  const {
    name,
    templateBody,
    prospects = [],
    useExistingLeads = false,
    leadIds = [],
    saveToLeads = true,
  } = req.body || {};

  const campaignName = String(name || '').trim() || `LinkedIn Campaign ${new Date().toLocaleDateString()}`;
  const template = String(templateBody || '').trim();
  if (!template) {
    return res.status(400).json({ error: 'Connection message template cannot be empty.' });
  }

  let inputRows = [];
  if (useExistingLeads) {
    let dbLeads = [];
    if (Array.isArray(leadIds) && leadIds.length > 0) {
      const ph = leadIds.map(() => '?').join(',');
      dbLeads = db
        .prepare(`SELECT * FROM leads WHERE user_id = ? AND id IN (${ph}) ORDER BY id ASC`)
        .all(req.user.id, ...leadIds.map(Number));
    } else {
      dbLeads = db
        .prepare(
          `SELECT * FROM leads WHERE user_id = ? AND linkedin_normalized != '' AND linkedin_status = 'Not Started' ORDER BY id ASC`
        )
        .all(req.user.id);
    }
    inputRows = dbLeads.map((l) => ({
      lead_id: l.id,
      prospect_name: l.name,
      company: l.company,
      job_title: l.designation || '',
      linkedin_url: l.linkedin_url,
    }));
  } else {
    inputRows = Array.isArray(prospects) ? prospects : [];
  }

  if (!inputRows.length) {
    return res.status(400).json({ error: 'No prospects supplied for this campaign.' });
  }

  const existingLeadMap = new Map(
    db
      .prepare(`SELECT id, linkedin_normalized FROM leads WHERE user_id = ? AND linkedin_normalized != ''`)
      .all(req.user.id)
      .map((r) => [r.linkedin_normalized, r.id])
  );

  const seenUrls = new Set();
  const preparedItems = [];
  let eligibleCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;

  for (const row of inputRows) {
    const prospect_name = String(row.prospect_name || row.name || 'Unnamed Prospect').trim();
    const company = String(row.company || '').trim();
    const job_title = String(row.job_title || row.designation || '').trim();
    const rawUrl = String(row.linkedin_url || '').trim();

    const check = validateLinkedInProfileUrl(rawUrl);
    let status = 'Pending';
    let errorNote = '';

    if (!check.valid) {
      status = 'Invalid URL';
      errorNote = check.reason;
      invalidCount++;
    } else if (seenUrls.has(check.normalizedUrl)) {
      status = 'Duplicate URL';
      errorNote = 'Duplicate LinkedIn URL removed from campaign queue';
      duplicateCount++;
    } else {
      seenUrls.add(check.normalizedUrl);
      eligibleCount++;
    }

    const renderedNote =
      status === 'Pending'
        ? renderPersonalizedMessage(template, {
            name: prospect_name,
            company,
            designation: job_title,
          })
        : '';

    preparedItems.push({
      lead_id: row.lead_id || (check.valid ? existingLeadMap.get(check.normalizedUrl) || null : null),
      prospect_name,
      company,
      job_title,
      linkedin_url: check.valid ? check.formattedUrl : rawUrl,
      linkedin_normalized: check.normalizedUrl,
      personalized_note: renderedNote,
      status,
      error_note: errorNote,
    });
  }

  let campaignId;
  db.exec('BEGIN');
  try {
    const campInfo = db
      .prepare(
        `INSERT INTO linkedin_campaigns (
          user_id, name, template_body, status, total_count, eligible_count, invalid_count, duplicate_count
        ) VALUES (?, ?, ?, 'draft', ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        campaignName,
        template,
        preparedItems.length,
        eligibleCount,
        invalidCount,
        duplicateCount
      );
    campaignId = Number(campInfo.lastInsertRowid);

    const insertLead = db.prepare(`
      INSERT INTO leads (
        user_id, name, first_name, last_name, company, designation,
        linkedin_url, linkedin_normalized, lead_source, linkedin_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
    `);

    const insertItem = db.prepare(`
      INSERT INTO linkedin_campaign_items (
        campaign_id, user_id, lead_id, prospect_name, company, job_title,
        linkedin_url, linkedin_normalized, personalized_note, status, error_note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of preparedItems) {
      let leadId = item.lead_id;
      if (!leadId && saveToLeads && item.status === 'Pending' && item.linkedin_normalized) {
        const parts = item.prospect_name.split(/\s+/);
        const leadRes = insertLead.run(
          req.user.id,
          item.prospect_name,
          parts[0] || '',
          parts.slice(1).join(' '),
          item.company,
          item.job_title,
          item.linkedin_url,
          item.linkedin_normalized,
          `Campaign: ${campaignName}`
        );
        leadId = Number(leadRes.lastInsertRowid);
        existingLeadMap.set(item.linkedin_normalized, leadId);
      }

      insertItem.run(
        campaignId,
        req.user.id,
        leadId,
        item.prospect_name,
        item.company,
        item.job_title,
        item.linkedin_url,
        item.linkedin_normalized,
        item.personalized_note,
        item.status,
        item.error_note
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: `Could not create campaign: ${err.message}` });
  }

  if (saveToLeads && eligibleCount > 0) {
    recomputeDuplicates(req.user.id);
  }

  logActivity(req.user.id, {
    channel: 'linkedin',
    action: `Created LinkedIn campaign "${campaignName}"`,
    status: 'success',
    details: `${eligibleCount} eligible prospect(s), ${invalidCount} invalid URLs, ${duplicateCount} duplicates skipped.`,
  });

  const campaign = db.prepare(`SELECT * FROM linkedin_campaigns WHERE id = ?`).get(campaignId);
  const items = db
    .prepare(`SELECT * FROM linkedin_campaign_items WHERE campaign_id = ? ORDER BY id ASC`)
    .all(campaignId);

  return res.status(201).json({
    campaign: buildCampaignSummary(campaign),
    items,
  });
});

router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  const camp = db
    .prepare(`SELECT * FROM linkedin_campaigns WHERE id = ? AND user_id = ?`)
    .get(id, req.user.id);
  if (!camp) return res.status(404).json({ error: 'LinkedIn campaign not found.' });

  const items = db
    .prepare(`SELECT * FROM linkedin_campaign_items WHERE campaign_id = ? ORDER BY id ASC`)
    .all(id);
  return res.json({ campaign: buildCampaignSummary(camp), items });
});

router.post('/:id/control', (req, res) => {
  const id = Number(req.params.id);
  const { action } = req.body || {};
  if (!['start', 'pause', 'resume', 'stop'].includes(action)) {
    return res.status(400).json({ error: 'Action must be start, pause, resume, or stop.' });
  }

  const camp = db
    .prepare(`SELECT * FROM linkedin_campaigns WHERE id = ? AND user_id = ?`)
    .get(id, req.user.id);
  if (!camp) return res.status(404).json({ error: 'LinkedIn campaign not found.' });

  if (action === 'start' || action === 'resume') {
    db.prepare(
      `UPDATE linkedin_campaigns
       SET status = 'running',
           completed_at = NULL,
           started_at = COALESCE(started_at, datetime('now')),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(id);
    advanceNextEligibleItem(id);
  } else if (action === 'pause') {
    db.prepare(
      `UPDATE linkedin_campaigns SET status = 'paused', updated_at = datetime('now') WHERE id = ?`
    ).run(id);
  } else if (action === 'stop') {
    db.prepare(
      `UPDATE linkedin_campaign_items SET status = 'Pending', updated_at = datetime('now')
       WHERE campaign_id = ? AND status = 'Processing'`
    ).run(id);
    db.prepare(
      `UPDATE linkedin_campaigns SET status = 'stopped', updated_at = datetime('now') WHERE id = ?`
    ).run(id);
  }

  logActivity(req.user.id, {
    channel: 'linkedin',
    action: `LinkedIn campaign ${action}`,
    status: 'info',
    details: `${camp.name}`,
  });

  const updated = db.prepare(`SELECT * FROM linkedin_campaigns WHERE id = ?`).get(id);
  const items = db
    .prepare(`SELECT * FROM linkedin_campaign_items WHERE campaign_id = ? ORDER BY id ASC`)
    .all(id);
  return res.json({ campaign: buildCampaignSummary(updated), items });
});

router.post('/:id/items/:itemId/resolve', (req, res) => {
  const campaignId = Number(req.params.id);
  const itemId = Number(req.params.itemId);
  const { status, note = '' } = req.body || {};

  const ALLOWED = [
    'Sent',
    'Already connected',
    'Pending on LinkedIn',
    'Connect unavailable',
    'Failed',
  ];
  if (!ALLOWED.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${ALLOWED.join(', ')}` });
  }

  const camp = db
    .prepare(`SELECT * FROM linkedin_campaigns WHERE id = ? AND user_id = ?`)
    .get(campaignId, req.user.id);
  if (!camp) return res.status(404).json({ error: 'LinkedIn campaign not found.' });

  const item = db
    .prepare(`SELECT * FROM linkedin_campaign_items WHERE id = ? AND campaign_id = ? AND user_id = ?`)
    .get(itemId, campaignId, req.user.id);
  if (!item) return res.status(404).json({ error: 'Campaign prospect item not found.' });

  db.prepare(
    `UPDATE linkedin_campaign_items
     SET status = ?, error_note = ?, processed_at = datetime('now'), updated_at = datetime('now')
     WHERE id = ?`
  ).run(status, String(note || '').trim(), itemId);

  if (item.lead_id) {
    const mappedLeadStatus =
      status === 'Sent'
        ? 'Sent'
        : status === 'Already connected'
          ? 'Accepted'
          : status === 'Failed'
            ? 'Failed'
            : 'Pending';
    db.prepare(`UPDATE leads SET linkedin_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
      mappedLeadStatus,
      item.lead_id
    );
  }

  if (camp.status === 'running') {
    advanceNextEligibleItem(campaignId);
  }

  logActivity(req.user.id, {
    leadId: item.lead_id || null,
    channel: 'linkedin',
    action: `Prospect marked "${status}"`,
    status: status === 'Sent' || status === 'Already connected' ? 'success' : status === 'Failed' ? 'failed' : 'info',
    details: `${item.prospect_name} (${camp.name})`,
  });

  const updated = db.prepare(`SELECT * FROM linkedin_campaigns WHERE id = ?`).get(campaignId);
  const items = db
    .prepare(`SELECT * FROM linkedin_campaign_items WHERE campaign_id = ? ORDER BY id ASC`)
    .all(campaignId);
  return res.json({ campaign: buildCampaignSummary(updated), items });
});

router.get('/:id/export', (req, res) => {
  const id = Number(req.params.id);
  const camp = db
    .prepare(`SELECT * FROM linkedin_campaigns WHERE id = ? AND user_id = ?`)
    .get(id, req.user.id);
  if (!camp) return res.status(404).json({ error: 'LinkedIn campaign not found.' });

  const withSummary = buildCampaignSummary(camp);
  const items = db
    .prepare(`SELECT * FROM linkedin_campaign_items WHERE campaign_id = ? ORDER BY id ASC`)
    .all(id);

  const summarySheet = [
    { Metric: 'Campaign Name', Value: withSummary.name },
    { Metric: 'Campaign Status', Value: withSummary.status },
    { Metric: 'Total Prospects', Value: withSummary.stats.total },
    { Metric: 'Processed', Value: withSummary.stats.processed },
    { Metric: 'Invitations Sent', Value: withSummary.stats.sent },
    { Metric: 'Already Connected', Value: withSummary.stats.alreadyConnected },
    { Metric: 'Failed / Skipped', Value: withSummary.stats.failedSkipped },
    { Metric: 'Remaining Pending', Value: withSummary.stats.pending },
    { Metric: 'Exported At', Value: new Date().toISOString() },
  ];

  const rows = items.map((it) => ({
    'Prospect Name': it.prospect_name,
    'Company Name': it.company,
    'Job Title': it.job_title,
    'LinkedIn Profile URL': it.linkedin_url,
    'Personalized Note': it.personalized_note,
    Status: it.status,
    'Note / Reason': it.error_note || '',
    'Processed At': it.processed_at || '',
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summarySheet), 'Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Campaign Results');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const dateStr = new Date().toISOString().slice(0, 10);
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="rk-outreach-linkedin-campaign-${id}-${dateStr}.xlsx"`
  );
  return res.send(buf);
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const resDel = db
    .prepare(`DELETE FROM linkedin_campaigns WHERE id = ? AND user_id = ?`)
    .run(id, req.user.id);
  if (!resDel.changes) return res.status(404).json({ error: 'Campaign not found.' });
  return res.json({ ok: true });
});

export default router;
