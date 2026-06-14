import {
  addInsight,
  getInsightsByConversation,
  getCollections,
  createCollection,
  updateUnsavedConversationId,
  healUnsavedInsightsByTitle,
  updateInsight,
} from '../lib/db';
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
      if (!message.conversationId || message.conversationId === 'unsaved' || message.conversationId === 'init') {
        sendResponse({ error: 'Cannot navigate to an unsaved conversation' });
        return;
      }

      const tabs = await chrome.tabs.query({
        url: ['https://chatgpt.com/*', 'https://chat.openai.com/*'],
      });

      const target = tabs.find((tab) =>
        tab.url?.includes(message.conversationId)
      );

      // Always set the pending scroll key so content scripts can pick it up on load or tab change
      const pendingKey = `insightvault_pending_scroll_${message.conversationId}`;
      await chrome.storage.local.set({
        [pendingKey]: {
          insightId: message.insightId,
          messageId: message.messageId,
          highlightText: message.highlightText,
          selectionId: message.selectionId,
          domPath: message.domPath,
          startOffset: message.startOffset,
          endOffset: message.endOffset,
          timestamp: Date.now()
        }
      });

      if (target?.id) {
        await chrome.tabs.update(target.id, { active: true });
        if (target.windowId !== undefined) {
          await chrome.windows.update(target.windowId, { focused: true });
        }
        chrome.tabs.sendMessage(target.id, {
          type: 'INSIGHTVAULT_SCROLL_TO_MESSAGE',
          insightId: message.insightId,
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

  // Heal an old insight's DOM path and message ID properties
  if (message?.type === 'INSIGHTVAULT_HEAL_INSIGHT_DOM_PROPERTIES') {
    (async () => {
      try {
        const { insightId, messageId, domPath, startOffset, endOffset } = message;
        await updateInsight(insightId, {
          messageId,
          domPath,
          startOffset,
          endOffset
        });
        console.log(`[InsightVault] Healed DOM properties for old insight: ${insightId}`);
        sendResponse({ ok: true });
      } catch (error) {
        console.error('[InsightVault] Failed to heal old insight properties:', error);
        sendResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    })();
    return true;
  }

  // Update unsaved insights with the new conversation ID and title
  if (message?.type === 'INSIGHTVAULT_UPDATE_UNSAVED_CONVERSATION_ID') {
    (async () => {
      try {
        const { insightIds, newConversationId, newConversationTitle } = message;
        await updateUnsavedConversationId(insightIds, newConversationId, newConversationTitle);
        sendResponse({ ok: true });
        
        // Notify sidepanel to refresh
        chrome.runtime.sendMessage({
          type: 'INSIGHTVAULT_HIGHLIGHTS_RELOAD'
        }).catch(() => {});
      } catch (error) {
        console.error('[InsightVault] Failed to update unsaved insights:', error);
        sendResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    })();
    return true;
  }

  // Self-heal unsaved insights by title
  if (message?.type === 'INSIGHTVAULT_HEAL_UNSAVED_INSIGHTS') {
    (async () => {
      try {
        const { conversationId, conversationTitle } = message;
        const healedCount = await healUnsavedInsightsByTitle(conversationId, conversationTitle);
        sendResponse({ ok: true, healedCount });
        
        if (healedCount > 0) {
          console.log(`[InsightVault] Self-healed ${healedCount} unsaved insights for conversation: ${conversationTitle}`);
          chrome.runtime.sendMessage({
            type: 'INSIGHTVAULT_HIGHLIGHTS_RELOAD'
          }).catch(() => {});
        }
      } catch (error) {
        console.error('[InsightVault] Failed to self-heal insights:', error);
        sendResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    })();
    return true;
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

  // Fetch collections
  if (message?.type === 'INSIGHTVAULT_GET_COLLECTIONS') {
    (async () => {
      try {
        const collections = await getCollections();
        sendResponse({ ok: true, collections });
      } catch (error) {
        console.error('[InsightVault] Failed to fetch collections:', error);
        sendResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    })();
    return true;
  }

  // Create collection
  if (message?.type === 'INSIGHTVAULT_CREATE_COLLECTION') {
    (async () => {
      try {
        const collection = await createCollection(message.name);
        sendResponse({ ok: true, collection });
      } catch (error) {
        console.error('[InsightVault] Failed to create collection:', error);
        sendResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    })();
    return true;
  }
});
