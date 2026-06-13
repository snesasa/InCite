import Dexie, { type Table } from 'dexie';
import type { Insight } from '../types/insight';

class InsightVaultDB extends Dexie {
  insights!: Table<Insight, number>;

  constructor() {
    super('InsightVaultDB');
    this.version(1).stores({
      insights: '++id, collection, conversationId, createdAt, *tags',
    });
  }
}

export const db = new InsightVaultDB();

export async function addInsight(insight: Insight): Promise<number> {
  return db.insights.add(insight);
}

export async function getAllInsights(): Promise<Insight[]> {
  return db.insights.orderBy('createdAt').reverse().toArray();
}

export async function getInsightsByCollection(
  collection: string
): Promise<Insight[]> {
  if (collection === 'All') return getAllInsights();
  return db.insights
    .where('collection')
    .equals(collection)
    .reverse()
    .sortBy('createdAt');
}

export async function getInsightsByConversation(
  conversationId: string
): Promise<Insight[]> {
  return db.insights
    .where('conversationId')
    .equals(conversationId)
    .toArray();
}

export async function getCollections(): Promise<string[]> {
  const all = await db.insights.toArray();
  const set = new Set(all.map((i) => i.collection).filter(Boolean));
  return Array.from(set).sort();
}

export async function deleteInsight(id: number): Promise<void> {
  await db.insights.delete(id);
}

export async function updateInsight(
  id: number,
  changes: Partial<Insight>
): Promise<void> {
  await db.insights.update(id, changes);
}

export async function exportVault(): Promise<string> {
  const all = await db.insights.toArray();
  return JSON.stringify(
    { version: 1, exportedAt: Date.now(), insights: all },
    null,
    2
  );
}

export async function importVault(json: string): Promise<number> {
  const parsed = JSON.parse(json);
  const insights: Insight[] = parsed.insights ?? [];
  let count = 0;
  for (const insight of insights) {
    const { id, ...rest } = insight;
    void id;
    await db.insights.add(rest as Insight);
    count++;
  }
  return count;
}
