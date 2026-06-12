import type { Insight } from '../types/insight';

const COLLECTION_COLORS: Record<string, string> = {
  Uncategorized: 'bg-gray-100 text-gray-700',
  Saved: 'bg-teal-100 text-teal-700',
  Active: 'bg-teal-100 text-teal-700',
};

// Teal-based palette for collections
const FALLBACK_COLORS = [
  'bg-teal-100 text-teal-700',
  'bg-emerald-100 text-emerald-700',
  'bg-cyan-100 text-cyan-700',
  'bg-green-100 text-green-700',
  'bg-teal-200 text-teal-800',
];

function collectionColor(collection: string): string {
  if (COLLECTION_COLORS[collection]) return COLLECTION_COLORS[collection];
  let hash = 0;
  for (let i = 0; i < collection.length; i++) {
    hash = (hash * 31 + collection.charCodeAt(i)) % FALLBACK_COLORS.length;
  }
  return FALLBACK_COLORS[hash];
}

function timeAgo(timestamp: number): string {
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

interface InsightCardProps {
  insight: Insight;
  onOpenContext: (insight: Insight) => void;
  onDelete: (id: number) => void;
}

export default function InsightCard({
  insight,
  onOpenContext,
  onDelete,
}: InsightCardProps) {
  return (
    <div className="border border-gray-200 rounded-lg p-3 flex flex-col gap-2 bg-white hover:shadow-md transition-shadow duration-200">
      {/* Header: Collection & Timestamp */}
      <div className="flex items-start justify-between gap-2">
        <span
          className={`text-xs px-2 py-1 rounded-md font-medium ${collectionColor(
            insight.collection
          )}`}
        >
          {insight.collection}
        </span>
        <span className="text-xs text-gray-500 whitespace-nowrap font-medium">
          {timeAgo(insight.createdAt)}
        </span>
      </div>

      {/* Highlighted Text */}
      <p className="text-sm leading-relaxed text-gray-800 bg-gray-50 border-l-2 border-coral-500 px-2.5 py-2 rounded">
        "{insight.highlightText}"
      </p>

      {/* Tags */}
      {insight.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {insight.tags.map((tag) => (
            <span
              key={tag}
              className="text-xs px-2 py-0.5 rounded-md bg-gray-100 text-gray-600"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}

      {/* Conversation Reference */}
      <div className="text-xs text-gray-500 truncate px-0.5">
        📄 {insight.conversationTitle}
      </div>

      {/* Actions */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          onClick={() => onOpenContext(insight)}
          className="flex-1 text-xs px-2 py-1.5 rounded-lg border border-teal-300 text-teal-700 hover:bg-teal-50 font-medium transition-colors"
        >
          ✨ Glow context
        </button>
        <button
          onClick={() => insight.id && onDelete(insight.id)}
          className="text-xs px-2 py-1.5 rounded-lg border border-gray-300 text-gray-600 hover:bg-red-50 hover:text-red-600 hover:border-red-300 transition-colors"
          aria-label="Delete insight"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
