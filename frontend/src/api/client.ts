function getApiBaseUrl(): string {
  const rawEnvUrl = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL;
  if (rawEnvUrl && typeof rawEnvUrl === 'string' && rawEnvUrl.trim()) {
    let clean = rawEnvUrl.trim().replace(/^['"]+|['"]+$/g, '').trim().replace(/\/+$/, '');
    if (clean) {
      if (!clean.endsWith('/api/v1')) {
        clean = `${clean}/api/v1`;
      }
      return clean;
    }
  }

  return '/api/v1';
}

const API_BASE_URL = getApiBaseUrl();

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export function sanitizeErrorMessage(msg: string | undefined): string {
  if (!msg || typeof msg !== 'string') {
    return 'Please check your connection and retry.';
  }
  const lower = msg.toLowerCase();
  if (
    lower.includes('json') ||
    lower.includes('failed to execute') ||
    lower.includes('unexpected end') ||
    lower.includes('syntaxerror') ||
    lower.includes('typeerror') ||
    lower.includes('networkerror') ||
    lower.includes('fetch') ||
    lower.includes('objectid') ||
    lower.includes('traceback') ||
    lower.includes('internal server error') ||
    lower.includes('internal_error') ||
    lower.includes('pymongo') ||
    lower.includes('database') ||
    lower.includes('cannot connect to the backend server') ||
    lower.includes('exception')
  ) {
    return 'Please check your connection and retry.';
  }
  return msg;
}

export class ApiError extends Error {
  code: string;
  quickFix?: string;
  details?: ApiErrorDetail[];

  constructor(
    message: string,
    code = 'REQUEST_ERROR',
    quickFix?: string,
    details?: ApiErrorDetail[]
  ) {
    const cleanMessage = sanitizeErrorMessage(message);
    super(cleanMessage);
    this.name = 'ApiError';
    this.code = code;
    this.quickFix = cleanMessage === 'Please check your connection and retry.' ? undefined : quickFix;
    this.details = details;
  }
}

function readCookie(name: string): string | undefined {
  const prefix = `${name}=`;
  return document.cookie.split('; ').find((cookie) => cookie.startsWith(prefix))?.slice(prefix.length);
}

function getStoredCsrf(): string | undefined {
  const cookie = readCookie('csrf_token');
  if (cookie) return decodeURIComponent(cookie);
  try {
    return sessionStorage.getItem('csrf_token') || undefined;
  } catch {
    return undefined;
  }
}

export async function apiClient<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  const method = (options.method || 'GET').toUpperCase();
  
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrfToken = getStoredCsrf();
    if (csrfToken) headers.set('X-CSRF-Token', csrfToken);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      method,
      credentials: 'include',
      headers,
    });
  } catch {
    throw new ApiError(
      'Please check your connection and retry.',
      'NETWORK_OFFLINE',
      undefined
    );
  }

  const newCsrf = response.headers.get('x-csrf-token');
  if (newCsrf) {
    try {
      sessionStorage.setItem('csrf_token', newCsrf);
    } catch {
      // sessionStorage unavailable
    }
  }

  if (endpoint === '/auth/logout' || (endpoint === '/auth/me' && response.status === 401)) {
    try {
      sessionStorage.removeItem('csrf_token');
    } catch {
      // ignore
    }
  }

  if (response.status === 204) return undefined as T;

  const rawText = await response.text().catch(() => '');
  let parsedJson: any = null;
  if (rawText && rawText.trim()) {
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = null;
    }
  }

  if (!response.ok) {
    const errorData = parsedJson;
    let message = errorData?.error?.message;
    let quickFix = errorData?.error?.quick_fix;

    if (!message) {
      if (response.status === 401) {
        message = 'Verify your email and password, or create an account.';
        quickFix = 'Sign in with your email and password.';
      } else if (response.status === 403) {
        message = 'You do not have permission to perform this action.';
        quickFix = undefined;
      } else if (response.status === 404) {
        message = 'The requested resource was not found.';
        quickFix = undefined;
      } else if (response.status === 409) {
        message = 'A record with these details already exists.';
        quickFix = 'Sign in with your password or use a different email.';
      } else if (response.status === 429) {
        message = 'Too many requests sent in a short time.';
        quickFix = 'Please pause for a few seconds before trying again.';
      } else {
        message = 'Please check your connection and retry.';
        quickFix = undefined;
      }
    }

    const code = errorData?.error?.code || `HTTP_${response.status}`;
    const details = errorData?.error?.details;

    throw new ApiError(message, code, quickFix, details);
  }

  if (!rawText || !rawText.trim()) {
    return undefined as T;
  }

  if (parsedJson === null) {
    throw new ApiError(
      'Please check your connection and retry.',
      'PARSE_ERROR',
      undefined
    );
  }

  return parsedJson as T;
}

