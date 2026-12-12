const KEY = 'mis_session';

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function loadSession() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  localStorage.setItem(KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(KEY);
}

export function token() {
  return loadSession()?.token || null;
}

export async function api(path, { method = 'GET', body, anonymous = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!anonymous) {
    const current = token();
    if (current) headers.Authorization = `Bearer ${current}`;
  }
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Сервер недоступен. Проверьте, что backend запущен.', 0, 'NETWORK');
  }
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    if (response.status === 401 && !anonymous) {
      clearSession();
      window.dispatchEvent(new Event('mis:unauthorized'));
    }
    const message = data && typeof data === 'object' && data.error
      ? data.error
      : `Ошибка запроса (${response.status})`;
    throw new ApiError(message, response.status, data?.code);
  }
  return data;
}

export function query(params) {
  const search = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.append(key, value);
  });
  const result = search.toString();
  return result ? `?${result}` : '';
}
