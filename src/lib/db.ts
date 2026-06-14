import Dexie, { type Table } from 'dexie';
import type { Insight, Collection } from '../types/insight';

class InsightVaultDB extends Dexie {
  insights!: Table<Insight, string>;
  collections!: Table<Collection, string>;

  constructor() {
    super('InsightVaultV2');
    
    this.version(1).stores({
      insights: 'id, collectionId, conversationId, createdAt, *tags, pinned',
      collections: 'id, name, createdAt',
    });
  }
}

export const db = new InsightVaultDB();

async function migrateFromV1() {
  const oldDbExists = await Dexie.exists('InsightVaultDB');
  if (oldDbExists) {
    try {
      console.log('[InsightVault] Migrating data from old database...');
      const oldDb = new Dexie('InsightVaultDB');
      oldDb.version(1).stores({
        insights: '++id, collection, conversationId, createdAt, *tags',
      });
      await oldDb.open();
      
      const oldInsights = await oldDb.table('insights').toArray();
      const defaultCollectionId = 'my-insights';
      
      await db.open();
      
      for (const insight of oldInsights) {
        const newInsight: Insight = {
          id: insight.id ? String(insight.id) : `ins_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          title: insight.title || insight.highlightText.slice(0, 60) + '…',
          highlightText: insight.highlightText,
          contextSnippet: insight.contextSnippet || '',
          collectionId: defaultCollectionId,
          conversationId: insight.conversationId || 'unsaved',
          conversationTitle: insight.conversationTitle || 'Untitled conversation',
          messageId: insight.messageId || 'unknown',
          createdAt: typeof insight.createdAt === 'number' 
            ? new Date(insight.createdAt).toISOString() 
            : (insight.createdAt || new Date().toISOString()),
          pinned: false,
          selectionId: insight.selectionId,
          domPath: insight.domPath,
          startOffset: insight.startOffset,
          endOffset: insight.endOffset,
          pageUrl: insight.pageUrl
        };
        await db.insights.add(newInsight).catch(() => {});
      }
      
      await oldDb.close();
      await Dexie.delete('InsightVaultDB');
      console.log('[InsightVault] Migration from old database completed successfully.');
    } catch (err) {
      console.error('[InsightVault] Migration failed:', err);
    }
  }
}

migrateFromV1().catch(() => {});

// Insight Actions
export async function addInsight(insight: Insight): Promise<string> {
  if (!insight.id) {
    insight.id = `ins_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
  await db.insights.add(insight);
  return insight.id;
}

export async function getAllInsights(): Promise<Insight[]> {
  return db.insights.orderBy('createdAt').reverse().toArray();
}

export async function getInsightsByCollection(
  collectionId: string
): Promise<Insight[]> {
  return db.insights
    .where('collectionId')
    .equals(collectionId)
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

export async function deleteInsight(id: string): Promise<void> {
  await db.insights.delete(id);
}

export async function updateInsight(
  id: string,
  changes: Partial<Insight>
): Promise<void> {
  await db.insights.update(id, changes);
}

export async function updateUnsavedConversationId(
  ids: string[],
  newConversationId: string,
  newConversationTitle: string
): Promise<void> {
  for (const id of ids) {
    await db.insights.update(id, {
      conversationId: newConversationId,
      conversationTitle: newConversationTitle
    });
  }
}

export async function healUnsavedInsightsByTitle(
  newConversationId: string,
  conversationTitle: string
): Promise<number> {
  const unsaved = await db.insights
    .where('conversationId')
    .equals('unsaved')
    .toArray();
    
  let count = 0;
  for (const insight of unsaved) {
    if (insight.id && insight.conversationTitle === conversationTitle) {
      await db.insights.update(insight.id, {
        conversationId: newConversationId
      });
      count++;
    }
  }
  return count;
}

// Collection Actions
export async function getCollections(): Promise<Collection[]> {
  const list = await db.collections.toArray();
  if (list.length === 0) {
    const defaultColl: Collection = {
      id: 'my-insights',
      name: 'My Insights',
      createdAt: new Date().toISOString(),
    };
    await db.collections.add(defaultColl);
    return [defaultColl];
  }
  return list;
}

export async function createCollection(name: string): Promise<Collection> {
  const newColl: Collection = {
    id: `coll_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    name,
    createdAt: new Date().toISOString()
  };
  await db.collections.add(newColl);
  return newColl;
}

export async function renameCollection(id: string, name: string): Promise<void> {
  await db.collections.update(id, { name });
}

export async function deleteCollection(id: string): Promise<void> {
  if (id === 'my-insights') return;

  // Delete all insights belonging to this collection
  const insightsToDelete = await db.insights.where('collectionId').equals(id).toArray();
  for (const insight of insightsToDelete) {
    if (insight.id) {
      await db.insights.delete(insight.id);
    }
  }

  await db.collections.delete(id);
}

// Export / Import Actions
export async function exportVault(): Promise<string> {
  const insights = await db.insights.toArray();
  const collections = await db.collections.toArray();
  return JSON.stringify(
    { version: 2, exportedAt: Date.now(), insights, collections },
    null,
    2
  );
}

export async function importVault(json: string): Promise<number> {
  const parsed = JSON.parse(json);
  const insights: Insight[] = parsed.insights ?? [];
  const collections: Collection[] = parsed.collections ?? [];

  // Import collections first
  const existingColls = await db.collections.toArray();
  for (const coll of collections) {
    if (!existingColls.some(c => c.id === coll.id || c.name.toLowerCase() === coll.name.toLowerCase())) {
      await db.collections.add(coll);
    }
  }

  // Import insights
  let count = 0;
  const currentColls = await db.collections.toArray();
  for (const insight of insights) {
    const hasCollection = currentColls.some(c => c.id === insight.collectionId);
    const cleanInsight: Insight = {
      ...insight,
      collectionId: hasCollection ? insight.collectionId : 'my-insights'
    };

    if (insight.id) {
      const existing = await db.insights.get(insight.id);
      if (existing) {
        cleanInsight.id = `ins_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      }
    }

    await db.insights.add(cleanInsight);
    count++;
  }
  return count;
}
