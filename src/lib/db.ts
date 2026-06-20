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

    // Version 2: adds isCode index for code snippet filtering
    this.version(2).stores({
      insights: 'id, collectionId, conversationId, createdAt, *tags, pinned, isCode',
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

function notifyChange() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ 'insightvault_db_write_time': Date.now() });
    }
  } catch (e) {
    // ignore
  }
}

// Insight Actions
export async function addInsight(insight: Insight): Promise<string> {
  if (!insight.id) {
    insight.id = `ins_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
  await db.insights.add(insight);
  notifyChange();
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
  notifyChange();
}

export async function updateInsight(
  id: string,
  changes: Partial<Insight>
): Promise<void> {
  await db.insights.update(id, changes);
  notifyChange();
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
  notifyChange();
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
    if (!insight.id) continue;

    let shouldHeal = false;

    // 1. Match by URL (if pageUrl has the convo ID)
    if (insight.pageUrl && newConversationId && newConversationId !== 'unsaved') {
      if (insight.pageUrl.includes(`/c/${newConversationId}`) || insight.pageUrl.includes(newConversationId)) {
        shouldHeal = true;
      }
    }

    // 2. Match by Title (case-insensitive, ignoring generic titles)
    if (!shouldHeal && insight.conversationTitle && conversationTitle) {
      const t1 = insight.conversationTitle.trim().toLowerCase();
      const t2 = conversationTitle.trim().toLowerCase();
      const isGeneric = (t: string) => 
        t === '' || 
        t === 'chatgpt' || 
        t === 'new chat' || 
        t === 'untitled conversation' || 
        t === 'unsaved';
        
      if (!isGeneric(t1) && !isGeneric(t2) && t1 === t2) {
        shouldHeal = true;
      }
    }

    if (shouldHeal) {
      await db.insights.update(insight.id, {
        conversationId: newConversationId,
        conversationTitle: conversationTitle || insight.conversationTitle
      });
      count++;
    }
  }
  if (count > 0) {
    notifyChange();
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
  const existing = await db.collections.toArray();
  const lowerName = name.trim().toLowerCase();
  if (existing.some(c => c.name.trim().toLowerCase() === lowerName)) {
    throw new Error(`Collection name "${name.trim()}" already exists`);
  }

  const newColl: Collection = {
    id: `coll_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    name: name.trim(),
    createdAt: new Date().toISOString()
  };
  await db.collections.add(newColl);
  notifyChange();
  return newColl;
}

