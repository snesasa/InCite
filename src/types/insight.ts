export interface Insight {
  id?: number;
  title: string;
  highlightText: string;
  contextSnippet: string;
  tags: string[];
  collection: string;
  conversationId: string;
  conversationTitle: string;
  messageId: string;
  createdAt: number;
  selectionId?: string;
  domPath?: string;
  startOffset?: number;
  endOffset?: number;
  pageUrl?: string;
}

export type SaveMode = 'highlight' | 'bookmark' | 'both';
