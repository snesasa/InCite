// Helpers for reading ChatGPT's DOM structure to identify conversations,
// messages, and to re-locate saved highlights later.

export function getConversationId(): string {
  // ChatGPT URLs look like https://chatgpt.com/c/<uuid>
  const match = window.location.pathname.match(/\/c\/([a-zA-Z0-9-]+)/);
  return match ? match[1] : 'unsaved';
}

export function getConversationTitle(): string {
  return document.title.replace(/^ChatGPT - /, '').trim() || 'Untitled conversation';
}

// Each assistant/user turn in ChatGPT is rendered in an element with
// data-message-id and data-message-author-role attributes.
export function getMessageElementFromNode(node: Node | null): HTMLElement | null {
  let el: HTMLElement | null =
    node instanceof HTMLElement ? node : node?.parentElement ?? null;
  while (el && !el.hasAttribute('data-message-id')) {
    el = el.parentElement;
  }
  return el;
}

export function getMessageId(node: Node | null): string {
  const el = getMessageElementFromNode(node);
  return el?.getAttribute('data-message-id') ?? 'unknown';
}

// Grab a short snippet of text around the selection to help re-locate it
// later if exact text matching fails (DOM may have shifted slightly).
export function getContextSnippet(messageEl: HTMLElement | null, fallback: string): string {
  if (!messageEl) return fallback.slice(0, 200);
  const text = messageEl.textContent ?? '';
  return text.slice(0, 280).trim();
}

// Scroll to and glow the element containing the saved highlight text.
export function scrollToAndGlow(messageId: string, highlightText: string) {
  const messageEl = document.querySelector(
    `[data-message-id="${messageId}"]`
  ) as HTMLElement | null;

  if (!messageEl) {
    console.warn('InsightVault: could not find original message', messageId);
    return false;
  }

  messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

  // Apply a temporary glow to the whole message block as a visual anchor.
  messageEl.classList.add('insightvault-glow');
  setTimeout(() => {
    messageEl.classList.remove('insightvault-glow');
  }, 2400);

  void highlightText; // reserved for future fine-grained text-range highlighting
  return true;
}
