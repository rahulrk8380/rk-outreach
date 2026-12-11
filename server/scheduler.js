import {
  db,
  logActivity,
  getUserDefaultCountryCode,
  getWhatsAppSentTodayCount,
  normalizePhone,
} from './db.js';
import {
  getWhatsAppStatus,
  sendWhatsAppMessage,
  emitToUser,
} from './whatsappManager.js';

let timerId = null;
let ticking = false;

export async function runSchedulerTick() {
  if (ticking) return;
  ticking = true;
  try {
    const nowIso = new Date().toISOString();
    const dueRows = db
      .prepare(
        `SELECT m.*, l.name AS lead_name, l.whatsapp_number, l.whatsapp_normalized, l.whatsapp_deliverability
         FROM messages m
         JOIN leads l ON l.id = m.lead_id
         WHERE m.channel = 'whatsapp'
           AND m.approval_status = 'approved'
           AND m.delivery_status = 'pending'
           AND m.scheduled_at IS NOT NULL
           AND m.scheduled_at != ''
           AND m.scheduled_at <= ?
         ORDER BY m.scheduled_at ASC, m.id ASC
         LIMIT 5`
      )
      .all(nowIso);

    if (!dueRows.length) return;

    const touchedUsers = new Set();

    for (const msg of dueRows) {
      const uid = msg.user_id;
      const waLive = getWhatsAppStatus(uid);
      if (!waLive.connected) {
        // Leave pending if device is temporarily reconnecting; mark note if disconnected
        continue;
      }

      if (msg.whatsapp_deliverability === 'Undeliverable') {
        const errMsg = 'Skipped scheduled send: Number is Undeliverable on WhatsApp.';
        db.prepare(
          `UPDATE messages SET delivery_status = 'failed', error_message = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(errMsg, msg.id);
        db.prepare(`UPDATE leads SET whatsapp_status = 'Failed' WHERE id = ?`).run(msg.lead_id);
        touchedUsers.add(uid);
        continue;
      }

      const settings = db
        .prepare(`SELECT whatsapp_daily_limit FROM settings WHERE user_id = ?`)
        .get(uid);
      const dailyLimit = Number(settings?.whatsapp_daily_limit || 40);
      const sentToday = getWhatsAppSentTodayCount(uid);

      if (sentToday >= dailyLimit) {
        const pauseReason = `Paused scheduled queue: Daily safety cap reached (${sentToday}/${dailyLimit}).`;
        db.prepare(
          `UPDATE messages SET scheduled_at = NULL, error_message = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(pauseReason, msg.id);
        logActivity(uid, {
          leadId: msg.lead_id,
          messageId: msg.id,
          channel: 'whatsapp',
          action: 'Scheduled send paused (daily limit)',
          status: 'warning',
          details: pauseReason,
        });
        touchedUsers.add(uid);
        continue;
      }

      const defaultCc = getUserDefaultCountryCode(uid);
      const targetDigits = normalizePhone(msg.whatsapp_number || msg.whatsapp_normalized, defaultCc);

      try {
        const delivery = await sendWhatsAppMessage(uid, targetDigits, msg.body, {
          leadId: msg.lead_id,
        });
        db.prepare(
          `UPDATE messages SET delivery_status = 'sent', external_message_id = ?, error_message = '',
           sent_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
        ).run(delivery.messageId || '', msg.id);
        db.prepare(`UPDATE leads SET whatsapp_status = 'Sent' WHERE id = ?`).run(msg.lead_id);
        logActivity(uid, {
          leadId: msg.lead_id,
          messageId: msg.id,
          channel: 'whatsapp',
          action: 'Scheduled WhatsApp message sent',
          status: 'success',
          details: `Sent to ${msg.lead_name} (+${targetDigits}) at scheduled slot`,
        });
      } catch (err) {
        const errMsg = err.message || 'Scheduled WhatsApp delivery failed';
        db.prepare(
          `UPDATE messages SET delivery_status = 'failed', error_message = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(errMsg, msg.id);
        db.prepare(`UPDATE leads SET whatsapp_status = 'Failed' WHERE id = ?`).run(msg.lead_id);
        logActivity(uid, {
          leadId: msg.lead_id,
          messageId: msg.id,
          channel: 'whatsapp',
          action: 'Scheduled WhatsApp send failed',
          status: 'failed',
          details: `${msg.lead_name}: ${errMsg}`,
        });
      }

      touchedUsers.add(uid);
    }

    for (const uid of touchedUsers) {
      emitToUser(uid, 'whatsapp:schedule-update', { at: new Date().toISOString() });
    }
  } finally {
    ticking = false;
  }
}

export function startScheduler() {
  if (timerId) return;
  timerId = setInterval(() => {
    runSchedulerTick().catch(() => {});
  }, 2000);
}

export function stopScheduler() {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }
}
