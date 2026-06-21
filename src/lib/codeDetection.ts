/**
 * codeDetection.ts
 * Detects whether a saved insight is a code snippet and identifies its language.
 * Works without a DOM environment (uses DOMParser when available, falls back to regex).
 */

// ── Supported Languages ───────────────────────────────────────────────────────

export const LANGUAGE_LABELS: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  c: 'C',
  cpp: 'C++',
  'c++': 'C++',
  csharp: 'C#',
  'c#': 'C#',
  go: 'Go',
  rust: 'Rust',
  php: 'PHP',
  html: 'HTML',
  xml: 'XML',
  css: 'CSS',
  sql: 'SQL',
  json: 'JSON',
  bash: 'Bash',
  shell: 'Shell',
  sh: 'Shell',
  zsh: 'Shell',
  powershell: 'PowerShell',
  ps1: 'PowerShell',
  ruby: 'Ruby',
  swift: 'Swift',
  kotlin: 'Kotlin',
  scala: 'Scala',
  r: 'R',
  dart: 'Dart',
  yaml: 'YAML',
  yml: 'YAML',
  toml: 'TOML',
  markdown: 'Markdown',
  md: 'Markdown',
  graphql: 'GraphQL',
  dockerfile: 'Dockerfile',
  makefile: 'Makefile',
  plaintext: '',
  text: '',
};

/** Returns a display label for a language identifier, e.g. "cpp" → "C++" */
export function getLanguageLabel(lang: string): string {
  if (!lang) return 'Code';
  return LANGUAGE_LABELS[lang.toLowerCase()] ?? lang.toUpperCase();
}

// ── Primary: extract language from ChatGPT hljs HTML ─────────────────────────

/**
 * Parse the captured highlightHtml to find a <code class="hljs language-XXX"> element.
 * ChatGPT emits: <pre>...<code class="hljs language-javascript">...</code></pre>
 */
