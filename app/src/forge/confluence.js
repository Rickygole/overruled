// Confluence REST client, used only when a user asks to record a decision from a page.
// Every read is as the user, so their view permission applies.
import { route } from '@forge/api';
import { adfToText } from '../engine/index.js';
import { request, canRead, isAuthNeeded } from './request.js';
import { hasReadRestriction } from './pure.js';

const confluence = (url) => request('requestConfluence', 'user', url);

export const canReadPage = (pageId) => canRead(confluence(route`/wiki/api/v2/pages/${pageId}`));

export async function readPage(pageId) {
  const page = await confluence(route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`);
  const adf = page.body?.atlas_doc_format?.value;
  return {
    id: page.id,
    title: page.title,
    status: page.status,
    authorId: page.authorId,
    url: `${page._links?.base ?? ''}${page._links?.webui ?? ''}`,
    text: adfToText(adf ? JSON.parse(adf) : null),
  };
}

async function ancestorIds(pageId) {
  const ids = [];
  let from = pageId;
  // Results run from the top down. A full page means there are more above the first entry.
  for (let i = 0; i < 10; i++) {
    const { results = [] } = await confluence(route`/wiki/api/v2/pages/${from}/ancestors?limit=250`);
    ids.push(...results.map((a) => a.id));
    if (results.length < 250) return ids;
    from = results[0].id;
  }
  throw new Error('Page tree is too deep to verify');
}

/**
 * View restrictions are inherited, so the page and every ancestor are checked.
 * @returns {Promise<'open'|'restricted'|'unverified'>} only 'open' pages may be captured
 */
export async function restrictionState(pageId) {
  try {
    const ids = [pageId, ...(await ancestorIds(pageId))];
    for (const id of ids) {
      const body = await confluence(
        route`/wiki/rest/api/content/${id}/restriction/byOperation/read?expand=restrictions.user,restrictions.group`,
      );
      if (hasReadRestriction(body)) return 'restricted';
    }
    return 'open';
  } catch (error) {
    if (isAuthNeeded(error)) throw error;
    console.warn('Could not verify page restrictions', error.message);
    return 'unverified';
  }
}
