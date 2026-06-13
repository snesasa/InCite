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
  const [conversationId, setConversationId] = useState('');
  const [messageId, setMessageId] = useState('unknown');
  const [contextSnippet, setContextSnippet] = useState('');
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    function handleSelectionChange() {
      const selection = window.getSelection();
      const text = selection?.toString().trim() ?? '';

      if (!text || !selection || selection.rangeCount === 0) {
        setPosition(null);
        setSavedFeedback(null);
        return;
      }

      console.log('[InsightVault] Selection detected:', text.slice(0, 50));

      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();

      // Ignore selections happening inside our own injected UI.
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

      setSelectedText(text);
      setConversationId(getConversationId());
      setMessageId(getMessageId(range.commonAncestorContainer));
      setContextSnippet(getContextSnippet(messageEl, text));
      setPosition({
        top: rect.top + window.scrollY - 50,
        left: rect.left + window.scrollX,
      });
      setSavedFeedback(null);
    }

    console.log('[InsightVault] Adding selectionchange listener');
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      console.log('[InsightVault] Removing selectionchange listener');
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, []);

  async function handleSave(mode: SaveMode) {
    if (!selectedText) return;
    setLoading(true);

    try {
      const title =
        selectedText.length > 60 ? selectedText.slice(0, 60) + '…' : selectedText;

      await addInsight({
        title,
        highlightText: selectedText,
        contextSnippet,
        collectionId: 'my-insights',
        conversationId,
        conversationTitle: getConversationTitle(),
        messageId,
        createdAt: new Date().toISOString(),
        pinned: false,
      });

      const label =
        mode === 'highlight'
          ? '✨ Highlight saved'
          : mode === 'bookmark'
          ? '🔖 Bookmark saved'
          : '💾 Saved to vault';
      setSavedFeedback(label);

      setTimeout(() => {
        setPosition(null);
        setSavedFeedback(null);
        window.getSelection()?.removeAllRanges();
        setLoading(false);
      }, 1200);
    } catch (error) {
      console.error('Failed to save insight:', error);
      setSavedFeedback('Error saving');
      setLoading(false);
      setTimeout(() => setSavedFeedback(null), 2000);
    }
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
          <button
            onClick={() => handleSave('highlight')}
            title="Save highlight"
            disabled={loading}
            className="insightvault-menu-btn"
          >
            <span className="insightvault-icon">✎</span>
            Highlight
          </button>
          <button
            onClick={() => handleSave('bookmark')}
            title="Create bookmark"
            disabled={loading}
            className="insightvault-menu-btn"
          >
            <span className="insightvault-icon">🔖</span>
            Bookmark
          </button>
          <button
            onClick={() => handleSave('both')}
            title="Save both to vault"
            disabled={loading}
            className="insightvault-menu-btn insightvault-menu-primary"
          >
            <span className="insightvault-icon">✓</span>
            Save both
          </button>
        </>
      )}
    </div>
  );
}
