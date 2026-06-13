import {
  getConversationId,
  getConversationTitle,
  getMessageElementFromNode,
  getMessageId,
  getContextSnippet,
} from '../lib/chatgpt-dom';
import type { SaveMode } from '../types/insight';
import type { Insight } from '../types/insight';
import './content.css';

console.log('[InsightVault] Content script loaded');

// Helper to check if the extension context is still active/valid
function isContextValid(): boolean {
  return typeof chrome !== 'undefined' && chrome.runtime !== undefined && chrome.storage !== undefined;
}

// Helper to send messages to background script
async function saveInsightViaBackground(insight: Insight): Promise<number> {
  if (!isContextValid()) {
    throw new Error('Extension context invalidated. Please refresh the page.');
  }
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      { type: 'INSIGHTVAULT_SAVE_INSIGHT', insight },
      (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response?.error) {
          reject(new Error(response.error));
        } else {
          resolve(response?.id || 0);
        }
      }
    );
  });
}

interface LocalHighlight {
  id: string;
  text: string;
  url: string;
  timestamp: number;
  domPath: string;
  startOffset: number;
  endOffset: number;
  messageId: string;
}

async function getLocalHighlights(conversationId: string): Promise<LocalHighlight[]> {
  if (!isContextValid()) {
    console.warn('[InsightVault] Extension context is invalid. Please refresh the page.');
    return [];
  }
  return new Promise<LocalHighlight[]>((resolve) => {
    const key = `insightvault_local_highlights_${conversationId}`;
    chrome.storage.local.get([key], (res) => {
      resolve((res[key] as LocalHighlight[]) || []);
    });
  });
}

async function saveLocalHighlight(conversationId: string, highlight: LocalHighlight): Promise<void> {
  if (!isContextValid()) {
    throw new Error('Extension context invalidated. Please refresh the page.');
  }
  const existing = await getLocalHighlights(conversationId);
  if (existing.some(h => h.id === highlight.id)) return;
  existing.push(highlight);
  const key = `insightvault_local_highlights_${conversationId}`;
  return new Promise((resolve) => {
    chrome.storage.local.set({ [key]: existing }, () => resolve());
  });
}

// Helper to calculate DOM path relative to message element
function getRelativeDOMPath(node: Node, parent: HTMLElement): string {
  const path: number[] = [];
  let current: Node | null = node;
  while (current && current !== parent) {
    const pNode: Node | null = current.parentNode;
    if (!pNode) break;
    const index = Array.from(pNode.childNodes).indexOf(current as ChildNode);
    path.unshift(index);
    current = pNode;
  }
  return path.join('/');
}

// Helper to retrieve DOM node from relative path
function getNodeFromRelativeDOMPath(parent: HTMLElement, pathStr: string): Node | null {
  if (!pathStr) return parent;
  const indices = pathStr.split('/').map(Number);
  let current: Node = parent;
  for (const index of indices) {
    if (index < 0 || index >= current.childNodes.length) {
      return null;
    }
    current = current.childNodes[index];
  }
  return current;
}

// Range serialization
function serializeRange(range: Range, messageEl: HTMLElement) {
  const startPath = getRelativeDOMPath(range.startContainer, messageEl);
  const endPath = getRelativeDOMPath(range.endContainer, messageEl);
  return {
    domPath: JSON.stringify({ startPath, endPath }),
    startOffset: range.startOffset,
    endOffset: range.endOffset,
  };
}

// Range deserialization
function deserializeRange(messageEl: HTMLElement, domPath: string, startOffset: number, endOffset: number): Range | null {
  try {
    const { startPath, endPath } = JSON.parse(domPath);
    const startContainer = getNodeFromRelativeDOMPath(messageEl, startPath);
    const endContainer = getNodeFromRelativeDOMPath(messageEl, endPath);
    if (!startContainer || !endContainer) return null;
    
    const range = document.createRange();
    range.setStart(startContainer, startOffset);
    range.setEnd(endContainer, endOffset);
    return range;
  } catch (e) {
    console.error('[InsightVault] Failed to deserialize range:', e);
    return null;
  }
}

