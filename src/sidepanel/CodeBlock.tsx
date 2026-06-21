import { useState, useCallback } from 'react';
import { getLanguageLabel } from '../lib/codeDetection';

interface CodeBlockProps {
  highlightText: string;
  highlightHtml?: string;
  language?: string;
  /** Render in a slightly smaller size inside InsightCards */
  compact?: boolean;
}

export default function CodeBlock({ highlightText, highlightHtml, language = '', compact = false }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  console.log('[InsightVault Debug] CodeBlock highlightHtml:', highlightHtml);

  const cleanHtml = highlightHtml;

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(highlightText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for clipboard API unavailable
      const textarea = document.createElement('textarea');
      textarea.value = highlightText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [highlightText]);

  const displayLabel = getLanguageLabel(language);
  const fontSize = compact ? '11.5px' : '12.5px';

  return (
    <div className="iv-code-block">
      {/* Header bar */}
      <div className="iv-code-header">
        <span className="iv-code-lang-badge">
          {displayLabel || 'Code'}
        </span>
        <button
          type="button"
          className={`iv-code-copy-btn ${copied ? 'iv-code-copy-btn--copied' : ''}`}
          onClick={handleCopy}
          title="Copy code"
          aria-label="Copy code to clipboard"
        >
          {copied ? (
            <>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              Copied!
            </>
          ) : (
            <>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              Copy
            </>
          )}
        </button>
      </div>

      {/* Code content */}
      <div className="iv-code-body" style={{ fontSize }}>
        {cleanHtml ? (
          // Render with hljs syntax colours already embedded by ChatGPT
          // Use a div wrapper to avoid browser HTML parser ejecting block-level tags like pre/div
          <div
            className="iv-code-pre insightvault-rich-content"
            dangerouslySetInnerHTML={{ __html: cleanHtml }}
          />
        ) : (
          // Plain-text fallback — still monospace, just no colours
          <pre className="iv-code-pre">
            <code>{highlightText}</code>
          </pre>
        )}
      </div>
    </div>
  );
}
