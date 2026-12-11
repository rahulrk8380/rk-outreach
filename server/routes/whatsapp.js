import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  getWhatsAppStatus,
  startWhatsAppSession,
  reconnectWhatsApp,
  disconnectWhatsApp,
  sendWhatsAppMessage,
  checkWhatsAppDeliverability,
} from '../whatsappManager.js';
import { normalizePhone, getUserDefaultCountryCode, logActivity } from '../db.js';

const router = express.Router();
router.use(requireAuth);

router.get('/status', (req, res) => {
  return res.json(getWhatsAppStatus(req.user.id));
});

router.post('/connect', async (req, res) => {
  const fresh = Boolean(req.body?.fresh);
  const status = await startWhatsAppSession(req.user.id, { forceFreshQr: fresh });
  return res.json(status);
});

router.post('/reconnect', async (req, res) => {
  const status = await reconnectWhatsApp(req.user.id);
  return res.json(status);
});

router.post('/disconnect', async (req, res) => {
  const status = await disconnectWhatsApp(req.user.id, { unlink: true });
  return res.json(status);
});

router.post('/check-numbers', async (req, res) => {
  const { leadIds = [] } = req.body || {};
  try {
    const summary = await checkWhatsAppDeliverability(req.user.id, leadIds);
    return res.json(summary);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

router.post('/send-test', async (req, res) => {
  const { phoneNumber, message } = req.body || {};
  const defaultCc = getUserDefaultCountryCode(req.user.id);
  const digits = normalizePhone(phoneNumber, defaultCc);
  if (!digits || digits.length < 7) {
    return res.status(400).json({ error: 'Enter a valid mobile number (with or without country code).' });
  }
  if (!message || !String(message).trim()) {
    return res.status(400).json({ error: 'Test message cannot be empty.' });
  }

  try {
    const result = await sendWhatsAppMessage(req.user.id, digits, String(message).trim());
    logActivity(req.user.id, {
      channel: 'whatsapp',
      action: 'Test WhatsApp message sent',
      status: 'success',
      details: `Delivered to +${digits} (ID: ${result.messageId || 'ok'})`,
    });
    return res.json({ ok: true, status: 'sent', ...result });
  } catch (err) {
    logActivity(req.user.id, {
      channel: 'whatsapp',
      action: 'Test WhatsApp message failed',
      status: 'failed',
      details: `Failed for +${digits}: ${err.message}`,
    });
    return res.status(400).json({ ok: false, status: 'failed', error: err.message });
  }
});

export default router;
