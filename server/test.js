import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';

// Use isolated temp directory for test run
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reachflow-test-'));
const tmpDb = path.join(tmpDir, 'reachflow.db');
process.env.REACHFLOW_DB_PATH = tmpDb;
process.env.REACHFLOW_SECRET = 'test-secret-key-at-least-32-characters-long';
process.env.REACHFLOW_FAST_TEST = '1';

const { createApp } = await import('./index.js');

const { httpServer } = createApp();
const server = await new Promise((resolve) => {
  const s = httpServer.listen(0, () => resolve(s));
});
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

let cookie = '';

async function api(pathname, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (cookie) headers.Cookie = cookie;
  if (!(options.body instanceof FormData) && options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${pathname}`, { ...options, headers });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    cookie = setCookie.split(';')[0];
  }
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, res };
}

try {
  // 1. Health check & public Privacy Policy
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.service, 'RK OUTREACH');

  const privacyRes = await fetch(`${baseUrl}/privacy`);
  assert.equal(privacyRes.status, 200);
  const privacyHtml = await privacyRes.text();
  assert.ok(privacyHtml.includes('Privacy Policy') && privacyHtml.includes('RK'));

  // 2. Auth guard
  const unauth = await api('/api/leads/stats');
  assert.equal(unauth.status, 401);

  // 3. Login with seeded workspace account
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@rkoutreach.app', password: 'ReachFlow2026!' }),
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.email, 'admin@rkoutreach.app');

  // 4. Stats on seeded data (8 leads, 2 flagged duplicates) + RK OUTREACH analytics
  const stats = await api('/api/leads/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.data.totalLeads, 8);
  assert.equal(stats.data.duplicates, 2);
  assert.ok('verifiedContacts' in stats.data);
  assert.ok('responsesCount' in stats.data);
  assert.ok(Array.isArray(stats.data.dailyTimeline));
  assert.equal(stats.data.dailyTimeline.length, 7);
  assert.ok(stats.data.channelBreakdown?.whatsapp && stats.data.channelBreakdown?.linkedin);

  // 5. Upload Excel (.xlsx) & auto-detect columns
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([
    {
      'Full Name': 'Nina Patel',
      'Company Name': 'Solaris Ops',
      Designation: 'VP Revenue',
      'Email Address': 'nina@solarisops.com',
      'WhatsApp No': '+14155550999',
      'LinkedIn Profile': 'https://www.linkedin.com/in/nina-patel-solaris',
      Country: 'United States',
      State: 'Texas',
      'Lead Source': 'SaaS Summit',
      'Opt In': 'Yes',
    },
    {
      'Full Name': 'Nina Patel Dup',
      'Company Name': 'Solaris Ops',
      Designation: 'VP Revenue',
      'Email Address': 'nina@solarisops.com',
      'WhatsApp No': '1-415-555-0999',
      'LinkedIn Profile': 'linkedin.com/in/nina-patel-solaris/',
      Country: 'United States',
      State: 'Texas',
      'Lead Source': 'SaaS Summit',
      'Opt In': 'Yes',
    },
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
  const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const fd = new FormData();
  fd.append('file', new Blob([xlsxBuf]), 'leads.xlsx');

  const parsed = await api('/api/leads/parse-upload', { method: 'POST', body: fd });
  assert.equal(parsed.status, 200);
  assert.equal(parsed.data.totalRows, 2);
  assert.equal(parsed.data.detectedMapping.name, 'Full Name');
  assert.equal(parsed.data.detectedMapping.company, 'Company Name');
  assert.equal(parsed.data.detectedMapping.whatsapp_number, 'WhatsApp No');
  assert.equal(parsed.data.detectedMapping.linkedin_url, 'LinkedIn Profile');

  const imported = await api('/api/leads/import', {
    method: 'POST',
    body: JSON.stringify({
      rows: parsed.data.rows,
      mapping: parsed.data.detectedMapping,
      fileName: 'leads.xlsx',
    }),
  });
  assert.equal(imported.status, 201);
  assert.equal(imported.data.imported, 2);

  // 6. Deduplication merge
  const resolveRes = await api('/api/leads/duplicates/resolve', {
    method: 'POST',
    body: JSON.stringify({ mode: 'auto_merge' }),
  });
  assert.equal(resolveRes.status, 200);
  assert.equal(resolveRes.data.removed, 2);

  const statsAfterClean = await api('/api/leads/stats');
  assert.equal(statsAfterClean.data.duplicates, 0);

  // 7. Message preparation + strict approval gate
  const prep = await api('/api/messages/prepare', {
    method: 'POST',
    body: JSON.stringify({
      channel: 'whatsapp',
      workflowType: 'whatsapp_direct',
      templateBody: 'Hello {{first_name}} at {{company}}!',
    }),
  });
  assert.equal(prep.status, 201);
  assert.ok(prep.data.messageIds.length >= 1);

  const msgId = prep.data.messageIds[0];
  // Must fail to send before user approval
  const blockedSend = await api('/api/messages/send', {
    method: 'POST',
    body: JSON.stringify({ messageIds: [msgId], confirmManualSent: true }),
  });
  assert.equal(blockedSend.status, 400);
  assert.match(blockedSend.data.error, /not approved/i);

  // Approve and then send
  const approve = await api('/api/messages/approve', {
    method: 'POST',
    body: JSON.stringify({ messageIds: [msgId] }),
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.approved, 1);

  const approvedSend = await api('/api/messages/send', {
    method: 'POST',
    body: JSON.stringify({ messageIds: [msgId], confirmManualSent: true }),
  });
  assert.equal(approvedSend.status, 200);
  assert.equal(approvedSend.data.results[0].status, 'sent');

  // 8. Settings, one-click LinkedIn OAuth env check, anti-block pacing & WhatsApp QR session status
  const saveSet = await api('/api/settings', {
    method: 'PUT',
    body: JSON.stringify({
      batch_size: 50,
      whatsapp_daily_limit: 25,
      whatsapp_pacing_mode: 'conservative',
    }),
  });
  assert.equal(saveSet.status, 200);
  assert.equal(saveSet.data.settings.batch_size, 50);
  assert.equal(saveSet.data.settings.whatsapp_daily_limit, 25);
  assert.equal(saveSet.data.settings.whatsapp_pacing_mode, 'conservative');
  assert.equal(saveSet.data.settings.whatsapp_connected, false);
  assert.equal(saveSet.data.settings.linkedin_connected, false);
  assert.equal(saveSet.data.settings.linkedin_messaging_api_available, false);
  assert.equal(saveSet.data.settings.whatsapp_phone_number_id, undefined);
  assert.equal(saveSet.data.settings.linkedin_client_id, undefined);

  const liAuthNoEnv = await api('/api/settings/linkedin/auth-url');
  assert.equal(liAuthNoEnv.status, 400);
  assert.match(liAuthNoEnv.data.error, /LINKEDIN_CLIENT_ID/);

  const liAppSave = await api('/api/settings/linkedin/app-config', {
    method: 'POST',
    body: JSON.stringify({ clientId: 'test-li-id', clientSecret: 'test-li-secret' }),
  });
  assert.equal(liAppSave.status, 200);
  assert.equal(liAppSave.data.settings.linkedin_oauth_configured, true);
  assert.equal(liAppSave.data.settings.linkedin_connected, false);
  assert.ok(!JSON.stringify(liAppSave.data).includes('test-li-secret'));

  const liAuthUrl = await api('/api/settings/linkedin/auth-url?popup=1');
  assert.equal(liAuthUrl.status, 200);
  assert.match(liAuthUrl.data.authUrl, /^https:\/\/www\.linkedin\.com\/oauth\/v2\/authorization\?/);

  const liDisconnect = await api('/api/settings/linkedin/disconnect', { method: 'POST' });
  assert.equal(liDisconnect.status, 200);
  assert.equal(liDisconnect.data.settings.linkedin_connected, false);

  const waStat = await api('/api/whatsapp/status');
  assert.equal(waStat.status, 200);
  assert.equal(waStat.data.status, 'Disconnected');
  assert.equal(waStat.data.connected, false);

  // 9. Sending when WhatsApp QR device is not paired fails cleanly with clear message
  const leadCreate = await api('/api/leads', {
    method: 'POST',
    body: JSON.stringify({
      name: 'QR Unpaired Lead',
      company: 'TestCo',
      whatsapp_number: '+14155550000',
      whatsapp_opt_in: true,
    }),
  });
  assert.equal(leadCreate.status, 201);
  const testLeadId = leadCreate.data.lead.id;
  const prepOpt = await api('/api/messages/prepare', {
    method: 'POST',
    body: JSON.stringify({
      channel: 'whatsapp',
      workflowType: 'whatsapp_direct',
      templateBody: '{Hi|Hello} {{first_name}}',
      leadIds: [testLeadId],
    }),
  });
  const mOptId = prepOpt.data.messageIds[0];
  const msgsRes = await api('/api/messages?channel=whatsapp');
  const preparedMsg = msgsRes.data.messages.find((m) => m.id === mOptId);
  assert.ok(preparedMsg.body === 'Hi QR' || preparedMsg.body === 'Hello QR');
  await api('/api/messages/approve', {
    method: 'POST',
    body: JSON.stringify({ messageIds: [mOptId] }),
  });
  const sendUnpaired = await api('/api/messages/send', {
    method: 'POST',
    body: JSON.stringify({ messageIds: [mOptId] }),
  });
  assert.equal(sendUnpaired.data.results[0].status, 'failed');
  assert.match(sendUnpaired.data.results[0].error, /not connected|QR/i);

  const testSendBlocked = await api('/api/whatsapp/send-test', {
    method: 'POST',
    body: JSON.stringify({ phoneNumber: '9876543210', message: 'Hello' }),
  });
  assert.equal(testSendBlocked.status, 400);
  assert.match(testSendBlocked.data.error, /not connected/i);

  const checkBlocked = await api('/api/whatsapp/check-numbers', {
    method: 'POST',
    body: JSON.stringify({ leadIds: [testLeadId] }),
  });
  assert.equal(checkBlocked.status, 400);
  assert.match(checkBlocked.data.error, /not connected/i);

  // 10. Flexible mobile numbers (with and without country code) + re-normalization
  await api('/api/settings', {
    method: 'PUT',
    body: JSON.stringify({ default_country_code: '91' }),
  });
  const localLead = await api('/api/leads', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Local Number Lead',
      company: 'Mumbai Tech',
      whatsapp_number: '9876543210',
    }),
  });
  assert.equal(localLead.status, 201);
  assert.equal(localLead.data.lead.whatsapp_normalized, '919876543210');
  assert.equal(localLead.data.lead.whatsapp_deliverability, 'Not Checked');

  const leadingZeroLead = await api('/api/leads', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Leading Zero Lead',
      company: 'Delhi Ops',
      whatsapp_number: '09876543211',
    }),
  });
  assert.equal(leadingZeroLead.data.lead.whatsapp_normalized, '919876543211');

  const explicitCcLead = await api('/api/leads', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Explicit CC Lead',
      company: 'NY Systems',
      whatsapp_number: '+14155550122',
    }),
  });
  assert.equal(explicitCcLead.data.lead.whatsapp_normalized, '14155550122');

  // 11. Excel & CSV exports include RK OUTREACH fields
  const expRes = await fetch(`${baseUrl}/api/leads/export`, {
    headers: { Cookie: cookie },
  });
  assert.equal(expRes.status, 200);
  assert.ok(expRes.headers.get('content-disposition').includes('rk-outreach-leads-'));
  const expBuf = Buffer.from(await expRes.arrayBuffer());
  const expWb = XLSX.read(expBuf, { type: 'buffer' });
  assert.equal(expWb.SheetNames[0], 'Leads');
  const expRows = XLSX.utils.sheet_to_json(expWb.Sheets.Leads);
  assert.ok('WhatsApp Deliverability' in expRows[0]);
  assert.ok('Designation' in expRows[0]);
  assert.ok('Verification Status' in expRows[0]);

  const csvRes = await fetch(`${baseUrl}/api/leads/export?format=csv`, {
    headers: { Cookie: cookie },
  });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.headers.get('content-disposition').includes('.csv'));
  const csvText = await csvRes.text();
  assert.ok(csvText.includes('WhatsApp Deliverability'));

  // 11b. Theme & notification settings persistence
  const prefSave = await api('/api/settings', {
    method: 'PUT',
    body: JSON.stringify({
      theme_preference: 'dark',
      notify_on_delivery: false,
      notify_on_failure: true,
      notify_on_schedule: true,
    }),
  });
  assert.equal(prefSave.status, 200);
  assert.equal(prefSave.data.settings.theme_preference, 'dark');
  assert.equal(prefSave.data.settings.notify_on_delivery, false);

  // 12. Calendar scheduling (+10s automatic intervals) & Outreach Excel Report download
  const prepBatch = await api('/api/messages/prepare', {
    method: 'POST',
    body: JSON.stringify({
      channel: 'whatsapp',
      workflowType: 'whatsapp_direct',
      templateBody: 'Scheduled msg for {{first_name}}',
      leadIds: [localLead.data.lead.id, leadingZeroLead.data.lead.id, explicitCcLead.data.lead.id],
    }),
  });
  assert.equal(prepBatch.status, 201);
  assert.equal(prepBatch.data.messageIds.length, 3);

  const schedStart = '2026-12-10T10:00:00.000Z';
  const schedRes = await api('/api/messages/schedule', {
    method: 'POST',
    body: JSON.stringify({
      startAt: schedStart,
      intervalSeconds: 10,
      messageIds: prepBatch.data.messageIds,
      approveDrafts: true,
      batchSize: 25,
    }),
  });
  assert.equal(schedRes.status, 200);
  assert.equal(schedRes.data.scheduledCount, 3);
  assert.equal(schedRes.data.scheduled[0].scheduledAt, '2026-12-10T10:00:00.000Z');
  assert.equal(schedRes.data.scheduled[1].scheduledAt, '2026-12-10T10:00:10.000Z');
  assert.equal(schedRes.data.scheduled[2].scheduledAt, '2026-12-10T10:00:20.000Z');

  const repRes = await fetch(`${baseUrl}/api/messages/export-report`, {
    headers: { Cookie: cookie },
  });
  assert.equal(repRes.status, 200);
  const repBuf = Buffer.from(await repRes.arrayBuffer());
  const repWb = XLSX.read(repBuf, { type: 'buffer' });
  assert.deepEqual(repWb.SheetNames, ['Summary', 'Outreach Report', 'Activity Logs']);
  const repRows = XLSX.utils.sheet_to_json(repWb.Sheets['Outreach Report']);
  assert.ok(repRows.length >= 3);
  assert.ok('Scheduled Time' in repRows[0]);
  assert.ok('Delivery Status' in repRows[0]);

  const unschedRes = await api('/api/messages/unschedule', {
    method: 'POST',
    body: JSON.stringify({ messageIds: [prepBatch.data.messageIds[0]] }),
  });
  assert.equal(unschedRes.status, 200);
  assert.equal(unschedRes.data.unscheduled, 1);

  // 13. LinkedIn Bulk Connection Campaign Flow (Excel validation, dedup, start/pause/resume/resolve, Excel report)
  const liWb = XLSX.utils.book_new();
  const liWs = XLSX.utils.json_to_sheet([
    {
      'Prospect Name': 'Ananya Rao',
      'Company Name': 'NovaSaaS',
      'Job Title': 'Head of Sales',
      'LinkedIn Profile URL': 'https://www.linkedin.com/in/ananya-rao-nova',
    },
    {
      'Prospect Name': 'Vikram Singh',
      'Company Name': 'FinEdge',
      'Job Title': 'VP Operations',
      'LinkedIn Profile URL': 'linkedin.com/in/vikram-singh-finedge/',
    },
    {
      'Prospect Name': 'Ananya Duplicate',
      'Company Name': 'NovaSaaS',
      'Job Title': 'Head of Sales',
      'LinkedIn Profile URL': 'https://linkedin.com/in/ananya-rao-nova/',
    },
    {
      'Prospect Name': 'Bad Url Lead',
      'Company Name': 'Broken Co',
      'Job Title': 'CEO',
      'LinkedIn Profile URL': 'https://example.com/not-linkedin',
    },
  ]);
  XLSX.utils.book_append_sheet(liWb, liWs, 'Prospects');
  const liBuf = XLSX.write(liWb, { type: 'buffer', bookType: 'xlsx' });
  const liFd = new FormData();
  liFd.append('file', new Blob([liBuf]), 'linkedin-prospects.xlsx');

  const liPreview = await api('/api/linkedin-campaigns/preview-upload', {
    method: 'POST',
    body: liFd,
  });
  assert.equal(liPreview.status, 200);
  assert.equal(liPreview.data.totalRows, 4);
  assert.equal(liPreview.data.eligibleCount, 2);
  assert.equal(liPreview.data.duplicateCount, 1);
  assert.equal(liPreview.data.invalidCount, 1);

  const liCamp = await api('/api/linkedin-campaigns', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Q2 LinkedIn Sprint',
      templateBody: 'Hi {{first_name}}, saw your role as {{job_title}} at {{company}}!',
      prospects: liPreview.data.prospects,
    }),
  });
  assert.equal(liCamp.status, 201);
  const campId = liCamp.data.campaign.id;
  assert.equal(liCamp.data.campaign.stats.total, 4);
  assert.equal(liCamp.data.campaign.stats.failedSkipped, 2);
  assert.equal(liCamp.data.campaign.stats.pending, 2);

  // Start campaign -> first Pending item becomes Processing
  const liStart = await api(`/api/linkedin-campaigns/${campId}/control`, {
    method: 'POST',
    body: JSON.stringify({ action: 'start' }),
  });
  assert.equal(liStart.status, 200);
  assert.equal(liStart.data.campaign.status, 'running');
  const firstProc = liStart.data.items.find((i) => i.status === 'Processing');
  assert.ok(firstProc);
  assert.equal(firstProc.prospect_name, 'Ananya Rao');
  assert.equal(firstProc.personalized_note, 'Hi Ananya, saw your role as Head of Sales at NovaSaaS!');

  // Pause & Resume
  const liPause = await api(`/api/linkedin-campaigns/${campId}/control`, {
    method: 'POST',
    body: JSON.stringify({ action: 'pause' }),
  });
  assert.equal(liPause.data.campaign.status, 'paused');

  const liResume = await api(`/api/linkedin-campaigns/${campId}/control`, {
    method: 'POST',
    body: JSON.stringify({ action: 'resume' }),
  });
  assert.equal(liResume.data.campaign.status, 'running');

  // Resolve 1st as Sent -> auto-advances 2nd Pending to Processing
  const liRes1 = await api(`/api/linkedin-campaigns/${campId}/items/${firstProc.id}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ status: 'Sent' }),
  });
  assert.equal(liRes1.status, 200);
  assert.equal(liRes1.data.campaign.stats.sent, 1);
  const secondProc = liRes1.data.items.find((i) => i.status === 'Processing');
  assert.ok(secondProc);
  assert.equal(secondProc.prospect_name, 'Vikram Singh');

  // Resolve 2nd as Already connected -> completes campaign
  const liRes2 = await api(`/api/linkedin-campaigns/${campId}/items/${secondProc.id}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ status: 'Already connected' }),
  });
  assert.equal(liRes2.status, 200);
  assert.equal(liRes2.data.campaign.status, 'completed');
  assert.equal(liRes2.data.campaign.stats.alreadyConnected, 1);
  assert.equal(liRes2.data.campaign.stats.processed, 4);

  // Export Campaign Results Excel
  const liExpRes = await fetch(`${baseUrl}/api/linkedin-campaigns/${campId}/export`, {
    headers: { Cookie: cookie },
  });
  assert.equal(liExpRes.status, 200);
  const liExpWb = XLSX.read(Buffer.from(await liExpRes.arrayBuffer()), { type: 'buffer' });
  assert.deepEqual(liExpWb.SheetNames, ['Summary', 'Campaign Results']);

  console.log('ALL RK OUTREACH BACKEND TESTS PASSED');
} finally {
  server.close();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
}
