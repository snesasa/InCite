import { addInsight, getInsightsByConversation } from '../lib/db';
import type { Insight } from '../types/insight';

// Open the side panel when the user clicks the extension icon.
chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId !== undefined) {
    chrome.sidePanel.open({ windowId: tab.windowId });
  }
});

// Handle messages from content script and side panel
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  // Save insight from content script
  if (message?.type === 'INSIGHTVAULT_SAVE_INSIGHT') {
    (async () => {
      try {
        const insight: Insight = message.insight;
        const id = await addInsight(insight);
        console.log('[InsightVault] Insight saved with id:', id);
        sendResponse({ ok: true, id });

        // Notify sidepanel to refresh
        chrome.runtime.sendMessage({
          type: 'INSIGHTVAULT_INSIGHT_SAVED',
          insightId: id,
        }).catch(() => {
          // Sidepanel might not be open, that's OK
        });
      } catch (error) {
        console.error('[InsightVault] Failed to save insight:', error);
        sendResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    })();
    return true; // Keep channel open for async response
  }

  // Open original context from side panel
  if (message?.type === 'INSIGHTVAULT_OPEN_CONTEXT') {
    (async () => {
      const tabs = await chrome.tabs.query({
        url: ['https://chatgpt.com/*', 'https://chat.openai.com/*'],
      });

      const target = tabs.find((tab) =>
        tab.url?.includes(message.conversationId)
      );

      if (target?.id) {
        await chrome.tabs.update(target.id, { active: true });
        if (target.windowId !== undefined) {
          await chrome.windows.update(target.windowId, { focused: true });
        }
        chrome.tabs.sendMessage(target.id, {
          type: 'INSIGHTVAULT_SCROLL_TO_MESSAGE',
          messageId: message.messageId,
          highlightText: message.highlightText,
          selectionId: message.selectionId,
          domPath: message.domPath,
          startOffset: message.startOffset,
          endOffset: message.endOffset,
        });
        sendResponse({ ok: true });
      } else {
        // Conversation not open in any tab - open a new one.
        await chrome.tabs.create({
          url: `https://chatgpt.com/c/${message.conversationId}`,
        });
        sendResponse({ ok: true, openedNewTab: true });
      }
    })();
    return true; // Keep channel open for async response
  }

  // Fetch insights for a conversation
  if (message?.type === 'INSIGHTVAULT_GET_CONVERSATION_INSIGHTS') {
    (async () => {
      try {
        const insights = await getInsightsByConversation(message.conversationId);
        sendResponse({ ok: true, insights });
      } catch (error) {
        console.error('[InsightVault] Failed to fetch conversation insights:', error);
        sendResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    })();
    return true;
  }
});
