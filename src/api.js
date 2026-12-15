async function request(url, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (options.rawResponse) {
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try {
        const data = await res.json();
        msg = data.error || msg;
      } catch {}
      throw new Error(msg);
    }
    return res;
  }

  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || `Request failed (${res.status})` };
  }

  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  // Auth
  me: () => request('/api/auth/me'),
  login: (body) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  demoLogin: () => request('/api/auth/demo', { method: 'POST' }),
  register: (body) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  updateProfile: (body) => request('/api/auth/profile', { method: 'PUT', body: JSON.stringify(body) }),
  updatePassword: (body) => request('/api/auth/password', { method: 'PUT', body: JSON.stringify(body) }),

  // Leads
  getStats: () => request('/api/leads/stats'),
  getLeads: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== null) qs.set(k, String(v));
    });
    return request(`/api/leads?${qs.toString()}`);
  },
  parseUpload: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/api/leads/parse-upload', { method: 'POST', body: fd });
  },
  importLeads: (body) => request('/api/leads/import', { method: 'POST', body: JSON.stringify(body) }),
  createLead: (body) => request('/api/leads', { method: 'POST', body: JSON.stringify(body) }),
  updateLead: (id, body) => request(`/api/leads/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteLead: (id) => request(`/api/leads/${id}`, { method: 'DELETE' }),
  bulkDeleteLeads: (body) => request('/api/leads/bulk-delete', { method: 'POST', body: JSON.stringify(body) }),
  loadSampleLeads: () => request('/api/leads/load-sample', { method: 'POST' }),
  getDuplicates: () => request('/api/leads/duplicates'),
  resolveDuplicates: (body) => request('/api/leads/duplicates/resolve', { method: 'POST', body: JSON.stringify(body) }),
  exportLeadsExcel: async (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== null) qs.set(k, String(v));
    });
    const res = await request(`/api/leads/export?${qs.toString()}`, { rawResponse: true });
    return res.blob();
  },
  downloadSampleTemplate: async () => {
    const res = await request('/api/leads/sample-template', { rawResponse: true });
    return res.blob();
  },

  // Messages & Activity
  getMessages: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== null) qs.set(k, String(v));
    });
    return request(`/api/messages?${qs.toString()}`);
  },
  prepareMessages: (body) => request('/api/messages/prepare', { method: 'POST', body: JSON.stringify(body) }),
  updateMessage: (id, body) => request(`/api/messages/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  approveMessages: (messageIds) =>
    request('/api/messages/approve', { method: 'POST', body: JSON.stringify({ messageIds }) }),
  rejectMessages: (messageIds) =>
    request('/api/messages/reject', { method: 'POST', body: JSON.stringify({ messageIds }) }),
  sendMessages: (body) => request('/api/messages/send', { method: 'POST', body: JSON.stringify(body) }),
  markMessageStatus: (id, body) =>
    request(`/api/messages/${id}/mark-status`, { method: 'POST', body: JSON.stringify(body) }),
  scheduleMessages: (body) =>
    request('/api/messages/schedule', { method: 'POST', body: JSON.stringify(body) }),
  unscheduleMessages: (body) =>
    request('/api/messages/unschedule', { method: 'POST', body: JSON.stringify(body) }),
  exportReportExcel: async (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== null) qs.set(k, String(v));
    });
    const res = await request(`/api/messages/export-report?${qs.toString()}`, { rawResponse: true });
    return res.blob();
  },
  getActivity: (limit = 50) => request(`/api/messages/activity?limit=${limit}`),

  // Settings
  getSettings: () => request('/api/settings'),
  updateSettings: (body) => request('/api/settings', { method: 'PUT', body: JSON.stringify(body) }),
  getLinkedInAuthUrl: (popup = true) =>
    request(`/api/settings/linkedin/auth-url?popup=${popup ? '1' : '0'}`),
  saveLinkedInAppConfig: (body) =>
    request('/api/settings/linkedin/app-config', { method: 'POST', body: JSON.stringify(body) }),
  verifyLinkedIn: () => request('/api/settings/linkedin/verify', { method: 'POST' }),
  disconnectLinkedIn: () => request('/api/settings/linkedin/disconnect', { method: 'POST' }),
  clearCredentials: (provider) =>
    request('/api/settings/clear-credentials', { method: 'POST', body: JSON.stringify({ provider }) }),

  // WhatsApp QR Session
  getWhatsAppStatus: () => request('/api/whatsapp/status'),
  connectWhatsApp: (fresh = false) =>
    request('/api/whatsapp/connect', { method: 'POST', body: JSON.stringify({ fresh }) }),
  reconnectWhatsApp: () => request('/api/whatsapp/reconnect', { method: 'POST' }),
  disconnectWhatsApp: () => request('/api/whatsapp/disconnect', { method: 'POST' }),
  checkWhatsAppNumbers: (leadIds = []) =>
    request('/api/whatsapp/check-numbers', { method: 'POST', body: JSON.stringify({ leadIds }) }),
  sendWhatsAppTest: (body) =>
    request('/api/whatsapp/send-test', { method: 'POST', body: JSON.stringify(body) }),

  // LinkedIn Bulk Connection Campaigns
  getLinkedInCampaigns: () => request('/api/linkedin-campaigns'),
  getLinkedInCampaign: (id) => request(`/api/linkedin-campaigns/${id}`),
  previewLinkedInCampaignUpload: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/api/linkedin-campaigns/preview-upload', { method: 'POST', body: fd });
  },
  createLinkedInCampaign: (body) =>
    request('/api/linkedin-campaigns', { method: 'POST', body: JSON.stringify(body) }),
  controlLinkedInCampaign: (id, action) =>
    request(`/api/linkedin-campaigns/${id}/control`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  resolveLinkedInCampaignItem: (campaignId, itemId, body) =>
    request(`/api/linkedin-campaigns/${campaignId}/items/${itemId}/resolve`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  exportLinkedInCampaignExcel: async (id) => {
    const res = await request(`/api/linkedin-campaigns/${id}/export`, { rawResponse: true });
    return res.blob();
  },
  deleteLinkedInCampaign: (id) =>
    request(`/api/linkedin-campaigns/${id}`, { method: 'DELETE' }),
};
