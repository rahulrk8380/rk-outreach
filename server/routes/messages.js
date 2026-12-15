import express from 'express';
import * as XLSX from 'xlsx';
import {
  db,
  logActivity,
  formatLinkedInHref,
  getUserDefaultCountryCode,
  getWhatsAppSentTodayCount,
  normalizePhone,
} from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  getWhatsAppStatus,
  sendWhatsAppMessage,
  emitSendProgress,
} from '../whatsappManager.js';

function sleep(ms) {
  if (process.env.REACHFLOW_FAST_TEST === '1') return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveSpintax(text) {
  return String(text || '').replace(/\{([^{}]+)\}/g, (_full, group) => {
    const parts = group.split('|');
    if (parts.length <= 1) return `{${group}}`;
    return parts[Math.floor(Math.random() * parts.length)];
  });
}

function getPacingConfig(mode = 'safe') {
  if (mode === 'conservative') {
    return { minDelayMs: 18000, maxDelayMs: 30000, cooldownEvery: 10, cooldownMs: 60000 };
  }
  if (mode === 'moderate') {
    return { minDelayMs: 4000, maxDelayMs: 8000, cooldownEvery: 15, cooldownMs: 30000 };
  }
  return { minDelayMs: 8000, maxDelayMs: 16000, cooldownEvery: 10, cooldownMs: 45000 };
}

const router = express.Router();
router.use(requireAuth);

export function renderPersonalizedMessage(template, lead) {
  const fullName = (lead.name || '').trim();
  const firstName = (lead.first_name || '').trim() || (fullName ? fullName.split(/\s+/)[0] : 'there');
  const company = (lead.company || '').trim() || 'your team';
  const email = (lead.email || '').trim();
  const designation = (lead.designation || lead.job_title || '').trim() || 'leader';
  const country = (lead.country || '').trim();
  const state = (lead.state || '').trim();

  const substituted = String(template || '')
    .replace(/\{\{\s*name\s*\}\}/gi, fullName || 'there')
    .replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*company\s*\}\}/gi, company)
    .replace(/\{\{\s*designation\s*\}\}/gi, designation)
    .replace(/\{\{\s*job_title\s*\}\}/gi, designation)
    .replace(/\{\{\s*country\s*\}\}/gi, country)
    .replace(/\{\{\s*state\s*\}\}/gi, state)
    .replace(/\{\{\s*email\s*\}\}/gi, email);

  return resolveSpintax(substituted);
}

router.get('/', (req, res) => {
  const { channel, approvalStatus, deliveryStatus } = req.query;
  const where = ['m.user_id = ?', "m.approval_status != 'rejected'"];
  const params = [req.user.id];

  if (channel && channel !== 'all') {
    where.push('m.channel = ?');
    params.push(channel);
  }
  if (approvalStatus && approvalStatus !== 'all') {
    where.push('m.approval_status = ?');
    params.push(approvalStatus);
  }
  if (deliveryStatus && deliveryStatus !== 'all') {
    where.push('m.delivery_status = ?');
    params.push(deliveryStatus);
  }

  const rows = db
    .prepare(
      `SELECT m.*, l.name AS lead_name, l.first_name AS lead_first_name, l.last_name AS lead_last_name,
              l.designation AS lead_designation, l.country AS lead_country, l.state AS lead_state,
              l.company AS lead_company, l.email AS lead_email,
              l.whatsapp_number, l.whatsapp_normalized, l.whatsapp_opt_in,
              l.whatsapp_deliverability, l.whatsapp_deliverability_note, l.whatsapp_checked_at,
              l.linkedin_url, l.linkedin_status, l.whatsapp_status
       FROM messages m
       JOIN leads l ON l.id = m.lead_id
       WHERE ${where.join(' AND ')}
       ORDER BY m.id DESC`
    )
    .all(...params);

  return res.json({ messages: rows });
});

