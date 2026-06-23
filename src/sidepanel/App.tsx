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
import CodeBlock from './CodeBlock';
import { getLanguageLabel } from '../lib/codeDetection';
import { jsPDF } from 'jspdf';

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
  const [editingInsight, setEditingInsight] = useState<Insight | null>(null);
  const [isHeaderDropdownOpen, setIsHeaderDropdownOpen] = useState(false);
  const [isHeaderExportDropdownOpen, setIsHeaderExportDropdownOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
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

  // Close context menu and header dropdown on any global click or Escape press
  useEffect(() => {
    const handleCloseMenus = () => {
      setContextMenu(null);
      setIsHeaderDropdownOpen(false);
      setIsHeaderExportDropdownOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsHeaderDropdownOpen(false);
        setIsHeaderExportDropdownOpen(false);
      }
    };
    window.addEventListener('click', handleCloseMenus);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleCloseMenus);
      window.removeEventListener('keydown', handleKeyDown);
    };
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
  const getSearchPriority = (insight: Insight) => {
    const q = globalQuery.trim() !== '' ? globalQuery.toLowerCase().trim() : (localQuery.trim() !== '' ? localQuery.toLowerCase().trim() : '');
    if (!q) return 0;

    if (insight.title.toLowerCase().includes(q)) return 4;
    if (insight.notes && insight.notes.toLowerCase().includes(q)) return 3;
    if (insight.highlightText.toLowerCase().includes(q)) return 2;

    const coll = collections.find(c => c.id === insight.collectionId);
    if (coll && coll.name.toLowerCase().includes(q)) return 1;

    return 0;
  };

  const displayedInsights = useMemo(() => {
    // 1. Global Search Mode
    if (globalQuery.trim() !== '') {
      const q = globalQuery.toLowerCase().trim();
      const filtered = insights.filter((i) => {
        const titleMatch = i.title.toLowerCase().includes(q);
        const notesMatch = i.notes ? i.notes.toLowerCase().includes(q) : false;
        const textMatch = i.highlightText.toLowerCase().includes(q);
        const convoMatch = i.conversationTitle.toLowerCase().includes(q);
        const coll = collections.find(c => c.id === i.collectionId);
        const collMatch = coll ? coll.name.toLowerCase().includes(q) : false;

        // Context/Paragraph matching
        const contextMatch =
          (i.previousParagraph || i.contextBefore || '').toLowerCase().includes(q) ||
          (i.highlightedParagraph || '').toLowerCase().includes(q) ||
          (i.nextParagraph || i.contextAfter || '').toLowerCase().includes(q);

        return titleMatch || notesMatch || textMatch || convoMatch || collMatch || contextMatch;
      });

      // Sort: score first, then pinned first, then by date descending
      return [...filtered].sort((a, b) => {
        const scoreA = getSearchPriority(a);
        const scoreB = getSearchPriority(b);
        if (scoreA !== scoreB) {
          return scoreB - scoreA;
        }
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
            (i.notes && i.notes.toLowerCase().includes(lq)) ||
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

    // Sort: score first (if searching locally), then pinned first (unless already viewing 'pinned' where all are pinned), then by date descending
    return [...filtered].sort((a, b) => {
      const isSearchingLocally = activeView.type === 'collection' && localQuery.trim() !== '';
      if (isSearchingLocally) {
        const scoreA = getSearchPriority(a);
        const scoreB = getSearchPriority(b);
        if (scoreA !== scoreB) {
          return scoreB - scoreA;
        }
      }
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
            chrome.tabs.sendMessage(tab.id, { type: 'INSIGHTVAULT_HIGHLIGHTS_RELOAD' }).catch(() => { });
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
                chrome.tabs.sendMessage(tab.id, { type: 'INSIGHTVAULT_HIGHLIGHTS_RELOAD' }).catch(() => { });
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
      contextBefore: insight.contextBefore,
      contextAfter: insight.contextAfter,
      previousParagraph: insight.previousParagraph,
      nextParagraph: insight.nextParagraph,
    });
  }

  async function handleUpdateInsight(e: React.FormEvent) {
    e.preventDefault();
    if (!editingInsight || !editingInsight.id) return;
    try {
      await updateInsight(editingInsight.id, {
        title: editingInsight.title.trim(),
        notes: editingInsight.notes?.trim()
      });
      setEditingInsight(null);
      await refresh();
      showToast('Insight updated');
    } catch (err) {
      console.error(err);
      showToast('Failed to update insight');
    }
  }

  function downloadFile(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    if (typeof chrome !== 'undefined' && chrome.downloads && chrome.downloads.download) {
      chrome.downloads.download({
        url: url,
        filename: filename,
        conflictAction: 'uniquify'
      }, () => {
        URL.revokeObjectURL(url);
      });
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 100);
    }
  }

  function generatePDF(viewName: string, insightsToExport: Insight[]) {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const margin = 20;
    const pageWidth = 210;
    const pageHeight = 297;
    const maxLineWidth = pageWidth - 2 * margin; // 170mm

    const formattedDate = new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    // Simple markdown bold parser
    function markdownToHtml(text: string): string {
      return text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    }

    // jsPDF standard fonts don't support emojis; strip them to prevent garbage output
    function stripEmojis(str: string): string {
      return str ? str.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}\u{1F900}-\u{1F9FF}]/gu, '') : '';
    }

    interface TextRun {
      text: string;
      isBold: boolean;
      isItalic: boolean;
      color?: [number, number, number];
    }

    // Extract inline text runs with style and syntax color information from DOM node
    function getRuns(node: Node): TextRun[] {
      const runs: TextRun[] = [];

      function getClassColor(classes: string): [number, number, number] | undefined {
        if (!classes) return undefined;
        const list = classes.split(/\s+/);
        for (const cls of list) {
          if (cls === 'hljs-comment' || cls === 'hljs-quote') return [100, 116, 139]; // slate-500
          if (cls === 'hljs-keyword' || cls === 'hljs-selector-tag') return [217, 70, 239]; // magenta/purple
          if (cls === 'hljs-number' || cls === 'hljs-literal' || cls === 'hljs-variable') return [14, 165, 233]; // sky blue
          if (cls === 'hljs-string' || cls === 'hljs-regexp') return [16, 185, 129]; // emerald green
          if (cls === 'hljs-title' || cls.startsWith('hljs-title')) return [37, 99, 235]; // blue
          if (cls === 'hljs-built_in') return [13, 148, 136]; // teal
          if (cls === 'hljs-params' || cls === 'hljs-attr') return [249, 115, 22]; // orange
          if (cls === 'hljs-type') return [99, 102, 241]; // indigo
        }
        return undefined;
      }

      function traverse(n: Node, isBold = false, isItalic = false, parentColor?: [number, number, number]) {
        if (n.nodeType === Node.TEXT_NODE) {
          const text = stripEmojis(n.textContent || '');
          if (text) {
            runs.push({ text, isBold, isItalic, color: parentColor });
          }
        } else if (n.nodeType === Node.ELEMENT_NODE) {
          const el = n as HTMLElement;
          const tagName = el.tagName.toLowerCase();

          // Safely extract raw LaTeX from KaTeX elements to avoid garbled text and jsPDF crashes
          if (el.classList.contains('katex')) {
            const annotation = el.querySelector('annotation[encoding="application/x-tex"]');
            if (annotation && annotation.textContent) {
              runs.push({ text: ` [Math: ${annotation.textContent}] `, isBold: false, isItalic: true, color: parentColor });
            }
            return; // Skip traversing the complex HTML/MathML children
          }

          // Skip hidden elements and SVGs
          if (el.classList.contains('sr-only') || tagName === 'svg') {
            return;
          }

          let bold = isBold || tagName === 'strong' || tagName === 'b';
          let italic = isItalic || tagName === 'em' || tagName === 'i';

          if (el.classList.contains('hljs-comment')) {
            italic = true;
          }
          if (el.classList.contains('hljs-keyword')) {
            bold = true;
          }

          const elColor = getClassColor(el.className) || parentColor;

          for (let i = 0; i < el.childNodes.length; i++) {
            traverse(el.childNodes[i], bold, italic, elColor);
          }
        }
      }
      traverse(node);
      return runs;
    }

    // Measure wrapped height of a paragraph of text runs, preserving explicit newlines
    function measureRunsHeight(
      runs: TextRun[],
      width: number,
      lineHeight: number,
      isCode = false
    ): number {
      let currentX = 0;
      let height = lineHeight;
      interface WordRun {
        text: string;
        isBold: boolean;
        isItalic: boolean;
        isSpace: boolean;
        isNewline?: boolean;
      }
      const wordRuns: WordRun[] = [];
      for (const run of runs) {
        const lines = run.text.split('\n');
        lines.forEach((line, lineIdx) => {
          if (lineIdx > 0) {
            wordRuns.push({
              text: '\n',
              isBold: run.isBold,
              isItalic: run.isItalic,
              isSpace: true,
              isNewline: true
            });
          }
          const parts = line.split(/(\s+)/);
          for (const part of parts) {
            if (!part) continue;
            wordRuns.push({
              text: part,
              isBold: run.isBold,
              isItalic: run.isItalic,
              isSpace: /^\s+$/.test(part)
            });
          }
        });
      }
      for (const wr of wordRuns) {
        if (wr.isNewline) {
          currentX = 0;
          height += lineHeight;
          continue;
        }

        const style = wr.isBold && wr.isItalic ? 'bolditalic' : wr.isBold ? 'bold' : wr.isItalic ? 'italic' : 'normal';
        doc.setFont('Helvetica', style);
        const wordWidth = doc.getTextWidth(wr.text);

        if (!isCode && wr.isSpace && currentX === 0) {
          continue;
        }
        if (currentX + wordWidth > width) {
          currentX = 0;
          height += lineHeight;
          if (!isCode && wr.isSpace) {
            continue;
          }
        }
        currentX += wordWidth;
      }
      return height;
    }

    // Render HTML Table inside PDF callout box
    function drawHTMLTable(
      tableEl: HTMLTableElement,
      startY: number,
      width: number
    ): number {
      const cellPadding = 2; // mm
      const cellFontSize = 9;
      const cellLineHeight = 4.5;
      const pageMargin = 20;

      const rows = Array.from(tableEl.querySelectorAll('tr'));
      if (rows.length === 0) return startY;

      let maxCols = 0;
      rows.forEach(row => {
        const cells = Array.from(row.querySelectorAll('td, th'));
        if (cells.length > maxCols) maxCols = cells.length;
      });

      if (maxCols === 0) return startY;

      const colWidth = width / maxCols;
      let y = startY;

      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx];
        const cells = Array.from(row.querySelectorAll('td, th'));
        const isHeader = row.querySelector('th') !== null || rIdx === 0;

        const cellLines: string[][] = [];
        let maxCellHeight = 0;

        doc.setFontSize(cellFontSize);

        for (let cIdx = 0; cIdx < maxCols; cIdx++) {
          const cell = cells[cIdx];
          const cellText = cell ? (cell.textContent || '') : '';
          doc.setFont('Helvetica', isHeader ? 'bold' : 'normal');
          const lines = doc.splitTextToSize(cellText, colWidth - cellPadding * 2);
          cellLines.push(lines);
          const height = lines.length * cellLineHeight;
          if (height > maxCellHeight) maxCellHeight = height;
        }

        const rowHeight = maxCellHeight + cellPadding * 2;

        if (y + rowHeight > pageHeight - pageMargin) {
          doc.addPage();
          y = pageMargin;
        }

        for (let cIdx = 0; cIdx < maxCols; cIdx++) {
          const cell = cells[cIdx];
          if (!cell) continue;
          const x = margin + 4 + cIdx * colWidth;

          doc.saveGraphicsState();
          if (isHeader) {
            doc.setFillColor(241, 245, 249); // #f1f5f9
            doc.rect(x, y, colWidth, rowHeight, 'F');
          } else if (rIdx % 2 === 1) {
            doc.setFillColor(250, 250, 250); // Zebra striping
            doc.rect(x, y, colWidth, rowHeight, 'F');
          }

          doc.setDrawColor(226, 232, 240); // #e2e8f0
          doc.setLineWidth(0.2);
          doc.rect(x, y, colWidth, rowHeight, 'S');
          doc.restoreGraphicsState();

          doc.setTextColor(30, 41, 59);
          doc.setFont('Helvetica', isHeader ? 'bold' : 'normal');
          const lines = cellLines[cIdx];
          let textY = y + cellPadding + 3;
          lines.forEach(line => {
            doc.text(line, x + cellPadding, textY);
            textY += cellLineHeight;
          });
        }
        y += rowHeight;
      }

      return y;
    }

    // Helper to print callout box and return new y position
    function drawCalloutBox(
      label: string,
      htmlContent: string,
      startY: number,
      isNotes: boolean
    ): number {
      const labelColor = isNotes ? [180, 83, 9] : [15, 118, 110]; // #b45309 vs #0f766e
      const borderColor = isNotes ? [217, 119, 6] : [13, 148, 136]; // #d97706 vs #0d9488
      const fillColor = isNotes ? [255, 251, 235] : [240, 253, 250]; // #fffbeb vs #f0fdfa

      const innerWidth = maxLineWidth - 8; // 162mm
      const labelHeight = 6;
      const topPadding = 6;
      const bottomPadding = 6;
      const cellFontSize = 9;

      // 1. Normalize and parse HTML
      const contentHtml = markdownToHtml(htmlContent);
      const parser = new DOMParser();
      const parsed = parser.parseFromString(contentHtml, 'text/html');
      const body = parsed.body;

      // 2. Identify blocks
      interface Block {
        type: 'table' | 'text' | 'list-item';
        el: HTMLElement | Node;
        height: number;
        runs?: TextRun[];
        prefix?: string;
        indentSize?: number;
        isCode?: boolean;
      }
      const blocks: Block[] = [];
      const childNodes = Array.from(body.childNodes);

      // Recursive helper to parse nested list structures
      function parseList(
        listEl: HTMLElement,
        indentLevel: number,
        listType: 'ul' | 'ol'
      ) {
        const children = Array.from(listEl.childNodes);
        let itemIndex = 1;

        children.forEach(child => {
          if (child.nodeType !== Node.ELEMENT_NODE) return;
          const el = child as HTMLElement;
          if (el.tagName.toLowerCase() !== 'li') return;

          const prefix = listType === 'ul' ? '• ' : `${itemIndex}. `;
          itemIndex++;

          const liClone = el.cloneNode(true) as HTMLElement;
          const nestedLists = Array.from(liClone.querySelectorAll('ul, ol'));
          nestedLists.forEach(nl => nl.remove());

          const runs = getRuns(liClone);
          if (runs.length > 0) {
            const indentSize = 6 + indentLevel * 6; // 6mm indentation per level
            const textHeight = measureRunsHeight(runs, innerWidth - indentSize, 5);
            blocks.push({
              type: 'list-item',
              el,
              height: textHeight,
              runs,
              prefix,
              indentSize
            });
          }

          const directNestedLists = Array.from(el.childNodes).filter(
            n => n.nodeType === Node.ELEMENT_NODE &&
              ((n as HTMLElement).tagName.toLowerCase() === 'ul' || (n as HTMLElement).tagName.toLowerCase() === 'ol')
          ) as HTMLElement[];

          directNestedLists.forEach(nestedList => {
            const nestedType = nestedList.tagName.toLowerCase() as 'ul' | 'ol';
            parseList(nestedList, indentLevel + 1, nestedType);
          });
        });
      }

      function processNodeForBlocks(node: Node) {
        if (node.nodeType !== Node.ELEMENT_NODE) {
          const runs = getRuns(node);
          if (runs.length > 0) {
            const height = measureRunsHeight(runs, innerWidth, 5, false);
            blocks.push({ type: 'text', el: node, height, runs });
          }
          return;
        }

        const el = node as HTMLElement;
        const tagName = el.tagName.toLowerCase();

        if (tagName === 'table') {
          const tableEl = el as HTMLTableElement;
          const rows = Array.from(tableEl.querySelectorAll('tr'));
          let tableHeight = 0;
          rows.forEach((row, rIdx) => {
            const cells = Array.from(row.querySelectorAll('td, th'));
            let maxCellHeight = 0;
            const isHeader = row.querySelector('th') !== null || rIdx === 0;
            cells.forEach(cell => {
              const text = stripEmojis(cell.textContent || '');
              doc.setFont('Helvetica', isHeader ? 'bold' : 'normal');
              doc.setFontSize(cellFontSize);
              const colWidth = innerWidth / (cells.length || 1);
              const lines = doc.splitTextToSize(text, colWidth - 4);
              const h = lines.length * 4.5;
              if (h > maxCellHeight) maxCellHeight = h;
            });
            tableHeight += maxCellHeight + 4;
          });
          blocks.push({ type: 'table', el: tableEl, height: tableHeight });
        } else if (tagName === 'ul' || tagName === 'ol') {
          parseList(el, 0, tagName as 'ul' | 'ol');
        } else if (tagName === 'pre' || tagName === 'code' || el.classList.contains('hljs') || el.querySelector('pre, code') !== null) {
          const runs = getRuns(node);
          if (runs.length > 0) {
            const height = measureRunsHeight(runs, innerWidth, 5, true);
            blocks.push({ type: 'text', el: node, height, runs, isCode: true });
          }
        } else if (tagName === 'div' || tagName === 'section' || tagName === 'article') {
          // It's a generic container, recurse to find hidden tables or lists
          Array.from(el.childNodes).forEach(processNodeForBlocks);
        } else {
          // Standard text block like p, h1, span, etc
          const runs = getRuns(node);
          if (runs.length > 0) {
            const height = measureRunsHeight(runs, innerWidth, 5, false);
            blocks.push({ type: 'text', el: node, height, runs });
          }
        }
      }

      childNodes.forEach(processNodeForBlocks);

      // 3. Group blocks into page segments
      interface PageSegment {
        blocks: typeof blocks;
        height: number;
      }
      const segments: PageSegment[] = [];
      let currentSegmentBlocks: typeof blocks = [];
      let currentSegmentHeight = labelHeight + topPadding;

      blocks.forEach(block => {
        if (currentSegmentHeight + block.height > (pageHeight - 2 * margin) && currentSegmentBlocks.length > 0) {
          segments.push({
            blocks: currentSegmentBlocks,
            height: currentSegmentHeight + bottomPadding
          });
          currentSegmentBlocks = [block];
          currentSegmentHeight = block.height;
        } else {
          currentSegmentBlocks.push(block);
          currentSegmentHeight += block.height + 4;
        }
      });

      if (currentSegmentBlocks.length > 0) {
        segments.push({
          blocks: currentSegmentBlocks,
          height: currentSegmentHeight + bottomPadding
        });
      }

      // 4. Draw segments page-by-page
      let y = startY;

      segments.forEach((seg, sIdx) => {
        if (sIdx === 0 && y + seg.height > pageHeight - margin && y > margin + 15) {
          doc.addPage();
          y = margin;
        } else if (sIdx > 0) {
          doc.addPage();
          y = margin;
        }

        const boxStartY = y;

        doc.saveGraphicsState();
        doc.setFillColor(fillColor[0], fillColor[1], fillColor[2]);
        doc.rect(margin, boxStartY, maxLineWidth, seg.height, 'F');
        doc.setFillColor(borderColor[0], borderColor[1], borderColor[2]);
        doc.rect(margin, boxStartY, 1.2, seg.height, 'F');
        doc.restoreGraphicsState();

        let blockY = boxStartY + topPadding;

        if (sIdx === 0) {
          doc.setFont('Helvetica', 'bold');
          doc.setFontSize(9);
          doc.setTextColor(labelColor[0], labelColor[1], labelColor[2]);
          doc.text(label, margin + 4, blockY + 3);
          blockY += labelHeight;
        }

        seg.blocks.forEach(block => {
          if (block.type === 'table') {
            const tableEl = block.el as HTMLTableElement;
            blockY = drawHTMLTable(tableEl, blockY, innerWidth);
          } else {
            const runs = block.runs || [];
            const isListItem = block.type === 'list-item';
            const prefix = block.prefix || '';
            const indentSize = block.indentSize || 0;
            const isCode = block.isCode || false;

            interface WordRun {
              text: string;
              isBold: boolean;
              isItalic: boolean;
              isSpace: boolean;
              isNewline?: boolean;
              color?: [number, number, number];
            }
            const wordRuns: WordRun[] = [];
            runs.forEach(run => {
              const lines = run.text.split('\n');
              lines.forEach((line, lineIdx) => {
                if (lineIdx > 0) {
                  wordRuns.push({
                    text: '\n',
                    isBold: run.isBold,
                    isItalic: run.isItalic,
                    isSpace: true,
                    isNewline: true,
                    color: run.color
                  });
                }
                const parts = line.split(/(\s+)/);
                parts.forEach(part => {
                  if (!part) return;
                  wordRuns.push({
                    text: part,
                    isBold: run.isBold,
                    isItalic: run.isItalic,
                    isSpace: /^\s+$/.test(part),
                    color: run.color
                  });
                });
              });
            });

            const startX = margin + 4 + indentSize;
            const wrapWidth = innerWidth - indentSize;
            let currentX = startX;

            doc.setFontSize(10);
            doc.setTextColor(30, 41, 59);

            if (isListItem && prefix) {
              doc.setFont('Helvetica', 'bold');
              doc.text(prefix, startX - 6, blockY + 3);
            }

            for (const wr of wordRuns) {
              if (wr.isNewline) {
                currentX = startX;
                blockY += 5;
                continue;
              }

              const style = wr.isBold && wr.isItalic ? 'bolditalic' : wr.isBold ? 'bold' : wr.isItalic ? 'italic' : 'normal';
              doc.setFont('Helvetica', style);

              if (wr.color) {
                doc.setTextColor(wr.color[0], wr.color[1], wr.color[2]);
              } else {
                doc.setTextColor(30, 41, 59);
              }

              const wordWidth = doc.getTextWidth(wr.text);

              if (!isCode && wr.isSpace && currentX === startX) {
                continue;
              }

              if (currentX + wordWidth > startX + wrapWidth) {
                currentX = startX;
                blockY += 5;
              }

              doc.text(wr.text, currentX, blockY + 3);
              currentX += wordWidth;
            }
            blockY += block.height;
          }
          blockY += 4;
        });

        y = boxStartY + seg.height;
      });

      return y;
    }

    // 1. Draw Page Header (Collection Info)
    let y = margin;

    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42); // #0f172a
    const headerTitleLines = doc.splitTextToSize(viewName.toUpperCase(), maxLineWidth);
    for (let i = 0; i < headerTitleLines.length; i++) {
      doc.text(headerTitleLines[i], margin, y + 5);
      y += 7;
    }
    y += 2;

    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139); // #64748b
    doc.text('INSIGHTVAULT STUDY NOTES', margin, y + 3);

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(148, 163, 184); // #94a3b8
    const metaStr = `Exported: ${formattedDate} • ${insightsToExport.length} insight${insightsToExport.length === 1 ? '' : 's'}`;
    doc.text(metaStr, pageWidth - margin - doc.getTextWidth(metaStr), y + 3);
    y += 7;

    doc.setDrawColor(226, 232, 240); // #e2e8f0
    doc.setLineWidth(0.5);
    doc.line(margin, y, pageWidth - margin, y);
    y += 10;

    // 2. Draw Insight Cards
    insightsToExport.forEach((insight, index) => {
      const titleText = `${index + 1}. ${insight.title}`;
      const sourceText = insight.conversationTitle
        ? `Source: ${insight.conversationTitle} • Saved: ${new Date(insight.createdAt).toLocaleDateString()}`
        : `Saved: ${new Date(insight.createdAt).toLocaleDateString()}`;

      const titleLines = doc.splitTextToSize(titleText, maxLineWidth);
      const titleHeight = titleLines.length * 6;

      const sourceLines = doc.splitTextToSize(sourceText, maxLineWidth);
      const sourceHeight = sourceLines.length * 4;

      if (y + titleHeight + sourceHeight + 15 > pageHeight - margin) {
        doc.addPage();
        y = margin;
      }

      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42); // #0f172a
      for (let i = 0; i < titleLines.length; i++) {
        doc.text(titleLines[i], margin, y + 5);
        y += 6;
      }
      y += 2;

      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(148, 163, 184); // #94a3b8
      for (let i = 0; i < sourceLines.length; i++) {
        doc.text(sourceLines[i], margin, y + 3);
        y += 4;
      }
      y += 4;

      if (insight.notes && insight.notes.trim() !== '') {
        y = drawCalloutBox('My Notes', insight.notes, y, true);
        y += 5;
      }

      if (insight.isCode) {
        // ── Code block PDF renderer ──────────────────────────────────────────
        const langLabel = getLanguageLabel(insight.codeLanguage || '');
        const codeText = insight.highlightText;
        const codeLines = codeText.split('\n');

        const codeFontSize = 8.5;
        const codeLineHeight = 4.2;
        const codePaddingH = 5;
        const codePaddingV = 4;
        const headerHeight = 7;
        const innerCodeWidth = maxLineWidth - 2;

        // Measure total height
        let totalCodeHeight = headerHeight + codePaddingV;
        doc.setFontSize(codeFontSize);
        doc.setFont('Courier', 'normal');
        for (const line of codeLines) {
          const wrapped = doc.splitTextToSize(line || ' ', innerCodeWidth - codePaddingH * 2);
          totalCodeHeight += wrapped.length * codeLineHeight;
        }
        totalCodeHeight += codePaddingV;

        if (y + totalCodeHeight > pageHeight - margin) {
          doc.addPage();
          y = margin;
        }

        // Label
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(20, 184, 166); // teal-500
        doc.text('CODE SNIPPET', margin, y + 4);
        y += 6;

        const boxTop = y;

        // Dark background
        doc.saveGraphicsState();
        doc.setFillColor(13, 17, 23); // #0d1117
        doc.roundedRect(margin, boxTop, maxLineWidth, totalCodeHeight, 2, 2, 'F');

        // Header strip
        doc.setFillColor(22, 27, 34); // slightly lighter
        doc.roundedRect(margin, boxTop, maxLineWidth, headerHeight, 2, 2, 'F');
        doc.rect(margin, boxTop + headerHeight / 2, maxLineWidth, headerHeight / 2, 'F'); // square off bottom

        // Language label in header
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(125, 211, 252); // sky-300
        doc.text(langLabel || 'Code', margin + codePaddingH, boxTop + 4.5);
        doc.restoreGraphicsState();

        // Code lines
        let codeY = boxTop + headerHeight + codePaddingV;
        doc.setFont('Courier', 'normal');
        doc.setFontSize(codeFontSize);
        doc.setTextColor(226, 232, 240); // slate-200

        for (const line of codeLines) {
          const wrapped = doc.splitTextToSize(line || ' ', innerCodeWidth - codePaddingH * 2);
          for (const wrappedLine of wrapped) {
            if (codeY > pageHeight - margin - codeLineHeight) {
              doc.addPage();
              codeY = margin;
            }
            doc.text(wrappedLine, margin + codePaddingH, codeY);
            codeY += codeLineHeight;
          }
        }

        y = boxTop + totalCodeHeight + 12;
      } else {
        const highlightContent = insight.highlightHtml || insight.highlightText;
        y = drawCalloutBox('Highlighted Insight', highlightContent, y, false);
        y += 12;
      }
    });

    const cleanFilename = viewName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const pdfBlob = doc.output('blob');
    downloadFile(pdfBlob, `study-notes-${cleanFilename || 'collection'}.pdf`);
  }

  function handleExportSingleStudyNotes(insight: Insight) {
    let content = '================================================\n';
    content += `${insight.title}\n\n`;
    content += `Highlighted Insight\n\n`;
    content += `${insight.highlightText}\n`;

    if (insight.notes && insight.notes.trim() !== '') {
      content += `\nMy Notes\n\n`;
      content += `${insight.notes}\n`;
    }
    content += '================================================\n';

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const filename = insight.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    downloadFile(blob, `study-note-${filename || 'insight'}.txt`);
  }

  function handleExportSinglePDF(insight: Insight) {
    generatePDF(insight.title, [insight]);
  }

  function handleExportCollectionStudyNotes() {
    if (displayedInsights.length === 0) {
      showToast('No insights to export');
      return;
    }

    let content = '';
    displayedInsights.forEach((insight, idx) => {
      if (idx > 0) content += '\n';
      content += '================================================\n';
      content += `${insight.title}\n\n`;
      content += `Highlighted Insight\n\n`;
      content += `${insight.highlightText}\n`;

      if (insight.notes && insight.notes.trim() !== '') {
        content += `\nMy Notes\n\n`;
        content += `${insight.notes}\n`;
      }
      content += '================================================\n';
    });

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });

    let viewName = 'vault';
    if (activeView.type === 'collection' && activeCollection) {
      viewName = activeCollection.name;
    } else if (activeView.type === 'pinned') {
      viewName = 'pinned';
    } else if (activeView.type === 'recent') {
      viewName = 'recent';
    }

    const filename = viewName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    downloadFile(blob, `study-notes-${filename || 'collection'}.txt`);
  }

  function handleExportCollectionPDF() {
    if (displayedInsights.length === 0) {
      showToast('No insights to export');
      return;
    }
    let viewName = 'Vault';
    if (activeView.type === 'collection' && activeCollection) {
      viewName = activeCollection.name;
    } else if (activeView.type === 'pinned') {
      viewName = 'Pinned Insights';
    } else if (activeView.type === 'recent') {
      viewName = 'Recent Insights';
    }
    generatePDF(viewName, displayedInsights);
  }

  function renderHeaderActions(canManage: boolean) {
    if (displayedInsights.length === 0) return null;

    return (
      <div className="flex items-center gap-2">
        {/* Export Notes Dropdown Button (Hidden in compact layout, visible in wide layout) */}
        <div className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsHeaderExportDropdownOpen(!isHeaderExportDropdownOpen);
              setIsHeaderDropdownOpen(false); // Close other header dropdown
            }}
            className="direct-export-pdf-btn flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 bg-teal-50 border border-teal-200 text-teal-700 rounded-lg hover:bg-teal-100 transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500"
            aria-haspopup="true"
            aria-expanded={isHeaderExportDropdownOpen}
          >
            <span>Export Notes</span>
            <svg className={`w-3.5 h-3.5 text-teal-600 transition-transform duration-200 ${isHeaderExportDropdownOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {isHeaderExportDropdownOpen && (
            <div className="absolute right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 w-48 z-40 flex flex-col text-left animate-menu">
              {/* Option: View Export Preview */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsHeaderExportDropdownOpen(false);
                  setIsPreviewOpen(true);
                }}
                className="dropdown-export-preview-item px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 font-semibold transition-colors w-full text-left flex items-center gap-2"
              >
                <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
                View Export Preview
              </button>

              {/* Option: Export Study Notes (PDF) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsHeaderExportDropdownOpen(false);
                  handleExportCollectionPDF();
                }}
                className="dropdown-export-pdf-item px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 font-semibold transition-colors w-full text-left flex items-center gap-2"
              >
                <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                Export Study Notes (PDF)
              </button>

              {/* Option: Export Study Notes (TXT) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsHeaderExportDropdownOpen(false);
                  handleExportCollectionStudyNotes();
                }}
                className="dropdown-export-txt-item px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 font-semibold transition-colors w-full text-left flex items-center gap-2"
              >
                <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Export Study Notes (TXT)
              </button>
            </div>
          )}
        </div>

        {/* Overflow Menu Trigger (Three dots hamburger menu) */}
        {/* Rendered either if folder can be managed, or if screen is compact (to access compact-only export items) */}
        {(canManage || true) && (
          <div className={`relative ${!canManage ? 'compact-only-trigger' : ''}`}>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsHeaderDropdownOpen(!isHeaderDropdownOpen);
                setIsHeaderExportDropdownOpen(false); // Close export dropdown
              }}
              className="header-overflow-trigger p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500 hover:text-slate-800 transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500"
              aria-haspopup="true"
              aria-expanded={isHeaderDropdownOpen}
              aria-label="Collection menu"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 5v.01M12 12v.01M12 19v.01" />
              </svg>
            </button>
            {isHeaderDropdownOpen && (
              <div className="absolute right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 w-48 z-40 flex flex-col text-left animate-menu">
                {/* Compact-only export options */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsHeaderDropdownOpen(false);
                    setIsPreviewOpen(true);
                  }}
                  className="compact-only-item px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 font-semibold transition-colors w-full text-left flex items-center gap-2"
                >
                  <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                  View Export Preview
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsHeaderDropdownOpen(false);
                    handleExportCollectionPDF();
                  }}
                  className="compact-only-item px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 font-semibold transition-colors w-full text-left flex items-center gap-2"
                >
                  <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                  Export Study Notes (PDF)
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsHeaderDropdownOpen(false);
                    handleExportCollectionStudyNotes();
                  }}
                  className="compact-only-item px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 font-semibold transition-colors w-full text-left flex items-center gap-2"
                >
                  <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  Export Study Notes (TXT)
                </button>

                {/* Divider (only if canManage is true to separate folder actions from exports in compact view) */}
                {canManage && (
                  <div className="compact-only-item border-t border-slate-100 my-1"></div>
                )}

                {/* Dropdown: Rename Folder */}
                {canManage && activeCollection && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsHeaderDropdownOpen(false);
                      setIsEditingCollectionName(true);
                      setEditedName(activeCollection.name);
                    }}
                    className="dropdown-rename-item px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 font-semibold transition-colors w-full text-left flex items-center gap-2"
                  >
                    <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                    </svg>
                    Rename Folder
                  </button>
                )}

                {/* Dropdown: Delete Folder */}
                {canManage && activeCollection && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsHeaderDropdownOpen(false);
                      handleDeleteCollectionClick();
                    }}
                    className="dropdown-delete-item px-3.5 py-2 text-xs text-red-600 hover:bg-red-50 font-semibold transition-colors w-full text-left flex items-center gap-2"
                  >
                    <svg className="w-3.5 h-3.5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Delete Folder
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Backup handlers
  async function handleExport() {
    const json = await exportVault();
    const blob = new Blob([json], { type: 'application/json' });
    downloadFile(blob, `insightvault-export-${new Date().toISOString().slice(0, 10)}.json`);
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
      <div
        className={`bg-white border-r border-slate-200 flex flex-col justify-between h-full transition-all duration-300 ease-in-out flex-shrink-0 ${isSidebarCollapsed ? 'w-0 border-r-0 opacity-0 pointer-events-none' : 'w-64'
          }`}
        style={{ overflow: 'hidden' }}
      >
        {/* Top Navigation */}
        <div className="flex-grow overflow-y-auto py-5 flex flex-col gap-5">
          {/* Logo & Header */}
          <div className="px-5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="icons/icon48.png" className="w-7 h-7 flex-shrink-0 object-contain" alt="InsightVault Logo" />
              <h1 className="text-base font-bold text-slate-900 tracking-tight truncate">InsightVault</h1>
            </div>
            <button
              onClick={() => setIsSidebarCollapsed(true)}
              className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors focus:outline-none focus:ring-1 focus:ring-teal-500 flex-shrink-0"
              title="Collapse Sidebar"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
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
                  className={`flex-1 text-xs border rounded px-2.5 py-1 focus:outline-none focus:ring-1 transition-all ${inputError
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
                    className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${isActive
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
              className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${activeView.type === 'pinned' && globalQuery.trim() === ''
                ? 'bg-amber-50 text-amber-700 font-semibold'
                : 'text-slate-600 hover:bg-slate-50'
                }`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <PinIcon active={activeView.type === 'pinned' && globalQuery.trim() === ''} />
                <span>Pinned Insights</span>
              </div>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${activeView.type === 'pinned' && globalQuery.trim() === ''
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
              className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${activeView.type === 'recent' && globalQuery.trim() === ''
                ? 'bg-slate-100 text-slate-900 font-semibold'
                : 'text-slate-600 hover:bg-slate-50'
                }`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <RecentIcon />
                <span>Recent Insights</span>
              </div>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${activeView.type === 'recent' && globalQuery.trim() === ''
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
        <div className="px-6 py-4.5 bg-white border-b border-slate-200 flex flex-col gap-3 relative z-30">
          <div className="flex items-center justify-between gap-4">
            {isSidebarCollapsed && (
              <button
                onClick={() => setIsSidebarCollapsed(false)}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500 hover:text-slate-800 transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 flex-shrink-0 animate-fade-in"
                title="Expand Sidebar"
              >
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            {/* Title / Action headers */}
            <div className="flex-grow min-w-0">
              {globalQuery.trim() !== '' ? (
                <div className="flex items-center justify-between gap-4 w-full">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">Search Results</h2>
                    <p className="text-xs text-slate-400">Found {displayedInsights.length} matching insights</p>
                  </div>
                  {renderHeaderActions(false)}
                </div>
              ) : activeView.type === 'collection' && activeCollection ? (
                <div className="flex items-center justify-between gap-4 w-full">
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
                    <div className="flex items-center justify-between gap-4 w-full animate-fade-in">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <h2
                          className="text-base font-bold text-slate-900 cursor-context-menu break-words"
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

                      {renderHeaderActions(activeCollection.id !== 'my-insights')}
                    </div>
                  )}
                </div>
              ) : activeView.type === 'pinned' ? (
                <div className="flex items-center justify-between gap-4 w-full">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">Pinned Insights</h2>
                    <p className="text-xs text-slate-400">{displayedInsights.length} pinned insights</p>
                  </div>
                  {renderHeaderActions(false)}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-4 w-full">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">Recent Insights</h2>
                    <p className="text-xs text-slate-400">{displayedInsights.length} insights total</p>
                  </div>
                  {renderHeaderActions(false)}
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
            (globalQuery.trim() !== '' || localQuery.trim() !== '') ? (
              <div className="text-center py-20 flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                  <SearchIcon />
                </div>
                <p className="text-sm font-medium text-slate-500">
                  {globalQuery.trim() !== ''
                    ? 'No matching insights found in vault.'
                    : 'No matching insights inside this collection.'}
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center mt-12 px-8 text-center group cursor-default">
                {/* Floating SVG Wrapper - Scales up and glows brighter on hover */}
                <div className="animate-float mb-6 relative transition-transform duration-500 ease-out group-hover:scale-110">
                  {/* Background glow that intensifies on hover */}
                  <div className="absolute inset-0 bg-teal-300 blur-2xl opacity-20 rounded-full transition-opacity duration-500 group-hover:opacity-40" />
                  
                  {/* Premium Gemstone/Prism SVG */}
                  <svg className="w-20 h-20 text-teal-400 relative drop-shadow-sm transition-colors duration-500 group-hover:text-teal-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v4m0 10v4m8-12l-4 2M4 7l4 2m8 6l4 2M4 17l4-2" />
                  </svg>
                </div>

                <h3 className="text-xl font-bold text-slate-800 mb-3 font-sans tracking-tight transition-colors duration-500 group-hover:text-teal-900">
                  It’s quiet in here... too quiet.
                </h3>
                
                <p className="text-[13px] text-slate-500 leading-relaxed max-w-[260px]">
                  Stop scrolling to find old answers. Highlight the answer that makes you say <span className="italic font-bold text-transparent bg-clip-text bg-gradient-to-r from-teal-500 to-blue-500 transition-all duration-300 inline-block group-hover:scale-110 group-hover:-rotate-3">"Wow"</span> and save it right here.
                </p>
              </div>
            )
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
                  onEdit={setEditingInsight}
                  onExportPDF={handleExportSinglePDF}
                  onExportTXT={handleExportSingleStudyNotes}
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
              {/* Insight Title */}
              <div className="text-base font-extrabold text-slate-900 leading-snug">
                {viewingContextInsight.title}
              </div>

              {/* My Notes (if available) - placed ABOVE Highlighted Insight */}
              {viewingContextInsight.notes && (
                <div className="flex flex-col gap-1.5 animate-fade-in">
                  <span className="text-[9px] uppercase font-bold tracking-wider text-amber-600">My Notes</span>
                  <div className="text-xs text-slate-700 bg-amber-50/60 border border-amber-100/70 rounded-xl p-4 leading-relaxed whitespace-pre-wrap">
                    {viewingContextInsight.notes}
                  </div>
                </div>
              )}

              {/* Highlighted Insight */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[9px] uppercase font-bold tracking-wider text-teal-600">Highlighted Insight</span>
                {viewingContextInsight.isCode ? (
                  <CodeBlock
                    highlightText={viewingContextInsight.highlightText}
                    highlightHtml={viewingContextInsight.highlightHtml}
                    language={viewingContextInsight.codeLanguage}
                  />
                ) : viewingContextInsight.highlightHtml ? (
                  <div
                    className="text-xs text-slate-800 leading-relaxed font-semibold bg-teal-50/40 border-l-4 border-teal-500 p-4 rounded-r-xl shadow-sm ring-1 ring-teal-500/10 hover:shadow-md transition-shadow duration-200 insightvault-rich-content"
                    dangerouslySetInnerHTML={{ __html: viewingContextInsight.highlightHtml }}
                  />
                ) : (
                  <div className="text-xs text-slate-800 leading-relaxed font-semibold bg-teal-50/40 border-l-4 border-teal-500 p-4 rounded-r-xl shadow-sm ring-1 ring-teal-500/10 hover:shadow-md transition-shadow duration-200 whitespace-pre-wrap">
                    {viewingContextInsight.highlightText}
                  </div>
                )}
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
                  Take Me There
                </button>
              ) : (
                <button
                  onClick={() => {
                    setViewingContextInsight(null);
                    handleOpenContext(viewingContextInsight);
                  }}
                  className="flex-1 text-xs font-semibold px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg transition-colors shadow-sm text-center"
                >
                  Take Me There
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

      {/* View Export Preview Modal */}
      {isPreviewOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full flex flex-col max-h-[90vh] overflow-hidden animate-scale-up">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
              <div className="flex items-center gap-2 text-teal-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
                <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide">Study Notes Export Preview</h3>
              </div>
              <button
                onClick={() => setIsPreviewOpen(false)}
                className="text-slate-400 hover:text-slate-600 transition-colors p-1 rounded-lg hover:bg-slate-100"
                aria-label="Close preview"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Scrollable Document Content */}
            <div className="flex-1 overflow-y-auto p-4 bg-slate-100/50">
              {/* Sheet of Paper Container */}
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 max-w-xl mx-auto min-h-[500px] flex flex-col">
                {/* Document Header */}
                <div className="border-b-2 border-slate-200 pb-4 mb-6">
                  <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight uppercase">
                    {activeView.type === 'collection' && activeCollection
                      ? activeCollection.name
                      : activeView.type === 'pinned'
                        ? 'Pinned Insights'
                        : activeView.type === 'recent'
                          ? 'Recent Insights'
                          : 'Vault'}
                  </h1>
                  <div className="flex justify-between items-center text-xs text-slate-400 font-semibold mt-2">
                    <span>INSIGHTVAULT STUDY NOTES</span>
                    <span>
                      Exported: {new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })} • {displayedInsights.length} insight{displayedInsights.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>

                {/* Document Body */}
                <div className="flex flex-col gap-8 flex-1">
                  {displayedInsights.length === 0 ? (
                    <div className="text-center text-slate-400 py-10 italic text-sm">
                      No study notes to display. Add some insights first!
                    </div>
                  ) : (
                    displayedInsights.map((insight, idx) => (
                      <div key={insight.id || idx} className="flex flex-col gap-3">
                        {/* Title */}
                        <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                          {idx + 1}. {insight.title}
                        </h3>

                        {/* Source */}
                        <div className="text-xs text-slate-400 font-medium">
                          Source: {insight.conversationTitle || 'ChatGPT Conversation'} • Saved: {new Date(insight.createdAt).toLocaleDateString()}
                        </div>

                        {/* Notes Section */}
                        {insight.notes && insight.notes.trim() !== '' && (
                          <div className="flex flex-col gap-1.5 mt-1">
                            <span className="text-[9px] uppercase font-bold tracking-wider text-amber-700">My Notes</span>
                            <div className="text-xs text-slate-700 bg-amber-50/60 border border-amber-100 border-l-4 border-l-amber-600 rounded-r-lg p-3 leading-relaxed whitespace-pre-wrap">
                              {insight.notes}
                            </div>
                          </div>
                        )}

                        {/* Highlighted Insight */}
                        <div className="flex flex-col gap-1.5 mt-1">
                          <span className="text-[9px] uppercase font-bold tracking-wider text-teal-700">Highlighted Insight</span>
                          {insight.isCode ? (
                            <CodeBlock
                              highlightText={insight.highlightText}
                              highlightHtml={insight.highlightHtml}
                              language={insight.codeLanguage}
                            />
                          ) : insight.highlightHtml ? (
                            <div
                              className="text-xs text-slate-800 bg-teal-50/40 border border-teal-100 border-l-4 border-l-teal-600 rounded-r-lg p-3 leading-relaxed font-semibold insightvault-rich-content"
                              dangerouslySetInnerHTML={{ __html: insight.highlightHtml }}
                            />
                          ) : (
                            <div className="text-xs text-slate-800 bg-teal-50/40 border border-teal-100 border-l-4 border-l-teal-600 rounded-r-lg p-3 leading-relaxed font-semibold whitespace-pre-wrap">
                              {insight.highlightText}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 bg-slate-50/50">
              <div className="text-xs text-slate-400 font-medium">
                Note: PDF output is optimized for standard A4 printing.
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={handleExportCollectionPDF}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-lg transition-colors shadow-sm"
                >
                  Export Study Notes (PDF)
                </button>
                <button
                  onClick={handleExportCollectionStudyNotes}
                  className="px-4 py-2 border border-slate-200 hover:bg-slate-100 text-slate-600 font-semibold text-xs rounded-lg transition-colors"
                >
                  Export Study Notes (TXT)
                </button>
                <button
                  onClick={() => setIsPreviewOpen(false)}
                  className="px-4 py-2 border border-slate-200 hover:bg-slate-100 text-slate-600 font-semibold text-xs rounded-lg transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Insight Modal */}
      {editingInsight && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <form
            onSubmit={handleUpdateInsight}
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-slate-100 flex flex-col gap-4.5 animate-scale-up"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2 text-teal-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">Edit Insight</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingInsight(null)}
                className="text-slate-400 hover:text-slate-600 transition-colors p-1 rounded-lg hover:bg-slate-100"
                aria-label="Close modal"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500">Insight Name</label>
                <input
                  type="text"
                  required
                  value={editingInsight.title}
                  onChange={(e) => setEditingInsight({ ...editingInsight, title: e.target.value })}
                  className="text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-transparent bg-slate-50"
                  placeholder="Insight title..."
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500">Notes (Optional)</label>
                <textarea
                  value={editingInsight.notes || ''}
                  onChange={(e) => setEditingInsight({ ...editingInsight, notes: e.target.value })}
                  className="text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-transparent bg-slate-50 h-28 resize-none leading-relaxed"
                  placeholder="Thoughts, reminders, explanations, action items..."
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2.5 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingInsight(null)}
                className="flex-1 text-xs font-semibold px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600 transition-colors text-center"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 text-xs font-semibold px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg transition-colors shadow-sm text-center"
              >
                Save Changes
              </button>
            </div>
          </form>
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
                Rename Folder
              </button>
              <button
                onClick={() => {
                  setActiveView({ type: 'collection', id: contextMenu.collectionId });
                  setShowDeleteConfirm(true);
                  setContextMenu(null);
                }}
                className="px-3.5 py-1.5 text-xs text-red-600 hover:bg-red-50 font-medium transition-colors w-full text-left"
              >
                Delete Folder
              </button>
            </>
          ) : (
            <div className="px-3 py-2 text-[10px] text-slate-400 font-semibold italic select-none">
              Default Folder
            </div>
          )}
        </div>
      )}
    </div>
  );
}