export async function renameCollection(id: string, name: string): Promise<void> {
  const existing = await db.collections.toArray();
  const lowerName = name.trim().toLowerCase();
  if (existing.some(c => c.id !== id && c.name.trim().toLowerCase() === lowerName)) {
    throw new Error(`Collection name "${name.trim()}" already exists`);
  }
  await db.collections.update(id, { name: name.trim() });
  notifyChange();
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
  notifyChange();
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
  let parsed: any;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new Error('Invalid JSON format');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup file format');
  }

  const insights: any[] = parsed.insights ?? [];
  const collections: any[] = parsed.collections ?? [];

  if (!Array.isArray(insights) || !Array.isArray(collections)) {
    throw new Error('Invalid backup data structure');
  }

  // Validate collections
  for (const coll of collections) {
    if (!coll || typeof coll.id !== 'string' || typeof coll.name !== 'string') {
      throw new Error('Corrupted collection data in backup');
    }
  }

  // Validate insights
  for (const insight of insights) {
    if (
      !insight ||
      typeof insight.title !== 'string' ||
      typeof insight.highlightText !== 'string' ||
      typeof insight.collectionId !== 'string' ||
      typeof insight.conversationId !== 'string' ||
      typeof insight.messageId !== 'string'
    ) {
      throw new Error('Corrupted insight data in backup');
    }
  }

  // Import collections first
  const existingColls = await db.collections.toArray();
  for (const coll of collections) {
    const cleanColl: Collection = {
      id: coll.id,
      name: coll.name,
      createdAt: typeof coll.createdAt === 'string' ? coll.createdAt : new Date().toISOString()
    };
    if (!existingColls.some(c => c.id === cleanColl.id || c.name.toLowerCase() === cleanColl.name.toLowerCase())) {
      await db.collections.add(cleanColl);
    }
  }

  // Import insights
  let count = 0;
  const currentColls = await db.collections.toArray();
  for (const insight of insights) {
    const hasCollection = currentColls.some(c => c.id === insight.collectionId);
    
    const cleanInsight: Insight = {
      id: insight.id,
      title: insight.title.trim() || 'Untitled Insight',
      highlightText: insight.highlightText,
      notes: typeof insight.notes === 'string' ? insight.notes : '',
      contextSnippet: typeof insight.contextSnippet === 'string' ? insight.contextSnippet : '',
      collectionId: hasCollection ? insight.collectionId : 'my-insights',
      conversationId: insight.conversationId,
      conversationTitle: typeof insight.conversationTitle === 'string' ? insight.conversationTitle : 'Untitled conversation',
      messageId: insight.messageId,
      createdAt: typeof insight.createdAt === 'string' && !isNaN(Date.parse(insight.createdAt)) 
        ? insight.createdAt 
        : new Date().toISOString(),
      pinned: Boolean(insight.pinned),
      selectionId: insight.selectionId,
      domPath: insight.domPath,
      startOffset: insight.startOffset,
      endOffset: insight.endOffset,
      pageUrl: insight.pageUrl,
      contextBefore: typeof insight.contextBefore === 'string' ? insight.contextBefore : '',
      contextAfter: typeof insight.contextAfter === 'string' ? insight.contextAfter : '',
      previousParagraph: typeof insight.previousParagraph === 'string' ? insight.previousParagraph : '',
      highlightedParagraph: typeof insight.highlightedParagraph === 'string' ? insight.highlightedParagraph : '',
      nextParagraph: typeof insight.nextParagraph === 'string' ? insight.nextParagraph : '',
      highlightHtml: typeof insight.highlightHtml === 'string' ? insight.highlightHtml : '',
      // Code fields (optional — undefined for pre-existing records)
      isCode: typeof insight.isCode === 'boolean' ? insight.isCode : undefined,
      codeLanguage: typeof insight.codeLanguage === 'string' ? insight.codeLanguage : undefined,
    };

    if (cleanInsight.id) {
      const existing = await db.insights.get(cleanInsight.id);
      if (existing) {
        cleanInsight.id = `ins_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      }
    } else {
      cleanInsight.id = `ins_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    }

    await db.insights.add(cleanInsight);
    count++;
  }
  if (count > 0) {
    notifyChange();
  }
  return count;
}

export async function healDatabase(): Promise<void> {
  try {
    // 1. Ensure default collection exists
    const defaultColl = await db.collections.get('my-insights');
    if (!defaultColl) {
      await db.collections.add({
        id: 'my-insights',
        name: 'My Insights',
        createdAt: new Date().toISOString()
      });
    }

    const collections = await db.collections.toArray();
    const collectionIds = new Set(collections.map(c => c.id));
    const insights = await db.insights.toArray();

    for (const insight of insights) {
      if (!insight.id) continue;

      let needsUpdate = false;
      const updates: Partial<Insight> = {};

      // Check for broken collection reference
      if (!collectionIds.has(insight.collectionId)) {
        updates.collectionId = 'my-insights';
        needsUpdate = true;
      }

      // Check for missing conversation reference
      if (!insight.conversationId) {
        updates.conversationId = 'unsaved';
        needsUpdate = true;
      }

      if (!insight.conversationTitle) {
        updates.conversationTitle = 'Untitled conversation';
        needsUpdate = true;
      }

      // Check for invalid timestamps
      if (!insight.createdAt || isNaN(Date.parse(insight.createdAt))) {
        updates.createdAt = new Date().toISOString();
        needsUpdate = true;
      }

      if (needsUpdate) {
        await db.insights.update(insight.id, updates);
        console.log(`[InsightVault] Healed database record for insight ${insight.id}`);
      }
    }
  } catch (err) {
    console.error('[InsightVault] Database healing failed:', err);
  }
}
