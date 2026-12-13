import { normalizeText } from './text.js';

/** Common software synonyms: phrase (lowercase words, after 'database' becomes 'db') to canonical tag. */
export const ALIASES = {
  postgresql: 'postgres',
  k8s: 'kubernetes',
  mongo: 'mongodb',
  'rabbit mq': 'rabbitmq',
  'graph ql': 'graphql',
  authentication: 'auth',
  authn: 'auth',
  'single sign on': 'sso',
  'order db': 'orders-db',
  'prod db': 'production-db',
  'production postgres': 'production-db',
  'microfrontend': 'micro-frontends',
  'micro frontend': 'micro-frontends',
  'module federation': 'micro-frontends',
  'feature toggle': 'feature-flags',
  'feature toggles': 'feature-flags',
  sms: 'sms-notifications',
  'text message': 'sms-notifications',
  'text messages': 'sms-notifications',
  pan: 'card-data',
  'card number': 'card-data',
  'card numbers': 'card-data',
  'credit card': 'card-data',
  pii: 'customer-pii',
  'personal data': 'customer-pii',
  'personally identifiable information': 'customer-pii',
  timezone: 'time-zones',
  'local time': 'time-zones',
  'wall clock': 'time-zones',
  ddl: 'schema-migrations',
  offline: 'offline-sync',
};

const GENERIC = new Set([
  'api', 'apis', 'app', 'apps', 'application', 'backend', 'build', 'cache', 'client', 'code', 'config',
  'data', 'data-store', 'datastore', 'db', 'endpoint', 'event', 'events', 'feature', 'features', 'file',
  'files', 'frontend', 'infrastructure', 'issue', 'job', 'log', 'logs', 'messaging', 'monitoring', 'page',
  'performance', 'platform', 'project', 'queue', 'release', 'security', 'server', 'service', 'services',
  'system', 'table', 'tables', 'task', 'team', 'teams', 'test', 'tests', 'ticket', 'tool', 'ui', 'user',
  'users', 'web',
]);

/** Lowercase words separated by single spaces; possessives and punctuation removed. */
function words(text) {
  return normalizeText(text)
    .toLowerCase()
    .replace(/'s\b/g, '')
    .replace(/'/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const toDb = (phrase) => phrase.replace(/\b(?:databases?|data stores?|datastores?|dbs)\b/g, 'db');

export function normalizeTag(raw) {
  const phrase = toDb(words(raw));
  return Object.hasOwn(ALIASES, phrase) ? ALIASES[phrase] : phrase.replace(/ /g, '-');
}

export function isStrongTag(tag) {
  const t = normalizeTag(tag);
  return t.length >= 2 && !GENERIC.has(t) && !/^[\d-]+$/.test(t);
}

// Everyday words that are also service names. "In order to" must not match order-service.
const EVERYDAY = new Set(['order', 'search', 'report', 'account', 'address', 'match', 'notice', 'return', 'review', 'share']);

function numberVariants(phrase) {
  if (/(?:ss|us|is)$/.test(phrase)) return [phrase];
  if (phrase.endsWith('s')) return phrase.length > 3 ? [phrase, phrase.slice(0, -1)] : [phrase];
  return [phrase, `${phrase}s`];
}

function formsOf(tag) {
  const phrase = tag.replace(/-/g, ' ');
  const forms = new Set(numberVariants(phrase));
  const db = /^(.+) db$/.exec(phrase);
  if (db) {
    for (const base of numberVariants(db[1])) {
      for (const noun of ['db', 'database', 'databases', 'data store', 'datastore', 'postgres', 'tables']) {
        forms.add(`${base} ${noun}`);
      }
    }
  }
  const service = /^(.+) service$/.exec(phrase);
  if (service) {
    forms.add(`${service[1]} svc`);
    // "billing-service" is usually just called "Billing".
    if (service[1].length >= 4 && !GENERIC.has(service[1]) && !EVERYDAY.has(service[1])) forms.add(service[1]);
  }
  for (const [alias, target] of Object.entries(ALIASES)) if (target === tag) forms.add(alias);
  for (const form of [...forms]) if (form.includes(' ')) forms.add(form.replace(/ /g, ''));
  return forms;
}

/** Map of every way a decision's entities may be written to the canonical tag. */
export function buildVocabulary(decisions) {
  const tags = new Set();
  for (const d of decisions ?? []) {
    for (const entity of d.entities ?? []) {
      const tag = normalizeTag(entity);
      if (tag) tags.add(tag);
    }
  }
  const vocab = new Map();
  // Derived forms first, then exact names, so a tag's own name always wins a collision.
  for (const tag of tags) for (const form of formsOf(tag)) vocab.set(form, tag);
  for (const tag of tags) vocab.set(tag.replace(/-/g, ' '), tag);
  return vocab;
}

export function extractTags(text, vocab) {
  const haystack = ` ${words(text)} `;
  const found = new Set();
  for (const [alias, tag] of vocab) if (haystack.includes(` ${alias} `)) found.add(tag);
  return [...found].sort();
}
