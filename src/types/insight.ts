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
  // Code insight fields
  isCode?: boolean;        // true when the insight is a saved code snippet
  codeLanguage?: string;   // e.g. "javascript", "python", "sql", "" (unknown)
}

export type SaveMode = 'highlight' | 'bookmark' | 'both';