router.post('/prepare', (req, res) => {
  const {
    channel,
    workflowType = 'direct_message',
    templateBody,
    templateName = '',
    templateLanguage = 'en_US',
    leadIds = [],
    useBatchLimit = false,
  } = req.body || {};

  if (!['linkedin', 'whatsapp'].includes(channel)) {
    return res.status(400).json({ error: 'Channel must be linkedin or whatsapp.' });
  }
  if (!templateBody || !String(templateBody).trim()) {
    return res.status(400).json({ error: 'Message content cannot be empty.' });
  }

  const settings = db
    .prepare(`SELECT batch_size FROM settings WHERE user_id = ?`)
    .get(req.user.id);
  const batchSize = settings?.batch_size || 25;

  let targetLeads = [];
  if (Array.isArray(leadIds) && leadIds.length > 0) {
    const placeholders = leadIds.map(() => '?').join(',');
    targetLeads = db
      .prepare(
        `SELECT * FROM leads WHERE user_id = ? AND id IN (${placeholders}) ORDER BY id ASC`
      )
      .all(req.user.id, ...leadIds.map(Number));
  } else {
    const channelFilter =
      channel === 'whatsapp'
        ? `whatsapp_normalized != '' AND whatsapp_status = 'Not Started' AND whatsapp_deliverability != 'Undeliverable'`
        : `linkedin_normalized != '' AND linkedin_status = 'Not Started'`;
    const orderSql =
      channel === 'whatsapp'
        ? `ORDER BY CASE WHEN whatsapp_deliverability = 'Deliverable' THEN 0 ELSE 1 END, id ASC`
        : `ORDER BY id ASC`;
    const limit = useBatchLimit ? batchSize : batchSize;
    targetLeads = db
      .prepare(
        `SELECT * FROM leads WHERE user_id = ? AND ${channelFilter} ${orderSql} LIMIT ?`
      )
      .all(req.user.id, limit);
  }

  // Filter to leads that actually have the required channel handle (and aren't Undeliverable)
  const eligible = targetLeads.filter((l) =>
    channel === 'whatsapp'
      ? Boolean(l.whatsapp_normalized) && l.whatsapp_deliverability !== 'Undeliverable'
      : Boolean(l.linkedin_normalized)
  );

  if (!eligible.length) {
    return res.status(400).json({
      error: `No eligible leads found with a ${channel === 'whatsapp' ? 'WhatsApp number' : 'LinkedIn profile URL'}.`,
    });
  }

  const capped = eligible.slice(0, batchSize);
  const batchId = `batch-${Date.now().toString(36)}`;

  const insertMsg = db.prepare(`
    INSERT INTO messages (
      user_id, lead_id, channel, workflow_type, template_name, template_language,
      body, approval_status, delivery_status, batch_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', 'pending', ?)
  `);

  const createdIds = [];
  db.exec('BEGIN');
  try {
    for (const lead of capped) {
      const rendered = renderPersonalizedMessage(templateBody, lead);
      const info = insertMsg.run(
        req.user.id,
        lead.id,
        channel,
        workflowType,
        templateName.trim(),
        templateLanguage.trim() || 'en_US',
        rendered,
        batchId
      );
      createdIds.push(Number(info.lastInsertRowid));
      if (channel === 'linkedin' && lead.linkedin_status === 'Not Started') {
        db.prepare(`UPDATE leads SET linkedin_status = 'Pending', updated_at = datetime('now') WHERE id = ?`).run(
          lead.id
        );
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: `Failed to prepare messages: ${err.message}` });
  }

  logActivity(req.user.id, {
    channel,
    action: `Prepared ${createdIds.length} ${channel} message(s)`,
    status: 'info',
    details: `Batch ${batchId} awaiting user review and approval (Batch limit: ${batchSize}).`,
  });

  return res.status(201).json({
    batchId,
    preparedCount: createdIds.length,
    messageIds: createdIds,
    skippedMissingChannel: targetLeads.length - eligible.length,
  });
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const msg = db
    .prepare(`SELECT * FROM messages WHERE id = ? AND user_id = ?`)
    .get(id, req.user.id);
  if (!msg) return res.status(404).json({ error: 'Message not found.' });
  if (msg.delivery_status === 'sent') {
    return res.status(400).json({ error: 'Cannot edit a message that has already been sent.' });
  }
  const body = String(req.body?.body || '').trim();
  if (!body) return res.status(400).json({ error: 'Message body cannot be empty.' });

  db.prepare(
    `UPDATE messages SET body = ?, approval_status = 'draft', approved_at = NULL, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(body, id, req.user.id);

  const updated = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id);
  return res.json({ message: updated });
});

router.post('/approve', (req, res) => {
  const { messageIds = [] } = req.body || {};
  if (!Array.isArray(messageIds) || !messageIds.length) {
    return res.status(400).json({ error: 'Select at least one message to approve.' });
  }
  const placeholders = messageIds.map(() => '?').join(',');
  const result = db
    .prepare(
      `UPDATE messages
       SET approval_status = 'approved', approved_at = datetime('now'), updated_at = datetime('now')
       WHERE user_id = ? AND id IN (${placeholders}) AND delivery_status != 'sent'`
    )
    .run(req.user.id, ...messageIds.map(Number));

  db.prepare(
    `UPDATE leads SET linkedin_status = 'Approved', updated_at = datetime('now')
     WHERE user_id = ? AND linkedin_status IN ('Not Started', 'Pending')
       AND id IN (SELECT lead_id FROM messages WHERE user_id = ? AND channel = 'linkedin' AND id IN (${placeholders}))`
  ).run(req.user.id, req.user.id, ...messageIds.map(Number));

  logActivity(req.user.id, {
    channel: 'system',
    action: `Approved ${result.changes} message(s)`,
    status: 'success',
    details: 'User explicitly approved prepared message(s) for outreach.',
  });

  return res.json({ approved: Number(result.changes) });
});

router.post('/reject', (req, res) => {
  const { messageIds = [] } = req.body || {};
  if (!Array.isArray(messageIds) || !messageIds.length) {
    return res.status(400).json({ error: 'Select at least one message to remove.' });
  }
  const placeholders = messageIds.map(() => '?').join(',');
  const result = db
    .prepare(
      `DELETE FROM messages
       WHERE user_id = ? AND id IN (${placeholders}) AND delivery_status != 'sent'`
    )
    .run(req.user.id, ...messageIds.map(Number));

  return res.json({ removed: Number(result.changes) });
});

router.post('/send', async (req, res) => {
  const { messageIds = [], confirmManualSent = false } = req.body || {};
  if (!Array.isArray(messageIds) || !messageIds.length) {
    return res.status(400).json({ error: 'Select at least one approved message to send.' });
  }

  const placeholders = messageIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT m.*, l.name AS lead_name, l.company AS lead_company, l.whatsapp_number, l.whatsapp_normalized,
              l.whatsapp_opt_in, l.whatsapp_deliverability, l.linkedin_url
       FROM messages m
       JOIN leads l ON l.id = m.lead_id
       WHERE m.user_id = ? AND m.id IN (${placeholders})
       ORDER BY m.id ASC`
    )
    .all(req.user.id, ...messageIds.map(Number));

  if (!rows.length) {
    return res.status(404).json({ error: 'No matching messages found.' });
  }

  const unapproved = rows.filter((r) => r.approval_status !== 'approved');
  if (unapproved.length > 0) {
    return res.status(400).json({
      error: `${unapproved.length} selected message(s) are not approved yet. User approval is required before sending.`,
    });
  }

  const waLive = getWhatsAppStatus(req.user.id);
  const defaultCc = getUserDefaultCountryCode(req.user.id);
  const userSettings = db
    .prepare(`SELECT whatsapp_daily_limit, whatsapp_pacing_mode FROM settings WHERE user_id = ?`)
    .get(req.user.id);
  const dailyLimit = Number(userSettings?.whatsapp_daily_limit || 40);
  const pacing = getPacingConfig(userSettings?.whatsapp_pacing_mode || 'safe');
  let sentToday = getWhatsAppSentTodayCount(req.user.id);

  const results = [];
  let waBatchSentCount = 0;
  let abortedForSafety = false;
  let abortReason = '';

  for (let idx = 0; idx < rows.length; idx++) {
    const msg = rows[idx];
    if (msg.delivery_status === 'sent') {
      results.push({ id: msg.id, status: 'sent', skipped: true });
      emitSendProgress(req.user.id, { total: rows.length, done: idx + 1, id: msg.id, status: 'sent' });
      continue;
    }

    if (msg.channel === 'whatsapp') {
      const targetDigits = normalizePhone(msg.whatsapp_number || msg.whatsapp_normalized, defaultCc);

      if (msg.whatsapp_deliverability === 'Undeliverable') {
        const errMsg = 'Skipped: Number was verified Undeliverable on WhatsApp.';
        db.prepare(
          `UPDATE messages SET delivery_status = 'failed', error_message = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(errMsg, msg.id);
        db.prepare(`UPDATE leads SET whatsapp_status = 'Failed' WHERE id = ?`).run(msg.lead_id);
        results.push({ id: msg.id, status: 'failed', error: errMsg });
        emitSendProgress(req.user.id, { total: rows.length, done: idx + 1, id: msg.id, status: 'failed' });
        continue;
      }

      if (waLive.connected) {
        if (sentToday >= dailyLimit) {
          abortedForSafety = true;
          abortReason = `Daily safety cap reached (${sentToday}/${dailyLimit} WhatsApp messages sent today). Remaining messages kept pending to protect your account.`;
          logActivity(req.user.id, {
            channel: 'whatsapp',
            action: 'Daily safe limit reached',
            status: 'warning',
            details: abortReason,
          });
          break;
        }

        // Human-like pacing + cooldown pause every N messages to reduce account restriction risk
        if (waBatchSentCount > 0) {
          if (waBatchSentCount % pacing.cooldownEvery === 0) {
            emitSendProgress(req.user.id, {
              total: rows.length,
              done: idx,
              id: msg.id,
              status: 'cooldown',
              note: `Safety cooldown pause (${Math.round(pacing.cooldownMs / 1000)}s)...`,
            });
            await sleep(pacing.cooldownMs);
          } else {
            const delayMs =
              pacing.minDelayMs +
              Math.floor(Math.random() * (pacing.maxDelayMs - pacing.minDelayMs));
            await sleep(delayMs);
          }
        }

        try {
          const delivery = await sendWhatsAppMessage(
            req.user.id,
            targetDigits,
            msg.body,
            { leadId: msg.lead_id }
          );
          waBatchSentCount++;
          sentToday++;
          db.prepare(
            `UPDATE messages SET delivery_status = 'sent', external_message_id = ?, error_message = '',
             sent_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
          ).run(delivery.messageId || '', msg.id);
          db.prepare(`UPDATE leads SET whatsapp_status = 'Sent' WHERE id = ?`).run(msg.lead_id);
          logActivity(req.user.id, {
            leadId: msg.lead_id,
            messageId: msg.id,
            channel: 'whatsapp',
            action: 'WhatsApp message sent',
            status: 'success',
            details: `Sent to ${msg.lead_name} (+${targetDigits}) via paired device ${waLive.phoneNumber}`,
          });
          results.push({ id: msg.id, status: 'sent', externalId: delivery.messageId || '' });
          emitSendProgress(req.user.id, { total: rows.length, done: idx + 1, id: msg.id, status: 'sent' });
        } catch (err) {
          const errMsg = err.message || 'WhatsApp delivery failed';
          const isRateOrBanSignal =
            /not connected|429|403|401|blocked|restricted|spam|rate|closed/i.test(errMsg) &&
            !/Undeliverable/i.test(errMsg);

          db.prepare(
            `UPDATE messages SET delivery_status = 'failed', error_message = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(errMsg, msg.id);
          db.prepare(`UPDATE leads SET whatsapp_status = 'Failed' WHERE id = ?`).run(msg.lead_id);
          logActivity(req.user.id, {
            leadId: msg.lead_id,
            messageId: msg.id,
            channel: 'whatsapp',
            action: 'WhatsApp send failed',
            status: 'failed',
            details: `${msg.lead_name}: ${errMsg}`,
          });
          results.push({ id: msg.id, status: 'failed', error: errMsg });
          emitSendProgress(req.user.id, { total: rows.length, done: idx + 1, id: msg.id, status: 'failed' });

          if (isRateOrBanSignal) {
            abortedForSafety = true;
            abortReason = `Auto-paused batch for account safety: ${errMsg}`;
            break;
          }
        }
      } else if (confirmManualSent) {
        const chatUrl = `https://wa.me/${msg.whatsapp_normalized}?text=${encodeURIComponent(msg.body)}`;
        db.prepare(
          `UPDATE messages SET delivery_status = 'sent', sent_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
        ).run(msg.id);
        db.prepare(`UPDATE leads SET whatsapp_status = 'Sent' WHERE id = ?`).run(msg.lead_id);
        logActivity(req.user.id, {
          leadId: msg.lead_id,
          messageId: msg.id,
          channel: 'whatsapp',
          action: 'WhatsApp Direct Chat sent',
          status: 'success',
          details: `Confirmed manual WhatsApp outreach to ${msg.lead_name}.`,
        });
        results.push({ id: msg.id, status: 'sent', chatUrl });
        emitSendProgress(req.user.id, { total: rows.length, done: idx + 1, id: msg.id, status: 'sent' });
      } else {
        const errMsg = 'WhatsApp is not connected. Pair your device via QR code in Settings → WhatsApp.';
        db.prepare(
          `UPDATE messages SET delivery_status = 'failed', error_message = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(errMsg, msg.id);
        db.prepare(`UPDATE leads SET whatsapp_status = 'Failed' WHERE id = ?`).run(msg.lead_id);
        logActivity(req.user.id, {
          leadId: msg.lead_id,
          messageId: msg.id,
          channel: 'whatsapp',
          action: 'WhatsApp send blocked',
          status: 'failed',
          details: `${msg.lead_name}: ${errMsg}`,
        });
        results.push({ id: msg.id, status: 'failed', error: errMsg });
        emitSendProgress(req.user.id, { total: rows.length, done: idx + 1, id: msg.id, status: 'failed' });
      }
    } else {
      // LinkedIn: user-approved assisted workflow only (no unauthorized scraping/bots)
      const profileUrl = formatLinkedInHref(msg.linkedin_url);
      if (confirmManualSent) {
        const nextLeadStatus =
          msg.workflow_type === 'follow'
            ? 'Followed'
            : 'Sent';
        db.prepare(
          `UPDATE messages SET delivery_status = 'sent', sent_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
        ).run(msg.id);
        db.prepare(`UPDATE leads SET linkedin_status = ? WHERE id = ?`).run(
          nextLeadStatus,
          msg.lead_id
        );
        logActivity(req.user.id, {
          leadId: msg.lead_id,
          messageId: msg.id,
          channel: 'linkedin',
          action: `LinkedIn ${msg.workflow_type.replace('_', ' ')} completed`,
          status: 'success',
          details: `User confirmed LinkedIn outreach for ${msg.lead_name}.`,
        });
        results.push({ id: msg.id, status: 'sent', profileUrl });
      } else {
        db.prepare(`UPDATE leads SET linkedin_status = 'Connection Prepared' WHERE id = ?`).run(
          msg.lead_id
        );
        results.push({ id: msg.id, status: 'ready_for_linkedin_action', profileUrl });
      }
      emitSendProgress(req.user.id, { total: rows.length, done: idx + 1, id: msg.id, status: 'sent' });
    }
  }

  return res.json({ results, abortedForSafety, abortReason, sentToday, dailyLimit });
});

router.post('/schedule', (req, res) => {
  const {
    startAt,
    intervalSeconds = 10,
    messageIds = [],
    batchSize: requestedBatchSize,
    includeAllApproved = false,
    approveDrafts = false,
  } = req.body || {};

  if (!startAt) {
    return res.status(400).json({ error: 'Select a start date and time for the schedule.' });
  }
  const startMs = Date.parse(startAt);
  if (Number.isNaN(startMs)) {
    return res.status(400).json({ error: 'Invalid schedule date or time.' });
  }

  const gapSec = Math.max(10, Math.min(3600, Number(intervalSeconds) || 10));

  const userSettings = db
    .prepare(`SELECT batch_size FROM settings WHERE user_id = ?`)
    .get(req.user.id);
  const validBatchSize = [25, 50, 100].includes(Number(requestedBatchSize))
    ? Number(requestedBatchSize)
    : userSettings?.batch_size || 25;

  if ([25, 50, 100].includes(Number(requestedBatchSize))) {
    db.prepare(
      `UPDATE settings SET batch_size = ?, whatsapp_schedule_interval_sec = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(validBatchSize, gapSec, req.user.id);
  }

  let targetMsgs = [];
  const approvalSql = approveDrafts
    ? `m.approval_status IN ('approved', 'draft')`
    : `m.approval_status = 'approved'`;

  if (Array.isArray(messageIds) && messageIds.length > 0) {
    const placeholders = messageIds.map(() => '?').join(',');
    targetMsgs = db
      .prepare(
        `SELECT m.*, l.name AS lead_name, l.whatsapp_deliverability
         FROM messages m
         JOIN leads l ON l.id = m.lead_id
         WHERE m.user_id = ? AND m.channel = 'whatsapp' AND m.delivery_status = 'pending'
           AND ${approvalSql} AND m.id IN (${placeholders})
         ORDER BY m.id ASC`
      )
      .all(req.user.id, ...messageIds.map(Number));
  } else {
    const limitSql = includeAllApproved ? '' : `LIMIT ${validBatchSize}`;
    targetMsgs = db
      .prepare(
        `SELECT m.*, l.name AS lead_name, l.whatsapp_deliverability
         FROM messages m
         JOIN leads l ON l.id = m.lead_id
         WHERE m.user_id = ? AND m.channel = 'whatsapp' AND m.delivery_status = 'pending'
           AND ${approvalSql}
           AND l.whatsapp_deliverability != 'Undeliverable'
         ORDER BY CASE WHEN l.whatsapp_deliverability = 'Deliverable' THEN 0 ELSE 1 END, m.id ASC
         ${limitSql}`
      )
      .all(req.user.id);
  }

  const eligible = targetMsgs.filter((m) => m.whatsapp_deliverability !== 'Undeliverable');
  if (!eligible.length) {
    return res.status(400).json({
      error: approveDrafts
        ? 'No pending WhatsApp messages found to schedule.'
        : 'No approved pending WhatsApp messages found to schedule. Approve drafts first or enable Approve & Schedule.',
    });
  }

  const updateStmt = db.prepare(
    `UPDATE messages
     SET scheduled_at = ?,
         approval_status = 'approved',
         approved_at = COALESCE(approved_at, datetime('now')),
         updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  );

  const scheduled = [];
  db.exec('BEGIN');
  try {
    eligible.forEach((msg, index) => {
      const slotIso = new Date(startMs + index * gapSec * 1000).toISOString();
      updateStmt.run(slotIso, msg.id, req.user.id);
      scheduled.push({ id: msg.id, leadName: msg.lead_name, scheduledAt: slotIso });
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: `Failed to schedule messages: ${err.message}` });
  }

  const finishAt = scheduled[scheduled.length - 1].scheduledAt;
  logActivity(req.user.id, {
    channel: 'whatsapp',
    action: `Scheduled ${scheduled.length} WhatsApp message(s)`,
    status: 'info',
    details: `Calendar batch starting ${new Date(startMs).toLocaleString()} (+${gapSec}s per message).`,
  });

  return res.json({
    scheduledCount: scheduled.length,
    startAt: scheduled[0].scheduledAt,
    finishAt,
    intervalSeconds: gapSec,
    scheduled,
  });
});

router.post('/unschedule', (req, res) => {
  const { messageIds = [], unscheduleAll = false } = req.body || {};
  let result;
  if (unscheduleAll) {
    result = db
      .prepare(
        `UPDATE messages SET scheduled_at = NULL, updated_at = datetime('now')
         WHERE user_id = ? AND delivery_status = 'pending' AND scheduled_at IS NOT NULL`
      )
      .run(req.user.id);
  } else if (Array.isArray(messageIds) && messageIds.length > 0) {
    const placeholders = messageIds.map(() => '?').join(',');
    result = db
      .prepare(
        `UPDATE messages SET scheduled_at = NULL, updated_at = datetime('now')
         WHERE user_id = ? AND delivery_status = 'pending' AND id IN (${placeholders})`
      )
      .run(req.user.id, ...messageIds.map(Number));
  } else {
    return res.status(400).json({ error: 'Select scheduled messages to cancel.' });
  }

  logActivity(req.user.id, {
    channel: 'whatsapp',
    action: 'Cancelled scheduled messages',
    status: 'info',
    details: `Removed schedule from ${result.changes} pending message(s).`,
  });

  return res.json({ unscheduled: Number(result.changes) });
});

router.get('/export-report', (req, res) => {
  const { channel, deliveryStatus, dateFrom, dateTo } = req.query;
  const where = ['m.user_id = ?', "m.approval_status != 'rejected'"];
  const params = [req.user.id];

  if (channel && channel !== 'all') {
    where.push('m.channel = ?');
    params.push(channel);
  }
  if (deliveryStatus && deliveryStatus !== 'all') {
    where.push('m.delivery_status = ?');
    params.push(deliveryStatus);
  }
  if (dateFrom) {
    where.push(`date(COALESCE(m.sent_at, m.scheduled_at, m.created_at)) >= date(?)`);
    params.push(String(dateFrom));
  }
  if (dateTo) {
    where.push(`date(COALESCE(m.sent_at, m.scheduled_at, m.created_at)) <= date(?)`);
    params.push(String(dateTo));
  }

  const rows = db
    .prepare(
      `SELECT m.*, l.name AS lead_name, l.company AS lead_company, l.email AS lead_email,
              l.whatsapp_number, l.whatsapp_normalized, l.whatsapp_deliverability
       FROM messages m
       JOIN leads l ON l.id = m.lead_id
       WHERE ${where.join(' AND ')}
       ORDER BY COALESCE(m.sent_at, m.scheduled_at, m.created_at) DESC, m.id DESC`
    )
    .all(...params);

  const leadStats = db
    .prepare(
      `SELECT
         COUNT(*) AS totalLeads,
         SUM(CASE WHEN whatsapp_deliverability = 'Deliverable' THEN 1 ELSE 0 END) AS deliverable,
         SUM(CASE WHEN whatsapp_deliverability = 'Undeliverable' THEN 1 ELSE 0 END) AS undeliverable
       FROM leads WHERE user_id = ?`
    )
    .get(req.user.id);

  const sentCount = rows.filter((r) => r.delivery_status === 'sent').length;
  const failedCount = rows.filter((r) => r.delivery_status === 'failed').length;
  const pendingCount = rows.filter((r) => r.delivery_status === 'pending').length;
  const scheduledCount = rows.filter((r) => r.delivery_status === 'pending' && r.scheduled_at).length;

  const summarySheetRows = [
    { Metric: 'Report Generated At', Value: new Date().toLocaleString() },
    { Metric: 'Total Leads in Database', Value: Number(leadStats?.totalLeads || 0) },
    { Metric: 'WhatsApp Deliverable Numbers', Value: Number(leadStats?.deliverable || 0) },
    { Metric: 'WhatsApp Undeliverable Numbers', Value: Number(leadStats?.undeliverable || 0) },
    { Metric: 'Total Outreach Messages in Report', Value: rows.length },
    { Metric: 'Messages Sent', Value: sentCount },
    { Metric: 'Messages Failed', Value: failedCount },
    { Metric: 'Messages Pending', Value: pendingCount },
    { Metric: 'Messages Scheduled on Calendar', Value: scheduledCount },
    { Metric: 'WhatsApp Sent Today', Value: getWhatsAppSentTodayCount(req.user.id) },
  ];

  const reportRows = rows.map((r) => ({
    'Message ID': r.id,
    Channel: r.channel.toUpperCase(),
    'Lead Name': r.lead_name,
    Company: r.lead_company,
    Email: r.lead_email,
    'WhatsApp Number': r.whatsapp_number,
    'Normalized Number': r.whatsapp_normalized,
    'WhatsApp Deliverability': r.whatsapp_deliverability || 'Not Checked',
    'Approval Status': r.approval_status,
    'Delivery Status': r.delivery_status,
    'Scheduled Time': r.scheduled_at ? new Date(r.scheduled_at).toLocaleString() : '',
    'Sent Time': r.sent_at ? new Date(r.sent_at + 'Z').toLocaleString() : '',
    'Message Body': r.body,
    'Error / Failure Reason': r.error_message || '',
    'External Message ID': r.external_message_id || '',
  }));

  const logs = db
    .prepare(
      `SELECT a.created_at, a.channel, a.action, a.status, a.details, l.name AS lead_name
       FROM activity_logs a
       LEFT JOIN leads l ON l.id = a.lead_id
       WHERE a.user_id = ?
       ORDER BY a.id DESC
       LIMIT 500`
    )
    .all(req.user.id);

  const logRows = logs.map((l) => ({
    Timestamp: l.created_at ? new Date(l.created_at + 'Z').toLocaleString() : '',
    Channel: l.channel,
    Lead: l.lead_name || '',
    Action: l.action,
    Status: l.status,
    Details: l.details,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summarySheetRows), 'Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(reportRows), 'Outreach Report');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logRows), 'Activity Logs');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const dateStr = new Date().toISOString().slice(0, 10);
  logActivity(req.user.id, {
    channel: 'system',
    action: 'Outreach Excel report downloaded',
    status: 'info',
    details: `Exported ${reportRows.length} message record(s) to Excel report.`,
  });

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="rk-outreach-report-${dateStr}.xlsx"`
  );
  return res.send(buffer);
});

router.post('/:id/mark-status', (req, res) => {
  const id = Number(req.params.id);
  const { status, errorMessage = '' } = req.body || {};
  if (!['sent', 'failed', 'pending'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  const msg = db
    .prepare(
      `SELECT m.*, l.name AS lead_name FROM messages m JOIN leads l ON l.id = m.lead_id
       WHERE m.id = ? AND m.user_id = ?`
    )
    .get(id, req.user.id);
  if (!msg) return res.status(404).json({ error: 'Message not found.' });
  if (status === 'sent' && msg.approval_status !== 'approved') {
    return res.status(400).json({ error: 'Approve the message before marking it sent.' });
  }

  db.prepare(
    `UPDATE messages SET delivery_status = ?, error_message = ?,
     sent_at = CASE WHEN ? = 'sent' THEN datetime('now') ELSE sent_at END,
     updated_at = datetime('now')
     WHERE id = ?`
  ).run(status, errorMessage, status, id);

  if (msg.channel === 'whatsapp') {
    const mapped = status === 'sent' ? 'Sent' : status === 'failed' ? 'Failed' : 'Pending';
    db.prepare(`UPDATE leads SET whatsapp_status = ? WHERE id = ?`).run(mapped, msg.lead_id);
  } else {
    const mapped =
      status === 'sent' ? 'Sent' : status === 'failed' ? 'Failed' : 'Connection Prepared';
    db.prepare(`UPDATE leads SET linkedin_status = ? WHERE id = ?`).run(mapped, msg.lead_id);
  }

  logActivity(req.user.id, {
    leadId: msg.lead_id,
    messageId: msg.id,
    channel: msg.channel,
    action: `Marked ${msg.channel} message ${status}`,
    status: status === 'sent' ? 'success' : status === 'failed' ? 'failed' : 'info',
    details: `${msg.lead_name}${errorMessage ? `: ${errorMessage}` : ''}`,
  });

  return res.json({ ok: true });
});

router.get('/activity', (req, res) => {
  const limit = Math.min(Number(req.query.limit || 50), 200);
  const logs = db
    .prepare(
      `SELECT a.*, l.name AS lead_name, l.company AS lead_company
       FROM activity_logs a
       LEFT JOIN leads l ON l.id = a.lead_id
       WHERE a.user_id = ?
       ORDER BY a.id DESC
       LIMIT ?`
    )
    .all(req.user.id, limit);
  return res.json({ logs });
});

export default router;
