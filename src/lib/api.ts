export class NetworkError extends Error {
  constructor(message = 'Network connection failed. Please check your connection and try again.') {
    super(message);
    this.name = 'NetworkError';
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'Hisab',
    ...options.headers,
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new NetworkError();
  }

  let data: unknown = null;
  let hasValidJson = false;
  try {
    data = await response.json();
    hasValidJson = true;
  } catch {
    // Non-JSON response
  }

  if (!response.ok) {
    const jsonError =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : null;
    const errorMessage =
      jsonError ||
      (response.status === 404
        ? 'Backend API not found (404). Make sure the backend server and database are connected.'
        : `Request failed (${response.status}).`);
    throw new ApiError(response.status, errorMessage);
  }

  if (!hasValidJson || data === null) {
    throw new ApiError(
      response.status,
      'Unexpected server response. Please open Hisab directly in Safari or Chrome and try again.'
    );
  }

  return data as T;
}
