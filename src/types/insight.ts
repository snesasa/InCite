export interface Collection {
  id: string;
  name: string;
  createdAt: string;
}

export interface Insight {
  id?: string;
  title: string;
  highlightText: string;
  highlightHtml?: string;
  notes?: string;
  contextSnippet: string;
  collectionId: string;
  conversationId: string;
  conversationTitle: string;
  messageId: string;
  createdAt: string;
  pinned: boolean;
  selectionId?: string;
  domPath?: string;
  startOffset?: number;
  endOffset?: number;
  pageUrl?: string;
  contextBefore?: string;
  contextAfter?: string;
  previousParagraph?: string;
  highlightedParagraph?: string;
  nextParagraph?: string;
}

export type SaveMode = 'highlight' | 'bookmark' | 'both';
