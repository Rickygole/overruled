// Shared product REST helper: retries 429 and turns failures into HttpError.
import api from '@forge/api';
import { retryDelayMs } from './pure.js';

export class HttpError extends Error {
  constructor(status, what) {
    super(`${what} failed with status ${status}`);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** An asUser() call that needs consent must reach the platform, so it can prompt the user. */
export const isAuthNeeded = (error) =>
  error?.name === 'NEEDS_AUTHENTICATION_ERR' || Boolean(error?.serviceKey);

/**
 * @param {'requestJira'|'requestConfluence'} product
 * @param {'app'|'user'} as
 * @param {object} url a `route` tagged template
 */
export async function request(product, as, url, { method = 'GET', body } = {}) {
  const options = { method, headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  for (let attempt = 0; ; attempt++) {
    const client = as === 'user' ? api.asUser() : api.asApp();
    const res = await client[product](url, options);
    const wait = res.status === 429 && attempt < 2 ? retryDelayMs(res.headers.get('Retry-After'), attempt) : null;
    if (wait !== null) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      continue;
    }
    if (!res.ok) throw new HttpError(res.status, `${method} request`);
    return res.status === 204 ? null : res.json().catch(() => null);
  }
}

/** True when the request succeeds, false when the caller may not see the object. Throws on outages. */
export async function canRead(promise) {
  try {
    await promise;
    return true;
  } catch (error) {
    if (isAuthNeeded(error)) throw error;
    // An outage or a rate limit is not an answer. Calling it "cannot read" would turn a failed
    // search into "there is no recorded decision".
    if (!(error instanceof HttpError) || error.status === 429 || error.status >= 500) throw error;
    return false;
  }
}
