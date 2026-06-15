import { useEffect, useMemo, useState } from 'react';
import {
  deleteInsight,
  exportVault,
  getAllInsights,
  getCollections,
  importVault,
  createCollection,
  renameCollection,
  deleteCollection,
  updateInsight,
  healDatabase,
} from '../lib/db';
import type { Insight, Collection } from '../types/insight';
import InsightCard from './InsightCard';

// Clean SVG Icons for a premium feel
const SearchIcon = () => (
  <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
  </svg>
);

const FolderIcon = ({ active }: { active?: boolean }) => (
  <svg className={`w-4 h-4 ${active ? 'text-teal-600' : 'text-slate-400'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
  </svg>
);

const PinIcon = ({ active }: { active?: boolean }) => (
  <svg className={`w-4 h-4 ${active ? 'text-amber-500 fill-amber-500' : 'text-slate-400'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.907c.961 0 1.36 1.243.588 1.81l-3.97 2.883a1 1 0 00-.364 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.971-2.883a1 1 0 00-1.175 0l-3.97 2.883c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.364-1.118l-3.97-2.883c-.77-.567-.372-1.81.588-1.81h4.907a1 1 0 00.95-.69l1.519-4.674z" />
  </svg>
);

const RecentIcon = () => (
  <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const PlusIcon = () => (
  <svg className="w-4.5 h-4.5 text-slate-500 hover:text-slate-800" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
  </svg>
);



export default function App() {
  const [insights, setInsights] = useState<Insight[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  
  // Navigation
  const [activeView, setActiveView] = useState<{ type: 'collection' | 'pinned' | 'recent'; id?: string }>({
    type: 'collection',
    id: 'my-insights',
  });

  // Search
  const [globalQuery, setGlobalQuery] = useState('');
  const [localQuery, setLocalQuery] = useState('');

  // Modals / Input states
  const [newCollectionName, setNewCollectionName] = useState('');
  const [isCreatingCollection, setIsCreatingCollection] = useState(false);
  const [isEditingCollectionName, setIsEditingCollectionName] = useState(false);
  const [editedName, setEditedName] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [inputError, setInputError] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [viewingContextInsight, setViewingContextInsight] = useState<Insight | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    collectionId: string;
    collectionName: string;
  } | null>(null);

  function showToast(msg: string) {
    setToast(msg);
  }

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Close context menu on any global click
  useEffect(() => {
    const handleCloseMenu = () => setContextMenu(null);
    window.addEventListener('click', handleCloseMenu);
    return () => window.removeEventListener('click', handleCloseMenu);
  }, []);

  // Load database content
  async function refresh() {
    const allInsights = await getAllInsights();
    const allCollections = await getCollections();
    setInsights(allInsights);
    setCollections(allCollections);
  }

  useEffect(() => {
    (async () => {
      await healDatabase();
      await refresh();
    })();
  }, []);

  // Listen to new insights or changes via chrome storage for real-time process sync
  useEffect(() => {
    const handleStorageChange = (changes: any, areaName: string) => {
      if (areaName === 'local' && changes['insightvault_db_write_time']) {
        console.log('[InsightVault Sidepanel] Real-time DB update detected, refreshing...');
        refresh();
      }
    };

    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => {
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  // Compute insight counts for each collection
  const collectionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    collections.forEach((c) => {
      counts[c.id] = 0;
    });
    insights.forEach((i) => {
      if (counts[i.collectionId] !== undefined) {
        counts[i.collectionId]++;
      } else {
        counts['my-insights'] = (counts['my-insights'] || 0) + 1;
      }
    });
    return counts;
  }, [collections, insights]);

  // Compute pinned insights count
  const pinnedCount = useMemo(() => {
    return insights.filter((i) => i.pinned).length;
  }, [insights]);

  // Compute active collection metadata
  const activeCollection = useMemo(() => {
    if (activeView.type !== 'collection') return null;
    return collections.find(c => c.id === activeView.id) || null;
  }, [activeView, collections]);

  // Search / Filter logic
  const displayedInsights = useMemo(() => {
    // 1. Global Search Mode
    if (globalQuery.trim() !== '') {
      const q = globalQuery.toLowerCase().trim();
      const filtered = insights.filter((i) => {
        const titleMatch = i.title.toLowerCase().includes(q);
        const textMatch = i.highlightText.toLowerCase().includes(q);
        const convoMatch = i.conversationTitle.toLowerCase().includes(q);
        const coll = collections.find(c => c.id === i.collectionId);
        const collMatch = coll ? coll.name.toLowerCase().includes(q) : false;
        
        // Context/Paragraph matching
        const contextMatch = 
          (i.previousParagraph || i.contextBefore || '').toLowerCase().includes(q) ||
          (i.highlightedParagraph || '').toLowerCase().includes(q) ||
          (i.nextParagraph || i.contextAfter || '').toLowerCase().includes(q);
          
        return titleMatch || textMatch || convoMatch || collMatch || contextMatch;
      });

      // Sort: pinned first, then by date descending
      return [...filtered].sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    // 2. Normal views
    let filtered = insights;
    if (activeView.type === 'collection') {
      filtered = insights.filter(i => i.collectionId === activeView.id);
      
      // Collection specific search
      if (localQuery.trim() !== '') {
        const lq = localQuery.toLowerCase().trim();
        filtered = filtered.filter(
          i => i.title.toLowerCase().includes(lq) ||
               i.highlightText.toLowerCase().includes(lq) ||
               (i.previousParagraph || i.contextBefore || '').toLowerCase().includes(lq) ||
               (i.highlightedParagraph || '').toLowerCase().includes(lq) ||
               (i.nextParagraph || i.contextAfter || '').toLowerCase().includes(lq)
        );
      }
    } else if (activeView.type === 'pinned') {
      filtered = insights.filter(i => i.pinned);
    } else if (activeView.type === 'recent') {
      // Recent insights (show all insights in reverse chronological order)
      filtered = insights;
    }

    // Sort: pinned first (unless already viewing 'pinned' where all are pinned), then by date descending
    return [...filtered].sort((a, b) => {
      if (activeView.type !== 'pinned') {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [insights, activeView, collections, globalQuery, localQuery]);

  // CRUD Collection Handlers
  async function handleCreateCollection(e: React.FormEvent) {
    e.preventDefault();
    const name = newCollectionName.trim();
    if (!name) {
      setInputError(true);
      showToast('Collection name cannot be empty');
      return;
    }
    setInputError(false);

    try {
      const newColl = await createCollection(name);
      setNewCollectionName('');
      setIsCreatingCollection(false);
      await refresh();
      setActiveView({ type: 'collection', id: newColl.id });
      setGlobalQuery('');
      setLocalQuery('');
    } catch (err: any) {
      console.error(err);
      setInputError(true);
      showToast(err.message || 'Failed to create collection');
    }
  }

  async function handleRenameCollection(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCollection || !editedName.trim()) return;

    try {
      await renameCollection(activeCollection.id, editedName.trim());
      setIsEditingCollectionName(false);
      await refresh();
    } catch (err: any) {
      console.error(err);
      showToast(err.message || 'Failed to rename collection');
    }
  }

  function handleDeleteCollectionClick() {
    setShowDeleteConfirm(true);
  }

  async function confirmDeleteCollection() {
    if (!activeCollection || activeCollection.id === 'my-insights') return;

    try {
      // Find all insights in the collection to be deleted
      const insightsInCollection = insights.filter(i => i.collectionId === activeCollection.id);
      
      // Group selectionId's by conversationId
      const selectionsByConvo: Record<string, string[]> = {};
      insightsInCollection.forEach(insight => {
        if (insight.selectionId && insight.conversationId) {
          if (!selectionsByConvo[insight.conversationId]) {
            selectionsByConvo[insight.conversationId] = [];
          }
          selectionsByConvo[insight.conversationId].push(insight.selectionId);
        }
      });

      // Clear the corresponding highlights in chrome.storage.local
      for (const [convoId, selectionIds] of Object.entries(selectionsByConvo)) {
        const key = `insightvault_local_highlights_${convoId}`;
        await new Promise<void>((resolve) => {
          chrome.storage.local.get([key], (res) => {
            const existing = (res[key] || []) as any[];
            const filtered = existing.filter((h: any) => !selectionIds.includes(h.id));
            if (filtered.length === 0) {
              chrome.storage.local.remove([key], () => resolve());
            } else {
              chrome.storage.local.set({ [key]: filtered }, () => resolve());
            }
          });
        });
      }

      // Notify content script in all matching tabs to reload their highlights
      chrome.tabs.query({ url: ['https://chatgpt.com/*', 'https://chat.openai.com/*'] }, (tabs) => {
        tabs.forEach((tab) => {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, { type: 'INSIGHTVAULT_HIGHLIGHTS_RELOAD' }).catch(() => {});
          }
        });
      });

      await deleteCollection(activeCollection.id);
      setShowDeleteConfirm(false);
      setActiveView({ type: 'collection', id: 'my-insights' });
      await refresh();
    } catch (err) {
      console.error(err);
    }
  }

  // Insight Handlers
  async function handleTogglePin(id: string, pinned: boolean) {
    await updateInsight(id, { pinned });
    refresh();
  }

  async function handleMoveCollection(id: string, targetCollectionId: string) {
    await updateInsight(id, { collectionId: targetCollectionId });
    refresh();
  }

  async function handleDeleteInsight(id: string) {
    const insightToDelete = insights.find((i) => i.id === id);
    if (insightToDelete && insightToDelete.selectionId) {
      const key = `insightvault_local_highlights_${insightToDelete.conversationId}`;
      chrome.storage.local.get([key], (res) => {
        const existing = (res[key] || []) as any[];
        const filtered = existing.filter((h: any) => h.id !== insightToDelete.selectionId);
        chrome.storage.local.set({ [key]: filtered }, () => {
          chrome.tabs.query({ active: true, url: ['https://chatgpt.com/*', 'https://chat.openai.com/*'] }, (tabs) => {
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
      insightId: insight.id,
      conversationId: insight.conversationId,
      messageId: insight.messageId,
      highlightText: insight.highlightText,
      selectionId: insight.selectionId,
      domPath: insight.domPath,
      startOffset: insight.startOffset,
      endOffset: insight.endOffset,
      pageUrl: insight.pageUrl,
    });
  }

  // Backup handlers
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
        showToast(`Imported ${count} insights`);
        refresh();
      } catch {
        showToast('Import failed - check the file format');
      }
    };
    input.click();
  }

  return (
    <div className="flex h-screen bg-slate-50 text-slate-800 font-sans relative overflow-hidden">
      {/* Sidebar Navigation */}
      <div className="w-64 flex-shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between h-full">
        {/* Top Navigation */}
        <div className="flex-1 overflow-y-auto py-5 flex flex-col gap-5">
          {/* Logo & Header */}
          <div className="px-5 flex items-center gap-2.5">
            <img src="icons/icon48.png" className="w-7 h-7 object-contain" alt="InsightVault Logo" />
            <h1 className="text-base font-bold text-slate-900 tracking-tight">InsightVault</h1>
          </div>

          {/* Search Field */}
          <div className="px-4 relative">
            <div className="absolute inset-y-0 left-7 flex items-center pointer-events-none">
              <SearchIcon />
            </div>
            <input
              type="text"
              value={globalQuery}
              onChange={(e) => {
                setGlobalQuery(e.target.value);
                setLocalQuery(''); // Clear local query in global search mode
              }}
              placeholder="Search Insights..."
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
            />
          </div>

          {/* Collections Section */}
          <div className="flex flex-col gap-1.5">
            <div className="px-5 flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">Collections</span>
              <button
                onClick={() => {
                  setIsCreatingCollection(!isCreatingCollection);
                  setNewCollectionName('');
                }}
                className="p-1 rounded-md hover:bg-slate-100 transition-colors"
                title="Create New Collection"
              >
                <PlusIcon />
              </button>
            </div>

            {/* Inline Collection Creator */}
            {isCreatingCollection && (
              <form onSubmit={handleCreateCollection} className="px-4 py-1.5 flex gap-2" noValidate>
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(e) => {
                    setNewCollectionName(e.target.value);
                    if (inputError) setInputError(false);
                  }}
                  placeholder="New collection name..."
                  className={`flex-1 text-xs border rounded px-2.5 py-1 focus:outline-none focus:ring-1 transition-all ${
                    inputError
                      ? 'border-red-500 focus:ring-red-500 bg-red-50/50 animate-shake'
                      : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                  }`}
                />
                <button
                  type="submit"
                  className="bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded px-3.5 py-1 transition-colors"
                >
                  Create
                </button>
              </form>
            )}

            {/* Collections List */}
            <div className="flex flex-col px-2">
              {collections.map((coll) => {
                const isActive = activeView.type === 'collection' && activeView.id === coll.id && globalQuery.trim() === '';
                const count = collectionCounts[coll.id] || 0;
                
                return (
                  <button
                    key={coll.id}
                    onClick={() => {
                      setActiveView({ type: 'collection', id: coll.id });
                      setGlobalQuery('');
                      setLocalQuery('');
                      setIsEditingCollectionName(false);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        collectionId: coll.id,
                        collectionName: coll.name
                      });
                    }}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-teal-50 text-teal-700 font-semibold'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <FolderIcon active={isActive} />
                      <span className="truncate">{coll.name}</span>
                    </div>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${isActive ? 'bg-teal-100 text-teal-800' : 'bg-slate-100 text-slate-500'}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Filters */}
          <div className="flex flex-col gap-1 px-2 border-t border-slate-100 pt-4">
            <button
              onClick={() => {
                setActiveView({ type: 'pinned' });
                setGlobalQuery('');
                setLocalQuery('');
              }}
              className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeView.type === 'pinned' && globalQuery.trim() === ''
                  ? 'bg-amber-50 text-amber-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <PinIcon active={activeView.type === 'pinned' && globalQuery.trim() === ''} />
                <span>Pinned Insights</span>
              </div>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                activeView.type === 'pinned' && globalQuery.trim() === ''
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-100 text-slate-500'
              }`}>
                {pinnedCount}
              </span>
            </button>
            <button
              onClick={() => {
                setActiveView({ type: 'recent' });
                setGlobalQuery('');
                setLocalQuery('');
              }}
              className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeView.type === 'recent' && globalQuery.trim() === ''
                  ? 'bg-slate-100 text-slate-900 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <RecentIcon />
                <span>Recent Insights</span>
              </div>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                activeView.type === 'recent' && globalQuery.trim() === ''
                  ? 'bg-slate-200 text-slate-800'
                  : 'bg-slate-100 text-slate-500'
              }`}>
                {insights.length}
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="p-4 border-t border-slate-100 flex flex-col gap-3.5 bg-slate-50">
          <div className="flex items-center gap-2 text-slate-400">
            <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            <span className="text-[10px] font-bold uppercase tracking-wider">Backup & Restore</span>
          </div>

          <div className="flex flex-col gap-2">
            <button
              onClick={handleExport}
              className="w-full text-left rounded-lg p-2.5 border border-slate-200 hover:bg-white transition-all hover:border-slate-300 bg-slate-50 shadow-sm"
            >
              <div className="text-xs font-semibold text-slate-700">Backup Vault</div>
              <div className="text-[10px] text-slate-400 mt-0.5 leading-normal">
                Download a local backup of your saved insights.
              </div>
            </button>

            <button
              onClick={handleImport}
              className="w-full text-left rounded-lg p-2.5 border border-slate-200 hover:bg-white transition-all hover:border-slate-300 bg-slate-50 shadow-sm"
            >
              <div className="text-xs font-semibold text-slate-700">Restore Backup</div>
              <div className="text-[10px] text-slate-400 mt-0.5 leading-normal">
                Restore your vault from a backup file.
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Main Panel */}
      <div className="flex-grow flex flex-col overflow-hidden h-full">
        {/* Header Section */}
        <div className="px-6 py-4.5 bg-white border-b border-slate-200 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            {/* Title / Action headers */}
            <div className="flex-grow">
              {globalQuery.trim() !== '' ? (
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-base font-bold text-slate-900">Search Results</h2>
                  <p className="text-xs text-slate-400">Found {displayedInsights.length} matching insights</p>
                </div>
              ) : activeView.type === 'collection' && activeCollection ? (
                <div className="flex items-center justify-between w-full">
                  {isEditingCollectionName ? (
                    <form onSubmit={handleRenameCollection} className="flex items-center gap-2 w-full max-w-md">
                      <input
                        type="text"
                        required
                        value={editedName}
                        onChange={(e) => setEditedName(e.target.value)}
                        className="text-sm border border-slate-300 rounded px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-teal-500 w-full"
                      />
                      <button
                        type="submit"
                        className="bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded px-3 py-1.5 transition-colors"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingCollectionName(false)}
                        className="border border-slate-300 hover:bg-slate-50 text-slate-600 font-semibold text-xs rounded px-3 py-1.5 transition-colors"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between w-full animate-fade-in">
                      <div className="flex flex-col gap-0.5">
                        <h2
                          className="text-base font-bold text-slate-900 cursor-context-menu"
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              collectionId: activeCollection.id,
                              collectionName: activeCollection.name
                            });
                          }}
                        >
                          {activeCollection.name}
                        </h2>
                        <p className="text-xs text-slate-400">{displayedInsights.length} insights</p>
                      </div>

                      {/* Collection Actions (Rename/Delete only for custom collections) */}
                      {activeCollection.id !== 'my-insights' && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              setIsEditingCollectionName(true);
                              setEditedName(activeCollection.name);
                            }}
                            className="text-xs font-semibold px-2.5 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600 transition-colors"
                          >
                            Rename Folder
                          </button>
                          <button
                            onClick={handleDeleteCollectionClick}
                            className="text-xs font-semibold px-2.5 py-1.5 border border-slate-200 rounded-lg hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-slate-500 transition-colors"
                          >
                            Delete Folder
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : activeView.type === 'pinned' ? (
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-base font-bold text-slate-900">Pinned Insights</h2>
                  <p className="text-xs text-slate-400">{displayedInsights.length} pinned insights</p>
                </div>
              ) : (
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-base font-bold text-slate-900">Recent Insights</h2>
                  <p className="text-xs text-slate-400">{displayedInsights.length} insights total</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Collection Local Search Bar */}
        {globalQuery.trim() === '' && activeView.type === 'collection' && (
          <div className="px-6 py-2.5 bg-white border-b border-slate-100 flex items-center relative">
            <div className="absolute inset-y-0 left-9 flex items-center pointer-events-none">
              <SearchIcon />
            </div>
            <input
              type="text"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Search within collection..."
              className="w-full text-xs border border-slate-200 rounded-lg pl-9 pr-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-teal-500 transition-all"
            />
          </div>
        )}

        {/* Main List */}
        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4">
          {displayedInsights.length === 0 ? (
            <div className="text-center py-20 flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                <SearchIcon />
              </div>
              <p className="text-sm font-medium text-slate-500">
                {globalQuery.trim() !== ''
                  ? 'No matching insights found in vault.'
                  : localQuery.trim() !== ''
                  ? 'No matching insights inside this collection.'
                  : insights.length === 0
                  ? 'No insights saved yet. Highlight text in ChatGPT to get started.'
                  : 'This collection is currently empty.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4.5">
              {displayedInsights.map((insight) => (
                <InsightCard
                  key={insight.id}
                  insight={insight}
                  collections={collections}
                  onOpenContext={handleOpenContext}
                  onViewContext={setViewingContextInsight}
                  onDelete={handleDeleteInsight}
                  onTogglePin={handleTogglePin}
                  onMoveCollection={handleMoveCollection}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Custom Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6 border border-slate-100 flex flex-col gap-4 animate-scale-up">
            <div className="flex items-center gap-3 text-amber-600 bg-amber-50 p-3 rounded-lg">
              <svg className="w-6 h-6 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <div className="text-xs font-bold uppercase tracking-wider">Warning</div>
            </div>
            
            <div className="flex flex-col gap-1.5">
              <h3 className="text-sm font-bold text-slate-900">Delete Folder?</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Deleting the folder <strong className="text-slate-800">"{activeCollection?.name}"</strong> will permanently delete all insights inside it. This action cannot be undone.
              </p>
            </div>
            
            <div className="flex items-center gap-3 mt-2">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 text-xs font-semibold px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeleteCollection}
                className="flex-1 text-xs font-semibold px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors shadow-sm"
              >
                Delete Folder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Context Modal */}
      {viewingContextInsight && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 border border-slate-100 flex flex-col gap-4.5 max-h-[85vh] overflow-hidden animate-scale-up">
            
            {/* Header */}
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2 text-teal-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">Context Preview</h3>
              </div>
              <button
                onClick={() => setViewingContextInsight(null)}
                className="text-slate-400 hover:text-slate-600 transition-colors p-1 rounded-lg hover:bg-slate-100"
                aria-label="Close modal"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Scrollable Context Area */}
            <div className="flex-1 overflow-y-auto flex flex-col gap-4 py-1.5 pr-0.5">
              
              {/* Previous Context */}
              <div className="flex flex-col gap-1">
                <span className="text-[9px] uppercase font-bold tracking-wider text-slate-400">Previous Context</span>
                <div className="text-xs text-slate-500 leading-relaxed bg-slate-50/50 p-3 rounded-lg border border-slate-100/50 italic">
                  {viewingContextInsight.previousParagraph || viewingContextInsight.contextBefore || 'No preceding paragraph captured.'}
                </div>
              </div>

              {/* Highlighted Insight */}
              <div className="flex flex-col gap-1">
                <span className="text-[9px] uppercase font-bold tracking-wider text-teal-600">✨ Highlighted Insight</span>
                <div className="text-xs text-slate-800 leading-relaxed font-semibold bg-teal-50/50 border-l-4 border-teal-500 p-3.5 rounded-r-xl shadow-md ring-1 ring-teal-500/10 hover:shadow-lg transition-shadow duration-200">
                  {viewingContextInsight.highlightedParagraph || viewingContextInsight.highlightText}
                </div>
              </div>

              {/* Following Context */}
              <div className="flex flex-col gap-1">
                <span className="text-[9px] uppercase font-bold tracking-wider text-slate-400">Following Context</span>
                <div className="text-xs text-slate-500 leading-relaxed bg-slate-50/50 p-3 rounded-lg border border-slate-100/50 italic">
                  {viewingContextInsight.nextParagraph || viewingContextInsight.contextAfter || 'No following paragraph captured.'}
                </div>
              </div>
              
            </div>

            {/* Actions Footer */}
            <div className="flex items-center gap-3 pt-2.5 border-t border-slate-100">
              {(!viewingContextInsight.conversationId || viewingContextInsight.conversationId === 'unsaved' || viewingContextInsight.conversationId === 'init') ? (
                <button
                  className="flex-1 text-xs font-semibold px-4 py-2 bg-slate-100 text-slate-400 rounded-lg cursor-not-allowed text-center"
                  disabled
                  title="Saved in an unsaved chat. Open that chat in ChatGPT to automatically link it."
                >
                  📍 Take Me There
                </button>
              ) : (
                <button
                  onClick={() => {
                    setViewingContextInsight(null);
                    handleOpenContext(viewingContextInsight);
                  }}
                  className="flex-1 text-xs font-semibold px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg transition-colors shadow-sm text-center"
                >
                  📍 Take Me There
                </button>
              )}
              <button
                onClick={() => setViewingContextInsight(null)}
                className="flex-1 text-xs font-semibold px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600 transition-colors text-center"
              >
                Close
              </button>
            </div>
            
          </div>
        </div>
      )}

      {/* Toast Indication Message */}
      {toast && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-xs font-semibold bg-slate-900 text-white px-4 py-2.5 rounded-lg shadow-xl z-50 animate-toast transition-all duration-300">
          {toast}
        </div>
      )}

      {/* Custom Context Menu */}
      {contextMenu && (
        <div
          className="fixed bg-white border border-slate-200 rounded-lg shadow-lg py-1 w-36 z-50 flex flex-col text-left animate-menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.collectionId !== 'my-insights' ? (
            <>
              <button
                onClick={() => {
                  setIsEditingCollectionName(true);
                  setEditedName(contextMenu.collectionName);
                  setActiveView({ type: 'collection', id: contextMenu.collectionId });
                  setContextMenu(null);
                }}
                className="px-3.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 font-medium transition-colors w-full text-left"
              >
                ✏️ Rename Folder
              </button>
              <button
                onClick={() => {
                  setActiveView({ type: 'collection', id: contextMenu.collectionId });
                  setShowDeleteConfirm(true);
                  setContextMenu(null);
                }}
                className="px-3.5 py-1.5 text-xs text-red-600 hover:bg-red-50 font-medium transition-colors w-full text-left"
              >
                🗑️ Delete Folder
              </button>
            </>
          ) : (
            <div className="px-3 py-2 text-[10px] text-slate-400 font-semibold italic select-none">
              🔒 Default Folder
            </div>
          )}
        </div>
      )}
    </div>
  );
}
