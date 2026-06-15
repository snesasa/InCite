import Fuse from 'fuse.js';
import type { Insight } from '../types/insight';

const FUSE_OPTIONS = {
  keys: [
    { name: 'title', weight: 2 },
    { name: 'highlightText', weight: 2 },
    { name: 'collection', weight: 1 },
    { name: 'conversationTitle', weight: 1 },
    { name: 'previousParagraph', weight: 1 },
    { name: 'highlightedParagraph', weight: 1 },
    { name: 'nextParagraph', weight: 1 },
    { name: 'contextBefore', weight: 1 },
    { name: 'contextAfter', weight: 1 },
  ],
  threshold: 0.35,
  ignoreLocation: true,
};

export function searchInsights(insights: Insight[], query: string): Insight[] {
  if (!query.trim()) return insights;
  const fuse = new Fuse(insights, FUSE_OPTIONS);
  return fuse.search(query).map((result) => result.item);
}