function extractLanguageFromHtml(html: string): string | null {
  if (!html) return null;

  // Fast regex path — avoids DOMParser overhead
  // Matches: class="hljs language-XXX" or class="language-XXX hljs" etc.
  const classMatch = html.match(/class=["'][^"']*\blanguage-([a-zA-Z0-9_+-]+)\b/i);
  if (classMatch) {
    return classMatch[1].toLowerCase();
  }

  // Also check for data-language attribute some renderers use
  const dataLang = html.match(/data-language=["']([a-zA-Z0-9_+-]+)["']/i);
  if (dataLang) {
    return dataLang[1].toLowerCase();
  }

  return null;
}

/** Returns true if the html string clearly contains a full code block.
 * We deliberately ignore inline `<code>` tags because they are heavily used for normal text formatting.
 */
function htmlContainsCodeBlock(html: string): boolean {
  if (!html) return false;
  // ChatGPT uses <pre> or explicit hljs-/language- classes for actual code blocks.
  return (
    /<pre[\s>]/i.test(html) ||
    /class=["'][^"']*hljs/i.test(html) ||
    /class=["'][^"']*language-/i.test(html)
  );
}

// ── Heuristic text analysis (fallback) ───────────────────────────────────────

interface HeuristicResult {
  isCode: boolean;
  language: string;
}

// STRICT keywords to prevent false positives on normal English text.
const PYTHON_KEYWORDS = /\b(def [a-zA-Z_]|import [a-zA-Z_]|from [a-zA-Z_.]+ import|if __name__|print\(|elif |lambda |async def |await [a-zA-Z_])\b/;
const JS_TS_KEYWORDS = /\b(const [a-zA-Z_]|let [a-zA-Z_]|var [a-zA-Z_]|function [a-zA-Z_]|=>\s*\{|require\(|console\.|document\.|window\.|Promise\.)\b/;
const TYPESCRIPT_EXTRAS = /\b(interface [A-Z]|type [A-Z]|enum [A-Z]|: string|: number|: boolean|: void|: any)\b/;
const JAVA_KEYWORDS = /\b(public class |private |protected |static void|System\.out\.|new [A-Z]|@Override|import java\.)\b/;
const CSHARP_KEYWORDS = /\b(using System|namespace [a-zA-Z_]|public class |private |protected |static void |Console\.Write|new [A-Z]|\[SerializeField\])\b/;
const CPP_KEYWORDS = /\b(#include <|std::|cout|cin|endl|nullptr|int main\(|template<|namespace [a-zA-Z_])\b/;
const C_KEYWORDS = /\b(#include <|int main\(|printf\(|scanf\(|malloc\(|free\(|struct [a-zA-Z_]|typedef struct|void \*)\b/;
const GO_KEYWORDS = /\b(func [a-zA-Z_]|package [a-zA-Z_]|import \(|fmt\.|:=|go |chan |defer |goroutine)\b/;
const RUST_KEYWORDS = /\b(fn [a-zA-Z_]|let mut |use [a-zA-Z_]|impl |pub struct |pub enum |match [a-zA-Z_]|Some\(|unwrap\(\)|println!\()\b/;
const PHP_KEYWORDS = /\b(<\?php|\$[a-zA-Z_]|echo |namespace [a-zA-Z_]|use [a-zA-Z_]|class [a-zA-Z_]|function [a-zA-Z_]|->|\$this->)\b/;
const SQL_KEYWORDS = /\b(SELECT .+ FROM|INSERT INTO .+ VALUES|UPDATE .+ SET|DELETE FROM|CREATE TABLE|DROP TABLE|ALTER TABLE|GROUP BY|ORDER BY|INNER JOIN|LEFT JOIN|RIGHT JOIN)\b/;
const HTML_PATTERN = /^[\s]*<(!DOCTYPE|html|head|body|div|span|p|a |ul|li|h[1-6]|table|form|input|script|link|meta|nav|header|footer|section|article)/i;
const CSS_PATTERN = /([.#][a-zA-Z][\w-]*\s*\{|@media |@keyframes |:[a-z-]+\s*\{|--[a-zA-Z][\w-]*\s*:)/;
const JSON_PATTERN = /^[\s]*(\{[\s\S]*\}|\[[\s\S]*\])[\s]*$/;
const BASH_SHEBANG = /^#![/\\]/;
const BASH_COMMANDS = /^(\$ |sudo |apt-get |brew |npm run |yarn install |pip install |git commit |curl -|wget )/m;

function detectByHeuristics(text: string): HeuristicResult {
  const t = text.trim();
  if (!t || t.length < 20) return { isCode: false, language: '' };

  // JSON
  if (JSON_PATTERN.test(t)) {
    try {
      JSON.parse(t);
      return { isCode: true, language: 'json' };
    } catch { /* not valid JSON */ }
  }

  // HTML
  if (HTML_PATTERN.test(t) && t.includes('</')) {
    return { isCode: true, language: 'html' };
  }

  // CSS
  if (CSS_PATTERN.test(t)) {
    const cssScore = (t.match(/\{[^}]*\}/g) || []).length;
    if (cssScore >= 1) return { isCode: true, language: 'css' };
  }

  // SQL (Case sensitive to avoid matching plain english)
  if (SQL_KEYWORDS.test(t)) {
    return { isCode: true, language: 'sql' };
  }

  // Bash / Shell
  if (BASH_SHEBANG.test(t) || BASH_COMMANDS.test(t)) {
    return { isCode: true, language: 'bash' };
  }

  // PHP
  if (PHP_KEYWORDS.test(t)) {
    return { isCode: true, language: 'php' };
  }

  // Rust
  if (RUST_KEYWORDS.test(t)) {
    return { isCode: true, language: 'rust' };
  }

  // Go
  if (GO_KEYWORDS.test(t)) {
    return { isCode: true, language: 'go' };
  }

  // C++ (check before C to avoid false positives)
  if (CPP_KEYWORDS.test(t)) {
    return { isCode: true, language: 'cpp' };
  }

  // C
  if (C_KEYWORDS.test(t)) {
    return { isCode: true, language: 'c' };
  }

  // C#
  if (CSHARP_KEYWORDS.test(t)) {
    return { isCode: true, language: 'csharp' };
  }

  // Java
  if (JAVA_KEYWORDS.test(t)) {
    return { isCode: true, language: 'java' };
  }

  // TypeScript (check before JS)
  if (TYPESCRIPT_EXTRAS.test(t) && JS_TS_KEYWORDS.test(t)) {
    return { isCode: true, language: 'typescript' };
  }

  // JavaScript
  if (JS_TS_KEYWORDS.test(t)) {
    return { isCode: true, language: 'javascript' };
  }

  // Python
  if (PYTHON_KEYWORDS.test(t)) {
    return { isCode: true, language: 'python' };
  }

  // Generic code indicators: heavy indentation + brackets
  const lines = t.split('\n');
  if (lines.length >= 3) {
    const indentedLines = lines.filter(l => /^(  |\t)/.test(l)).length;
    // Count lines that contain actual programming brackets, ignoring simple parenthesis
    const bracketLines = lines.filter(l => /[{};]/.test(l)).length;
    const indentRatio = indentedLines / lines.length;
    const bracketRatio = bracketLines / lines.length;

    // Strict ratio to avoid matching text diagrams or normal nested lists
    if (indentRatio > 0.4 && bracketRatio > 0.2) {
      return { isCode: true, language: '' };
    }
  }

  return { isCode: false, language: '' };
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface CodeDetectionResult {
  isCode: boolean;
  language: string; // canonical lowercase lang id, "" if unknown
}

/**
 * Determine whether a saved insight is a code snippet and identify its language.
 *
 * Code detection now requires STRONG EVIDENCE. Simple text diagrams, Q&A notes, 
 * and generic formatted text will be treated as plain knowledge cards.
 */
export function detectCodeInsight(
  highlightText: string,
  highlightHtml?: string,
): CodeDetectionResult {
  if (highlightHtml) {
    const lang = extractLanguageFromHtml(highlightHtml);
    
    // 1. Explicit language from ChatGPT.
    // We explicitly ignore 'plaintext' and 'text' as they are often used for ASCII diagrams or raw logs.
    if (lang && lang !== 'plaintext' && lang !== 'text') {
      return { isCode: true, language: lang };
    }

    // 2. HTML structure looks like a code block (e.g., `<pre>`)
    const hasCodeBlock = htmlContainsCodeBlock(highlightHtml);
    if (hasCodeBlock) {
      // Even if wrapped in a code-like container, verify with heuristics to ensure 
      // it's not just a plaintext diagram or normal text block mistakenly captured.
      const heuristic = detectByHeuristics(highlightText);
      if (heuristic.isCode) {
        return { isCode: true, language: heuristic.language };
      }
      
      // If heuristics strongly suggest it's NOT code (no brackets, no keywords), 
      // treat it as standard rich text for better readability.
      return { isCode: false, language: '' };
    }
  }

  // 3. No HTML wrappers detected; rely purely on strict text heuristics.
  return detectByHeuristics(highlightText);
}
