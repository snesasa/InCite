import { useEffect, useState } from 'react';
import type { Insight, Collection } from '../types/insight';
import CodeBlock from './CodeBlock';

function timeAgo(timestampStr: string): string {
  const timestamp = new Date(timestampStr).getTime();
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  return new Date(timestamp).toLocaleDateString();
}

const listeners = new Set<() => void>();
let centralizedInterval: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!centralizedInterval) {
    centralizedInterval = setInterval(() => {
      listeners.forEach(l => l());
    }, 15000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && centralizedInterval) {
      clearInterval(centralizedInterval);
      centralizedInterval = null;
    }
  };
}

export function RelativeTimestamp({ timestamp }: { timestamp: string }) {
  const [timeStr, setTimeStr] = useState(() => timeAgo(timestamp));

  useEffect(() => {
    const update = () => setTimeStr(timeAgo(timestamp));
    update();
    return subscribe(update);
  }, [timestamp]);

  return <span className="text-xs text-slate-400 font-medium">{timeStr}</span>;
}

interface InsightCardProps {
  insight: Insight;
  collections: Collection[];
  onOpenContext: (insight: Insight) => void;
  onViewContext: (insight: Insight) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string, pinned: boolean) => void;
  onMoveCollection: (id: string, collectionId: string) => void;
  onEdit: (insight: Insight) => void;
  onExportPDF: (insight: Insight) => void;
  onExportTXT: (insight: Insight) => void;
}

export default function InsightCard({
  insight,
  collections,
  onOpenContext,
  onViewContext,
  onDelete,
  onTogglePin,
  onMoveCollection,
  onEdit,
  onExportPDF,
  onExportTXT,
}: InsightCardProps) {
  const currentCollection = collections.find(c => c.id === insight.collectionId);
  const collectionName = currentCollection ? currentCollection.name : 'My Insights';
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);

  // Close dropdown on click outside
  useEffect(() => {
    if (!isExportDropdownOpen) return;
    const handleClose = () => setIsExportDropdownOpen(false);
    window.addEventListener('click', handleClose);
    return () => window.removeEventListener('click', handleClose);
  }, [isExportDropdownOpen]);

  return (
    <div className="rounded-xl p-4 flex flex-col gap-3.5 bg-white shadow-sm hover:shadow-xl hover:-translate-y-1 hover:border-slate-300 border border-slate-200 transition-all duration-300">
      {/* Top Meta info */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] tracking-wider uppercase font-semibold text-teal-600 bg-teal-50 px-2.5 py-1 rounded-md">
          {collectionName}
        </span>
        <div className="flex items-center gap-2">
          {/* Card Export Dropdown */}
          <div className="relative">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsExportDropdownOpen(!isExportDropdownOpen);
              }}
              className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors focus:outline-none focus:ring-1 focus:ring-teal-500"
              title="Export Insight"
              aria-haspopup="true"
              aria-expanded={isExportDropdownOpen}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </button>
            {isExportDropdownOpen && (
              <div className="absolute right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg py-1 w-48 z-30 flex flex-col text-left">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsExportDropdownOpen(false);
                    onExportPDF(insight);
                  }}
                  className="px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 font-medium transition-colors w-full text-left"
                >
                  Export Study Notes (PDF)
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsExportDropdownOpen(false);
                    onExportTXT(insight);
                  }}
                  className="px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 font-medium transition-colors w-full text-left"
                >
                  Export Study Notes (TXT)
                </button>
              </div>
            )}
          </div>
          <RelativeTimestamp timestamp={insight.createdAt} />
        </div>
      </div>

      {/* Visually Dominant Name (Title) */}
      <div className="flex flex-col gap-1">
        <h4 className="text-base font-bold text-slate-900 leading-snug">
          {insight.title}
        </h4>
      </div>

      {/* User Notes (Optional) - placed ABOVE Highlighted Text */}
      {insight.notes && (
        <div className="text-xs text-slate-700 bg-amber-50/60 border border-amber-100/70 rounded-lg p-3 leading-relaxed relative">
          <div className="font-semibold text-amber-800 text-[10px] uppercase tracking-wider mb-1">My Notes</div>
          <p className="whitespace-pre-wrap">{insight.notes}</p>
        </div>
      )}

      {/* Highlighted text / code quote */}
      {insight.isCode ? (
        <CodeBlock
          highlightText={insight.highlightText}
          highlightHtml={insight.highlightHtml}
          language={insight.codeLanguage}
          compact={true}
        />
      ) : insight.highlightHtml ? (
        <div 
          className="text-sm leading-relaxed text-slate-700 bg-slate-50 border-l-3 border-teal-500 px-3 py-2 rounded-r-lg italic insightvault-rich-content"
          dangerouslySetInnerHTML={{ __html: insight.highlightHtml }} 
        />
      ) : (
        <p className="text-sm leading-relaxed text-slate-700 bg-slate-50 border-l-3 border-teal-500 px-3 py-2 rounded-r-lg italic whitespace-pre-wrap">
          "{insight.highlightText}"
        </p>
      )}

      {/* Conversation reference below quote */}
      <div className="text-xs text-slate-400 font-medium truncate">
        From: {insight.conversationTitle}
      </div>

      {/* Footer Organization dropdown & Action items */}
      <div className="flex flex-col gap-3 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2">
          {/* Move to another collection selector */}
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>Move:</span>
            <select
              value={insight.collectionId}
              onChange={(e) => insight.id && onMoveCollection(insight.id, e.target.value)}
              className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-600 font-medium focus:outline-none focus:ring-1 focus:ring-teal-500 transition-colors"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {/* Row 1: Context Actions */}
          <div className="flex items-center gap-2">
            {(!insight.conversationId || insight.conversationId === 'unsaved' || insight.conversationId === 'init') ? (
              <button
                className="flex-1 text-xs px-3 py-2 rounded-lg bg-slate-100 text-slate-400 font-semibold cursor-not-allowed text-center"
                disabled
                title="Saved in an unsaved chat. Open that chat in ChatGPT to automatically link it."
              >
                Take Me There
              </button>
            ) : (
              <button
                onClick={() => onOpenContext(insight)}
                className="flex-1 text-xs px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold shadow-sm transition-colors text-center"
              >
                Take Me There
              </button>
            )}
            
            <button
              onClick={() => onViewContext(insight)}
              className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold transition-colors text-center"
            >
              View Context
            </button>
          </div>

          {/* Row 2: Secondary Actions */}
          <div className="flex items-center gap-2">
            {/* Pin/Unpin Action */}
            <button
              onClick={() => insight.id && onTogglePin(insight.id, !insight.pinned)}
              className={`flex-1 text-xs px-3 py-2 rounded-lg border font-semibold transition-colors text-center ${
                insight.pinned
                  ? 'border-amber-300 text-amber-700 bg-amber-50 hover:bg-amber-100'
                  : 'border-slate-300 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {insight.pinned ? 'Pinned' : 'Pin'}
            </button>

            {/* Edit Action */}
            <button
              onClick={() => onEdit(insight)}
              className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 font-semibold transition-colors text-center"
            >
              Edit
            </button>

            {/* Delete Action */}
            <button
              onClick={() => insight.id && onDelete(insight.id)}
              className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300 text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors font-medium text-center"
              aria-label="Delete insight"
            >
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
