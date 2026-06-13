import { useEffect, useMemo, useState } from 'react';
import {
  deleteInsight,
  exportVault,
  getAllInsights,
  getCollections,
  importVault,
} from '../lib/db';
import { searchInsights } from '../lib/search';
import type { Insight } from '../types/insight';
import InsightCard from './InsightCard';

export default function App() {
  const [insights, setInsights] = useState<Insight[]>([]);
  const [collections, setCollections] = useState<string[]>([]);
  const [activeCollection, setActiveCollection] = useState('All');
  const [query, setQuery] = useState('');
  const [importMessage, setImportMessage] = useState<string | null>(null);

  async function refresh() {
    const all = await getAllInsights();
    setInsights(all);
    setCollections(await getCollections());
  }

  useEffect(() => {
    refresh();
  }, []);

  // Listen for new insights saved from content script
  useEffect(() => {
    const listener = (message: any) => {
      if (message?.type === 'INSIGHTVAULT_INSIGHT_SAVED') {
        console.log('[InsightVault Sidepanel] Refreshing after new insight:', message.insightId);
        refresh();
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => {
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, []);

  const filtered = useMemo(() => {
    const byCollection =
      activeCollection === 'All'
        ? insights
        : insights.filter((i) => i.collection === activeCollection);
    return searchInsights(byCollection, query);
  }, [insights, activeCollection, query]);

  async function handleDelete(id: number) {
    const insightToDelete = insights.find((i) => i.id === id);
    if (insightToDelete && insightToDelete.selectionId) {
      const key = `insightvault_local_highlights_${insightToDelete.conversationId}`;
      chrome.storage.local.get([key], (res) => {
        const existing = (res[key] || []) as any[];
        const filtered = existing.filter((h: any) => h.id !== insightToDelete.selectionId);
        chrome.storage.local.set({ [key]: filtered }, () => {
          chrome.tabs.query({ active: true }, (tabs) => {
            tabs.forEach((tab) => {
              if (tab.id) {
                chrome.tabs.sendMessage(tab.id, { type: 'INSIGHTVAULT_HIGHLIGHTS_RELOAD' }).catch(() => {});
              }
            });
          });
        });
      });
    }
    await deleteInsight(id);
    refresh();
  }

  function handleOpenContext(insight: Insight) {
    chrome.runtime.sendMessage({
      type: 'INSIGHTVAULT_OPEN_CONTEXT',
      conversationId: insight.conversationId,
      messageId: insight.messageId,
      highlightText: insight.highlightText,
      selectionId: insight.selectionId,
      domPath: insight.domPath,
      startOffset: insight.startOffset,
      endOffset: insight.endOffset,
    });
  }

  async function handleExport() {
    const json = await exportVault();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `insightvault-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImport() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      try {
        const count = await importVault(text);
        setImportMessage(`Imported ${count} insight${count === 1 ? '' : 's'}`);
        refresh();
      } catch {
        setImportMessage('Import failed - check the file format');
      }
      setTimeout(() => setImportMessage(null), 3000);
    };
    input.click();
  }

  return (
    <div className="flex flex-col h-screen bg-gray-50 text-gray-900 font-sans relative">
      {/* Header */}
      <div className="px-4 pt-4 pb-4 border-b border-gray-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <span className="text-xl">💡</span>
          <h1 className="text-lg font-semibold text-gray-900">InsightVault</h1>
        </div>

        {/* Search Input */}
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search insights..."
          className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent bg-white"
        />

        {/* Collection Chips */}
        <div className="flex gap-2 mt-3 flex-wrap">
          {['All', ...collections].map((collection) => (
            <button
              key={collection}
              onClick={() => setActiveCollection(collection)}
              className={`text-xs px-3 py-1.5 rounded-full font-medium transition-all duration-200 ${
                activeCollection === collection
                  ? 'bg-teal-500 text-white shadow-sm'
                  : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
              }`}
            >
              {collection}
            </button>
          ))}
        </div>
      </div>

      {/* Insights List */}
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
        {filtered.length === 0 ? (
          <div className="text-sm text-gray-500 text-center mt-12 px-6">
            <div className="mb-2 text-2xl">🔍</div>
            {insights.length === 0
              ? 'No insights yet.\nHighlight text in ChatGPT to get started.'
              : 'Nothing matches your search.'}
          </div>
        ) : (
          filtered.map((insight) => (
            <InsightCard
              key={insight.id}
              insight={insight}
              onOpenContext={handleOpenContext}
              onDelete={handleDelete}
            />
          ))
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-gray-200 bg-white flex items-center justify-between gap-2">
        <button
          onClick={handleExport}
          className="flex-1 text-xs px-2 py-2 rounded-lg border border-gray-300 hover:bg-gray-50 transition-colors text-gray-700 font-medium"
        >
          ⬇ Export
        </button>
        <button
          onClick={handleImport}
          className="flex-1 text-xs px-2 py-2 rounded-lg border border-gray-300 hover:bg-gray-50 transition-colors text-gray-700 font-medium"
        >
          ⬆ Import
        </button>
      </div>

      {/* Import Toast */}
      {importMessage && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 text-xs bg-gray-900 text-white px-3 py-2 rounded-lg shadow-lg">
          {importMessage}
        </div>
      )}
    </div>
  );
}