// Fallback search to find a text range within an element
function findTextRange(root: HTMLElement, searchText: string): Range | null {
  const normalizedSearch = searchText.replace(/\s+/g, ' ').trim();
  if (!normalizedSearch) return null;

  const textNodes: { node: Text; start: number; end: number }[] = [];
  let currentOffset = 0;
  
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.nodeValue || '';
    if (text.length > 0) {
      textNodes.push({
        node: node as Text,
        start: currentOffset,
        end: currentOffset + text.length,
      });
      currentOffset += text.length;
    }
  }

  const fullText = textNodes.map(tn => tn.node.nodeValue).join('');
  const normalizedFullText = fullText.replace(/\s+/g, ' ');

  const index = normalizedFullText.indexOf(normalizedSearch);
  if (index === -1) {
    const directIndex = fullText.indexOf(searchText);
    if (directIndex === -1) return null;
    return createRangeFromOffsets(textNodes, directIndex, directIndex + searchText.length);
  }

  let rawStart = -1;
  let rawEnd = -1;
  let normIdx = 0;
  let rawIdx = 0;

  while (rawIdx < fullText.length) {
    const isRawSpace = /\s/.test(fullText[rawIdx]);
    const isNormSpace = normIdx < normalizedFullText.length && /\s/.test(normalizedFullText[normIdx]);

    if (normIdx === index) {
      rawStart = rawIdx;
    }
    if (normIdx === index + normalizedSearch.length) {
      rawEnd = rawIdx;
      break;
    }

    if (isRawSpace) {
      rawIdx++;
      if (isNormSpace) {
        normIdx++;
      }
    } else {
      if (fullText[rawIdx] === normalizedFullText[normIdx]) {
        rawIdx++;
        normIdx++;
      } else {
        rawIdx++;
      }
    }
  }

  if (rawStart !== -1 && rawEnd !== -1) {
    return createRangeFromOffsets(textNodes, rawStart, rawEnd);
  }

  return null;
}

function createRangeFromOffsets(
  textNodes: { node: Text; start: number; end: number }[],
  startOffset: number,
  endOffset: number
): Range | null {
  let startNode: Text | null = null;
  let startNodeOffset = 0;
  let endNode: Text | null = null;
  let endNodeOffset = 0;

  for (const tn of textNodes) {
    if (startOffset >= tn.start && startOffset <= tn.end) {
      startNode = tn.node;
      startNodeOffset = startOffset - tn.start;
    }
    if (endOffset >= tn.start && endOffset <= tn.end) {
      endNode = tn.node;
      endNodeOffset = endOffset - tn.start;
      break;
    }
  }

  if (startNode && endNode) {
    const range = document.createRange();
    range.setStart(startNode, startNodeOffset);
    range.setEnd(endNode, endNodeOffset);
    return range;
  }
  return null;
}

