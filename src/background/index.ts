// Open the side panel when the user clicks the extension icon.
chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId !== undefined) {
    chrome.sidePanel.open({ windowId: tab.windowId });
  }
});

// Relay "open original context" requests from the side panel to the
// matching ChatGPT tab's content script.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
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
    return true;
  }
});
