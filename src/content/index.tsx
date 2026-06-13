import {
  getConversationId,
  getConversationTitle,
  getMessageElementFromNode,
  getMessageId,
} from '../lib/chatgpt-dom';
import type { SaveMode } from '../types/insight';
import type { Insight } from '../types/insight';
import './content.css';

console.log('[InsightVault] Content script loaded');

// Helper to send messages to background script
async function saveInsightViaBackground(insight: Insight): Promise<number> {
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

// Vanilla JS Selection Menu (no React needed for content script)
class SelectionMenu {
  private menuElement: HTMLDivElement | null = null;
  private position: { top: number; left: number } | null = null;
  private selectedText = '';
  private conversationId = '';
  private messageId = 'unknown';
  private isLoading = false;
  private previousSelectedText = ''; // Track previous selection to avoid flickering
  private updateTimeout: ReturnType<typeof setTimeout> | null = null; // Debounce updates
  private listenersAttached = false; // Track if listeners are already set up
  private lastGlowedElement: HTMLElement | null = null; // Track currently glowing element

  constructor() {
    this.setupSelectionListener();
    this.setupMessageListener();
  }

  private setupSelectionListener() {
    console.log('[InsightVault] Setting up selection listener');
    document.addEventListener('selectionchange', () => {
      this.handleSelectionChange();
    });
  }

  private handleSelectionChange() {
    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? '';

    // If no text or selection changed to empty, hide menu
    if (!text || !selection || selection.rangeCount === 0) {
      // Only hide if we had something before
      if (this.previousSelectedText) {
        this.hide();
        this.previousSelectedText = '';
      }
      return;
    }

    // OPTIMIZATION: If the selected text is identical to before, don't update
    // This prevents flickering when user adjusts selection slightly
    if (text === this.previousSelectedText) {
      return;
    }

    console.log('[InsightVault] Selection changed:', text.slice(0, 50));
    this.previousSelectedText = text;

    // Debounce rapid updates to prevent excessive rendering
    if (this.updateTimeout) {
      clearTimeout(this.updateTimeout);
    }

    this.updateTimeout = setTimeout(() => {
      this.updateMenuForSelection();
    }, 50); // Wait 50ms for selection to stabilize
  }

  private updateMenuForSelection() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    // Ignore selections inside our own UI
    const anchorEl = range.commonAncestorContainer;
    if (
      anchorEl instanceof HTMLElement &&
      anchorEl.closest('#insightvault-root')
    ) {
      console.log('[InsightVault] Selection is within InsightVault UI, ignoring');
      return;
    }

    const messageEl = getMessageElementFromNode(range.commonAncestorContainer);
    if (!messageEl) {
      console.warn('[InsightVault] Could not find message element');
    }

    this.selectedText = this.previousSelectedText;
    this.conversationId = getConversationId();
    this.messageId = getMessageId(range.commonAncestorContainer);

    // Position menu above the selection with better spacing
    this.position = {
      top: Math.max(10, rect.top + window.scrollY - 60), // Ensure menu stays visible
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

      // Create buttons only once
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

      // Attach event listeners ONCE, not on every show()
      if (!this.listenersAttached) {
        this.menuElement.querySelectorAll('button').forEach((btn) => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const mode = (btn as HTMLElement).getAttribute('data-mode') as SaveMode;
            await this.handleSave(mode);
          });
        });
        this.listenersAttached = true;
      }
    }

    // Only update position, don't recreate buttons
    if (this.position) {
      this.menuElement.style.top = `${this.position.top}px`;
      this.menuElement.style.left = `${this.position.left}px`;
    }

    this.menuElement.style.display = 'block';
    console.log('[InsightVault] Menu shown at', this.position);
  }

  private hide() {
    if (this.menuElement) {
      this.menuElement.style.display = 'none';
    }
    this.position = null;
  }

  private async handleSave(mode: SaveMode) {
    if (!this.selectedText || this.isLoading) return;
    this.isLoading = true;

    console.log('[InsightVault] Saving insight with mode:', mode);

    try {
      const title =
        this.selectedText.length > 60
          ? this.selectedText.slice(0, 60) + '…'
          : this.selectedText;

      const insightId = await saveInsightViaBackground({
        title,
        highlightText: this.selectedText,
        contextSnippet: this.selectedText, // Use exact highlight text
        tags: [],
        collection: 'Uncategorized',
        conversationId: this.conversationId,
        conversationTitle: getConversationTitle(),
        messageId: this.messageId,
        createdAt: Date.now(),
      });

      // Notify sidepanel to refresh
      chrome.runtime.sendMessage({
        type: 'INSIGHTVAULT_INSIGHT_SAVED',
        insightId,
      }).catch(() => {
        // Sidepanel might not be open, that's OK
      });

      const label =
        mode === 'highlight'
          ? '✨ Highlight saved'
          : mode === 'bookmark'
          ? '🔖 Bookmark saved'
          : '💾 Saved to vault';

      this.showFeedback(label);

      setTimeout(() => {
        this.hide();
        window.getSelection()?.removeAllRanges();
        this.isLoading = false;
      }, 1200);
    } catch (error) {
      console.error('[InsightVault] Failed to save insight:', error);
      this.showFeedback('❌ Error saving');
      this.isLoading = false;
      setTimeout(() => {
        this.hide();
      }, 2000);
    }
  }

  private showFeedback(message: string) {
    if (!this.menuElement) return;
    this.menuElement.innerHTML = `<span class="insightvault-menu-feedback">${message}</span>`;
  }

  private setupMessageListener() {
    chrome.runtime.onMessage.addListener((message) => {
      console.log('[InsightVault] Message received:', message);
      if (message?.type === 'INSIGHTVAULT_SCROLL_TO_MESSAGE') {
        this.scrollToAndGlowPersistent(message.messageId);
      }
    });
  }

  private scrollToAndGlowPersistent(messageId: string) {
    // Clear previous glow
    if (this.lastGlowedElement) {
      this.lastGlowedElement.classList.remove('insightvault-glow', 'insightvault-glow-permanent');
    }

    const messageEl = document.querySelector(`[data-message-id="${messageId}"]`);
    if (!messageEl) {
      console.warn('[InsightVault] Could not find message element to glow:', messageId);
      return;
    }

    // Scroll into view
    messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

    // Apply persistent glow
    (messageEl as HTMLElement).classList.add('insightvault-glow', 'insightvault-glow-permanent');
    this.lastGlowedElement = messageEl as HTMLElement;

    console.log('[InsightVault] Glowing message:', messageId);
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

// Mount immediately
mount();

// Also try on DOMContentLoaded
document.addEventListener('DOMContentLoaded', () => {
  console.log('[InsightVault] DOMContentLoaded fired');
  if (!document.getElementById('insightvault-root')) {
    mount();
  }
});

console.log('[InsightVault] Content script fully initialized');