// Helper to highlight a DOM range using spans
function highlightRange(range: Range, selectionId: string, isTemporaryGlow = false): HTMLSpanElement[] {
  const startContainer = range.startContainer;
  const endContainer = range.endContainer;
  const textNodes: Text[] = [];
  
  function collectTextNodes(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      textNodes.push(node as Text);
    } else {
      for (let i = 0; i < node.childNodes.length; i++) {
        collectTextNodes(node.childNodes[i]);
      }
    }
  }

  const commonAncestor = range.commonAncestorContainer;
  collectTextNodes(commonAncestor);

  const selectedTextNodes: Text[] = [];
  let foundStart = false;
  for (const node of textNodes) {
    if (node === startContainer) {
      foundStart = true;
    }
    if (foundStart) {
      selectedTextNodes.push(node);
    }
    if (node === endContainer) {
      break;
    }
  }

  const spans: HTMLSpanElement[] = [];

  for (let i = 0; i < selectedTextNodes.length; i++) {
    const node = selectedTextNodes[i];
    const text = node.nodeValue || '';
    
    let startIdx = 0;
    let endIdx = text.length;

    if (node === startContainer) {
      startIdx = range.startOffset;
    }
    if (node === endContainer) {
      endIdx = range.endOffset;
    }

    if (startIdx === endIdx) continue;

    const beforeText = text.substring(0, startIdx);
    const selectedText = text.substring(startIdx, endIdx);
    const afterText = text.substring(endIdx);

    const span = document.createElement('span');
    span.className = isTemporaryGlow ? 'insightvault-temp-glow' : 'insightvault-highlight';
    span.setAttribute('data-selection-id', selectionId);
    span.textContent = selectedText;

    const parent = node.parentNode;
    if (parent) {
      if (afterText) {
        const afterNode = document.createTextNode(afterText);
        parent.insertBefore(afterNode, node.nextSibling);
      }
      parent.insertBefore(span, node.nextSibling);
      if (beforeText) {
        node.nodeValue = beforeText;
      } else {
        parent.removeChild(node);
      }
      spans.push(span);
    }
  }

  return spans;
}

// Helper to remove temporary glow spans
function removeTemporaryGlows(selectionId: string) {
  const spans = document.querySelectorAll(`span.insightvault-temp-glow[data-selection-id="${selectionId}"]`);
  spans.forEach(span => {
    const parent = span.parentNode;
    if (parent) {
      const textNode = document.createTextNode(span.textContent || '');
      parent.replaceChild(textNode, span);
      parent.normalize();
    }
  });
}

// Premium Toast Notification helper
function showToast(message: string, duration = 3000) {
  let toastContainer = document.getElementById('insightvault-toast-container') as HTMLDivElement | null;
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'insightvault-toast-container';
    toastContainer.className = 'insightvault-toast-container';
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement('div');
  toast.className = 'insightvault-toast';
  toast.textContent = message;
  toastContainer.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('insightvault-toast-show');
  });

  setTimeout(() => {
    toast.classList.remove('insightvault-toast-show');
    toast.classList.add('insightvault-toast-hide');
    toast.addEventListener('transitionend', () => {
      toast.remove();
    });
  }, duration);
}

// Vanilla JS Selection Menu
class SelectionMenu {
  private menuElement: HTMLDivElement | null = null;
  private position: { top: number; left: number } | null = null;
  private selectedText = '';
  private conversationId = '';
  private messageId = 'unknown';
  private isLoading = false;
  private previousSelectedText = '';
  private updateTimeout: ReturnType<typeof setTimeout> | null = null;
  private lastGlowedSpans: HTMLSpanElement[] = [];
  private isGlowing = false;
  private bookmarkedInsights: Insight[] = [];
  private localHighlights: LocalHighlight[] = [];
  private currentRange: Range | null = null;
  private mutationObserver: MutationObserver | null = null;
  private lastUrl = '';

  constructor() {
    this.lastUrl = window.location.href;
    this.setupSelectionListener();
    this.setupMessageListener();
    this.setupMutationObserver();
    this.setupClickOutsideListener();
    this.loadConversationState();
  }

  private setupSelectionListener() {
    console.log('[InsightVault] Setting up selection listener');
    document.addEventListener('selectionchange', () => {
      this.handleSelectionChange();
    });
  }

  private setupClickOutsideListener() {
    document.addEventListener('mousedown', (e) => {
      if (!this.menuElement || this.menuElement.style.display === 'none') return;
      const target = e.target as HTMLElement;
      if (!this.menuElement.contains(target)) {
        this.hide();
        window.getSelection()?.removeAllRanges();
      }
    });
  }

