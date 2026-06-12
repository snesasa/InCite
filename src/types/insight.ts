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
}

export type SaveMode = 'highlight' | 'bookmark' | 'both';
