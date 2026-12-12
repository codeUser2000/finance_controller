const API_BASE = '/api';
const CSRF_COOKIE = 'finance_csrf';
let csrfRequest;

function readCsrfCookie() {
  const prefix = `${CSRF_COOKIE}=`;
  const item = document.cookie.split('; ').find((cookie) => cookie.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : '';
}

async function ensureCsrfToken() {
  let token = readCsrfCookie();
  if (token) return token;

  if (!csrfRequest) {
    csrfRequest = fetch(`${API_BASE}/auth/csrf`, { credentials: 'same-origin' })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.success) throw new Error('Could not initialize secure session');
        return payload.data?.csrfToken || readCsrfCookie();
      })
      .finally(() => {
        csrfRequest = null;
      });
  }
  token = await csrfRequest;
  return token;
}

export function clearLocalSession() {
  localStorage.removeItem('money-user');
  localStorage.removeItem('money-token');
}

async function request(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const csrfToken = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
    ? await ensureCsrfToken()
    : '';
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      ...(options.headers || {}),
    },
  });

  const payload = await response.json().catch(() => ({}));

  if (response.status === 401 && !path.startsWith('/auth/')) {
    clearLocalSession();
    if (!window.location.pathname.startsWith('/login') && !window.location.pathname.startsWith('/register')) {
      window.location.assign('/login');
    }
  }

  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || 'Request failed');
  }

  return payload.data;
}

export const api = {
  get(path) {
    return request(path);
  },
  post(path, body) {
    return request(path, { method: 'POST', body: JSON.stringify(body) });
  },
  put(path, body) {
    return request(path, { method: 'PUT', body: JSON.stringify(body) });
  },
  delete(path) {
    return request(path, { method: 'DELETE' });
  },
};
