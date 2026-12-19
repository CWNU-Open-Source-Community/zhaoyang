import { validateNoticeItem } from './useNotices.js';

export function bookmarkIds(raw) {
  return Array.isArray(raw) ? [...new Set(raw.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 500))] : [];
}

// Persist only validated fields. An invalid old record is removable by ID but
// never becomes a link. The current feed wins if a bookmarked notice returns.
export function bookmarkDetails(ids, stored, live = []) {
  const wanted = new Set(ids);
  const records = new Map();
  for (const raw of [...(Array.isArray(stored) ? stored : []), ...live]) {
    if (!wanted.has(raw?.id)) continue;
    try {
      const item = validateNoticeItem(raw);
      records.set(item.id, item);
    } catch { /* Leave this old ID recoverable from a future feed. */ }
  }
  return ids.map(id => records.get(id)).filter(Boolean);
}
