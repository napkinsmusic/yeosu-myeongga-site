function bytesToBase64Url(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let index = 0; index < view.length; index += 1) {
    binary += String.fromCharCode(view[index]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToArrayBuffer(pem) {
  const body = String(pem)
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

const tokenCaches = new Map();

async function googleAccessToken(serviceAccount, scope = 'https://www.googleapis.com/auth/datastore') {
  const now = Math.floor(Date.now() / 1000);
  const cached = tokenCaches.get(scope);
  if (cached?.token && cached.expiresAt > now + 60) return cached.token;

  const header = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({
    alg: 'RS256',
    typ: 'JWT',
  })));
  const claim = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({
    iss: serviceAccount.client_email,
    scope,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })));
  const unsigned = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(serviceAccount.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned),
  );
  const assertion = `${unsigned}.${bytesToBase64Url(signature)}`;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.access_token) {
    const error = new Error('결제 서버 설정이 아직 끝나지 않았습니다.');
    error.status = 500;
    throw error;
  }
  const next = {
    token: body.access_token,
    expiresAt: now + Number(body.expires_in || 3600),
  };
  tokenCaches.set(scope, next);
  return next.token;
}

function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (value && Object.prototype.hasOwnProperty.call(value, '__timestamp')) {
    return { timestampValue: value.__timestamp };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { nullValue: null };
    if (Number.isSafeInteger(value)) return { integerValue: String(value) };
    return { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((item) => encodeValue(item)) } };
  }
  if (typeof value === 'object') {
    const fields = {};
    Object.entries(value).forEach(([key, item]) => {
      if (item !== undefined) fields[key] = encodeValue(item);
    });
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

function decodeValue(value) {
  if (!value || typeof value !== 'object') return null;
  if (Object.prototype.hasOwnProperty.call(value, 'nullValue')) return null;
  if (Object.prototype.hasOwnProperty.call(value, 'stringValue')) return value.stringValue;
  if (Object.prototype.hasOwnProperty.call(value, 'booleanValue')) return value.booleanValue;
  if (Object.prototype.hasOwnProperty.call(value, 'integerValue')) return Number(value.integerValue);
  if (Object.prototype.hasOwnProperty.call(value, 'doubleValue')) return Number(value.doubleValue);
  if (Object.prototype.hasOwnProperty.call(value, 'timestampValue')) return value.timestampValue;
  if (value.arrayValue) return (value.arrayValue.values || []).map((item) => decodeValue(item));
  if (value.mapValue) {
    const result = {};
    Object.entries(value.mapValue.fields || {}).forEach(([key, item]) => {
      result[key] = decodeValue(item);
    });
    return result;
  }
  return null;
}

function encodeFields(data) {
  const fields = {};
  Object.entries(data).forEach(([key, value]) => {
    if (value !== undefined) fields[key] = encodeValue(value);
  });
  return fields;
}

function timestamp(date = new Date()) {
  return { __timestamp: date.toISOString() };
}

class FirestoreClient {
  constructor(projectId, accessToken) {
    this.projectId = projectId;
    this.accessToken = accessToken;
    this.base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  }

  name(collection, id) {
    return `projects/${this.projectId}/databases/(default)/documents/${collection}/${id}`;
  }

  async request(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const raw = await response.text();
    let body = {};
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => JSON.parse(line));
      }
    }
    if (!response.ok) {
      const error = new Error('주문 저장소 요청에 실패했습니다.');
      error.status = response.status === 409 ? 409 : 502;
      error.retry = response.status === 409 || body?.error?.status === 'ABORTED';
      throw error;
    }
    return body;
  }

  async getDocument(collection, id) {
    const response = await fetch(`${this.base}/${collection}/${id}`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (response.status === 404) return null;
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error('주문 저장소 요청에 실패했습니다.');
      error.status = 502;
      throw error;
    }
    return {
      id,
      updateTime: body.updateTime,
      data: decodeValue({ mapValue: { fields: body.fields || {} } }),
    };
  }

  async beginTransaction() {
    const body = await this.request(`${this.base}:beginTransaction`, {
      method: 'POST',
      body: JSON.stringify({ options: { readWrite: {} } }),
    });
    return body.transaction;
  }

  async readTransaction(transaction, names) {
    const payload = await this.request(`${this.base}:batchGet`, {
      method: 'POST',
      body: JSON.stringify({ documents: names, transaction }),
    });
    const rows = Array.isArray(payload) ? payload : [payload];
    return names.map((name) => {
      const row = rows.find((item) => item.found?.name === name || item.missing === name) || {};
      if (!row.found) return null;
      return {
        name,
        updateTime: row.found.updateTime,
        data: decodeValue({ mapValue: { fields: row.found.fields || {} } }),
      };
    });
  }

  async commit(transaction, writes) {
    await this.request(`${this.base}:commit`, {
      method: 'POST',
      body: JSON.stringify({ transaction, writes }),
    });
  }
}

export {
  FirestoreClient,
  decodeValue,
  encodeFields,
  encodeValue,
  googleAccessToken,
  timestamp,
};
