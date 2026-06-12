import { useEffect, useState } from 'react';
import {
  getConversationId,
  getConversationTitle,
  getContextSnippet,
  getMessageElementFromNode,
  getMessageId,
} from '../lib/chatgpt-dom';
import { addInsight } from '../lib/db';
import type { SaveMode } from '../types/insight';

interface MenuPosition {
  top: number;
  left: number;
}

export default function SelectionMenu() {
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const [messageId, setMessageId] = useState('unknown');
  const [contextSnippet, setContextSnippet] = useState('');
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  useEffect(() => {
    function handleSelectionChange() {
      const selection = window.getSelection();
      const text = selection?.toString().trim() ?? '';

      if (!text || !selection || selection.rangeCount === 0) {
        setPosition(null);
        setSavedFeedback(null);
        return;
      }

      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();

      // Ignore selections happening inside our own injected UI.
      const anchorEl = range.commonAncestorContainer;
      if (
        anchorEl instanceof HTMLElement &&
        anchorEl.closest('#insightvault-root')
      ) {
        return;
      }

      const messageEl = getMessageElementFromNode(range.commonAncestorContainer);

      setSelectedText(text);
      setMessageId(getMessageId(range.commonAncestorContainer));
      setContextSnippet(getContextSnippet(messageEl, text));
      setPosition({
        top: rect.top + window.scrollY - 44,
        left: rect.left + window.scrollX,
      });
      setSavedFeedback(null);
    }

    document.addEventListener('selectionchange', handleSelectionChange);
    return () =>
      document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  async function handleSave(mode: SaveMode) {
    if (!selectedText) return;

    const title =
      selectedText.length > 60 ? selectedText.slice(0, 60) + '…' : selectedText;

    await addInsight({
      title,
      highlightText: selectedText,
      contextSnippet,
      tags: [],
      collection: 'Uncategorized',
      conversationId: getConversationId(),
      conversationTitle: getConversationTitle(),
      messageId,
      createdAt: Date.now(),
    });

    const label =
      mode === 'highlight'
        ? 'Highlight saved'
        : mode === 'bookmark'
        ? 'Bookmark created'
        : 'Saved to vault';
    setSavedFeedback(label);

    setTimeout(() => {
      setPosition(null);
      setSavedFeedback(null);
      window.getSelection()?.removeAllRanges();
    }, 900);
  }

  if (!position) return null;

  return (
    <div
      className="insightvault-menu"
      style={{ top: position.top, left: position.left }}
    >
      {savedFeedback ? (
        <span className="insightvault-menu-feedback">{savedFeedback}</span>
      ) : (
        <>
          <button onClick={() => handleSave('highlight')} title="Save highlight">
            <span className="insightvault-icon">✎</span>
            Save highlight
          </button>
          <button onClick={() => handleSave('bookmark')} title="Create bookmark">
            <span className="insightvault-icon">⚲</span>
            Create bookmark
          </button>
          <button
            onClick={() => handleSave('both')}
            title="Save both"
            className="insightvault-menu-primary"
          >
            <span className="insightvault-icon">✓</span>
            Save both
          </button>
        </>
      )}
    </div>
  );
}