  private setupMutationObserver() {
    this.mutationObserver = new MutationObserver(() => {
      if (window.location.href !== this.lastUrl) {
        this.lastUrl = window.location.href;
        this.loadConversationState();
      } else {
        this.applyAllStoredHighlightsToDOM();
      }
    });

    this.mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  private clearAllHighlightsFromDOM() {
    const highlights = document.querySelectorAll('span.insightvault-highlight');
    highlights.forEach(span => {
      const parent = span.parentNode;
      if (parent) {
        const textNode = document.createTextNode(span.textContent || '');
        parent.replaceChild(textNode, span);
        parent.normalize();
      }
    });
  }

  private async loadConversationState() {
    const convoId = getConversationId();
    if (!convoId || convoId === 'unsaved') {
      this.bookmarkedInsights = [];
      this.localHighlights = [];
      this.clearAllHighlightsFromDOM();
      return;
    }
    
    this.conversationId = convoId;

    // Clear existing DOM highlights before reloading to keep synced
    this.clearAllHighlightsFromDOM();

    if (!isContextValid()) {
      console.warn('[InsightVault] Extension context is invalid. Please refresh the page.');
      return;
    }

    // Load bookmarks from IndexedDB (via background)
    try {
      const response = await new Promise<any>((resolve, reject) => {
        chrome.runtime.sendMessage({
          type: 'INSIGHTVAULT_GET_CONVERSATION_INSIGHTS',
          conversationId: convoId
        }, (res) => {
          if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
          else resolve(res);
        });
      });
      if (response && response.ok) {
        this.bookmarkedInsights = response.insights || [];
      }
    } catch (e) {
      console.error('[InsightVault] Failed to load conversation insights:', e);
    }

    // Load local highlights
    this.localHighlights = await getLocalHighlights(convoId);

    // Apply highlights to DOM
    this.applyAllStoredHighlightsToDOM();
  }

  private applyAllStoredHighlightsToDOM() {
    if (this.isGlowing) return;

    const allStored = [
      ...this.bookmarkedInsights.filter(i => i.selectionId && i.domPath).map(i => ({
        id: i.selectionId!,
        text: i.highlightText,
        domPath: i.domPath!,
        startOffset: i.startOffset!,
        endOffset: i.endOffset!,
        messageId: i.messageId,
      })),
      ...this.localHighlights
    ];

    for (const h of allStored) {
      const existingSpans = document.querySelectorAll(`span.insightvault-highlight[data-selection-id="${h.id}"]`);
      if (existingSpans.length > 0) continue;

      const messageEl = document.querySelector(`[data-message-id="${h.messageId}"]`) as HTMLElement | null;
      if (!messageEl) continue;

      let range = deserializeRange(messageEl, h.domPath, h.startOffset, h.endOffset);
      if (!range || range.toString().trim() !== h.text.trim()) {
        range = findTextRange(messageEl, h.text);
      }

      if (range) {
        highlightRange(range, h.id);
      }
    }
  }

  private handleSelectionChange() {
    if (this.isGlowing) return;

    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? '';

    if (!text || !selection || selection.rangeCount === 0) {
      if (this.previousSelectedText) {
        this.hide();
        this.previousSelectedText = '';
      }
      return;
    }

    if (text === this.previousSelectedText) {
      return;
    }

    this.previousSelectedText = text;

    if (this.updateTimeout) {
      clearTimeout(this.updateTimeout);
    }

    this.updateTimeout = setTimeout(() => {
      this.updateMenuForSelection();
    }, 50);
  }

  private updateMenuForSelection() {
    if (this.isGlowing) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    const anchorEl = range.commonAncestorContainer;
    if (
      anchorEl instanceof HTMLElement &&
      anchorEl.closest('#insightvault-root, #insightvault-toast-container, .insightvault-menu')
    ) {
      return;
    }

    const messageEl = getMessageElementFromNode(range.commonAncestorContainer);
    if (!messageEl) {
      return;
    }

    this.selectedText = this.previousSelectedText;
    this.conversationId = getConversationId();
    this.messageId = getMessageId(range.commonAncestorContainer);
    this.currentRange = range.cloneRange();

    // Prevent re-prompting if this selection text inside the message is already bookmarked
    const isAlreadyBookmarked = this.bookmarkedInsights.some(
      (insight) =>
        insight.messageId === this.messageId &&
        insight.highlightText.trim() === this.selectedText.trim()
    );

    if (isAlreadyBookmarked) {
      this.hide();
      return;
    }

    this.position = {
      top: Math.max(10, rect.top + window.scrollY - 60),
      left: Math.max(10, rect.left + window.scrollX - 50),
    };

    this.show();
  }

  private show() {
    if (!this.menuElement) {
      this.menuElement = document.createElement('div');
      this.menuElement.id = 'insightvault-menu';
      this.menuElement.className = 'insightvault-menu';
      document.body.appendChild(this.menuElement);

      this.menuElement.innerHTML = `
        <button class="insightvault-menu-btn" data-mode="highlight" title="Save highlight">
          <span class="insightvault-icon">✎</span>
          Highlight
        </button>
        <button class="insightvault-menu-btn" data-mode="bookmark" title="Create bookmark">
          <span class="insightvault-icon">🔖</span>
          Bookmark
        </button>
        <button class="insightvault-menu-btn insightvault-menu-primary" data-mode="both" title="Save both to vault">
          <span class="insightvault-icon">✓</span>
          Save both
        </button>
      `;

      this.menuElement.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const mode = (btn as HTMLElement).getAttribute('data-mode') as SaveMode;
          await this.handleSave(mode);
        });
      });
    }

    if (this.position) {
      this.menuElement.style.top = `${this.position.top}px`;
      this.menuElement.style.left = `${this.position.left}px`;
    }

    this.menuElement.style.display = 'flex';
  }

  private hide() {
    if (this.menuElement) {
      this.menuElement.style.display = 'none';
    }
    this.position = null;
  }

  private async handleSave(mode: SaveMode) {
    if (!this.selectedText || !this.currentRange || this.isLoading) return;

    if (!isContextValid()) {
      showToast('⚠️ Extension updated/reloaded. Please refresh the page to save.');
      this.hide();
      return;
    }

    this.isLoading = true;

    const messageEl = getMessageElementFromNode(this.currentRange.commonAncestorContainer);
    if (!messageEl) {
      showToast('❌ Error: Message container not found');
      this.isLoading = false;
      this.hide();
      return;
    }

    const uniqueSelectionId = `sel_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const pageUrl = window.location.href;
    const timestamp = Date.now();

    const { domPath, startOffset, endOffset } = serializeRange(this.currentRange, messageEl);

    const selectionObj = {
      id: uniqueSelectionId,
      text: this.selectedText,
      url: pageUrl,
      timestamp,
      domPath,
      startOffset,
      endOffset,
      messageId: this.messageId
    };

    try {
      if (mode === 'highlight' || mode === 'both') {
        highlightRange(this.currentRange, uniqueSelectionId);
        await saveLocalHighlight(this.conversationId, selectionObj);
        this.localHighlights.push(selectionObj);
      }

      if (mode === 'bookmark' || mode === 'both') {
        const title =
          this.selectedText.length > 60
            ? this.selectedText.slice(0, 60) + '…'
            : this.selectedText;

        const newInsight: Insight = {
          title,
          highlightText: this.selectedText,
          contextSnippet: getContextSnippet(messageEl, this.selectedText),
          tags: [],
          collection: 'Uncategorized',
          conversationId: this.conversationId,
          conversationTitle: getConversationTitle(),
          messageId: this.messageId,
          createdAt: timestamp,
          selectionId: uniqueSelectionId,
          domPath,
          startOffset,
          endOffset,
          pageUrl,
        };

        const insightId = await saveInsightViaBackground(newInsight);

        chrome.runtime.sendMessage({
          type: 'INSIGHTVAULT_INSIGHT_SAVED',
          insightId,
        }).catch(() => {});

        newInsight.id = insightId;
        this.bookmarkedInsights.push(newInsight);
      }

      this.hide();
      window.getSelection()?.removeAllRanges();

      const toastMsg =
        mode === 'highlight'
          ? '✨ Highlight added'
          : mode === 'bookmark'
          ? '🔖 Bookmark saved'
          : '💾 Saved to vault';
      showToast(toastMsg);

    } catch (error) {
      console.error('[InsightVault] Failed to save:', error);
      showToast('❌ Error saving');
    } finally {
      this.isLoading = false;
    }
  }

  private setupMessageListener() {
    chrome.runtime.onMessage.addListener((message) => {
      console.log('[InsightVault] Message received:', message);
      if (message?.type === 'INSIGHTVAULT_SCROLL_TO_MESSAGE') {
        this.scrollToAndGlowSelection(message);
      } else if (message?.type === 'INSIGHTVAULT_HIGHLIGHTS_RELOAD') {
        this.loadConversationState();
      }
    });
  }

  private async scrollToAndGlowSelection(message: any) {
    const { messageId, highlightText, selectionId, domPath, startOffset, endOffset } = message;

    this.isGlowing = true;

    if (this.lastGlowedSpans.length > 0) {
      this.lastGlowedSpans.forEach(span => span.classList.remove('insightvault-glow-active'));
    }

    const messageEl = document.querySelector(`[data-message-id="${messageId}"]`) as HTMLElement | null;
    if (!messageEl) {
      console.warn('[InsightVault] Could not find message element:', messageId);
      this.isGlowing = false;
      return;
    }

    messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

    let spansToGlow: HTMLSpanElement[] = [];

    if (selectionId) {
      const existing = messageEl.querySelectorAll(`span[data-selection-id="${selectionId}"]`);
      if (existing.length > 0) {
        spansToGlow = Array.from(existing) as HTMLSpanElement[];
      }
    }

    if (spansToGlow.length === 0 && domPath && startOffset !== undefined && endOffset !== undefined) {
      let range = deserializeRange(messageEl, domPath, startOffset, endOffset);
      if (!range || range.toString().trim() !== highlightText.trim()) {
        range = findTextRange(messageEl, highlightText);
      }

      if (range) {
        spansToGlow = highlightRange(range, selectionId || 'temp_glow', true);
      }
    }

    if (spansToGlow.length === 0) {
      const range = findTextRange(messageEl, highlightText);
      if (range) {
        spansToGlow = highlightRange(range, selectionId || 'temp_glow', true);
      }
    }

    if (spansToGlow.length > 0) {
      spansToGlow[0].scrollIntoView({ behavior: 'smooth', block: 'center' });

      // Trigger active glow
      spansToGlow.forEach(span => span.classList.add('insightvault-glow-active'));
      this.lastGlowedSpans = spansToGlow;

      setTimeout(() => {
        spansToGlow.forEach(span => span.classList.remove('insightvault-glow-active'));
        if (spansToGlow.some(span => span.classList.contains('insightvault-temp-glow'))) {
          removeTemporaryGlows(selectionId || 'temp_glow');
        }
        this.isGlowing = false;
      }, 2400);
    } else {
      messageEl.classList.add('insightvault-glow-active');
      setTimeout(() => {
        messageEl.classList.remove('insightvault-glow-active');
        this.isGlowing = false;
      }, 2400);
    }
  }
}

function mount() {
  console.log('[InsightVault] Attempting to mount');

  if (document.getElementById('insightvault-root')) {
    console.log('[InsightVault] Already mounted, skipping');
    return;
  }

  try {
    const root = document.createElement('div');
    root.id = 'insightvault-root';
    root.style.display = 'none';
    document.body.appendChild(root);

    new SelectionMenu();
    console.log('[InsightVault] SelectionMenu initialized successfully');
  } catch (error) {
    console.error('[InsightVault] Failed to mount:', error);
  }
}

mount();

document.addEventListener('DOMContentLoaded', () => {
  if (!document.getElementById('insightvault-root')) {
    mount();
  }
});
