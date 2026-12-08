export type ApiErrorPayload = { success?: boolean; error?: { message?: string; code?: string } };

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body && !isFormData && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers, credentials: 'include' });
  } catch {
    throw new Error('Cannot connect to SafeVoice server. Check that the backend is running and try again.');
  }

  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== 'object') {
    throw new Error('SafeVoice API returned an unexpected response. Check the backend deployment and API routing.');
  }
  if (!response.ok || (payload as { success?: boolean }).success === false) {
    const error = (payload as ApiErrorPayload).error;
    throw new Error(error?.message || `Request failed (${response.status}). Please try again.`);
  }
  if ((payload as { success?: boolean }).success !== true || !('data' in payload)) {
    throw new Error('SafeVoice API response is incomplete. Please try again.');
  }
  return (payload as { data: T }).data;
}
