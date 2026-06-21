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

/** Returns true if the html string looks like it came from a code block */
function htmlContainsCodeBlock(html: string): boolean {
  if (!html) return false;
  // ChatGPT uses <pre> or hljs- token classes
  return (
    /<pre[\s>]/i.test(html) ||
    /class=["'][^"']*hljs/i.test(html) ||
    /<code[\s>]/i.test(html)
  );
}

// ── Heuristic text analysis (fallback) ───────────────────────────────────────

interface HeuristicResult {
  isCode: boolean;
  language: string;
}

const PYTHON_KEYWORDS = /\b(def |import |from .+ import|if __name__|print\(|class |return |elif |lambda |None|True|False|self\.|async def |await )\b/;
const JS_TS_KEYWORDS = /\b(const |let |var |function |=>\s*\{|import |export |require\(|console\.|document\.|window\.|Promise\.|async |await |typeof |undefined|null)\b/;
const TYPESCRIPT_EXTRAS = /\b(interface |type |enum |: string|: number|: boolean|: void|: any)\b|[A-Z][a-zA-Z]*>/;
const JAVA_KEYWORDS = /\b(public class |private |protected |static void|System\.out\.|new [A-Z]|@Override|import java\.)\b/;
const CSHARP_KEYWORDS = /\b(using System|namespace |public class |private |protected |static void |Console\.Write|new [A-Z]|\[SerializeField\])\b/;
const CPP_KEYWORDS = /\b(#include|std::|cout|cin|endl|nullptr|int main\(|void |template<|namespace )\b/;
const C_KEYWORDS = /\b(#include|int main\(|printf\(|scanf\(|malloc\(|free\(|struct |typedef |void \*)\b/;
const GO_KEYWORDS = /\b(func |package |import |fmt\.|var |:=|go |chan |defer |goroutine)\b/;
const RUST_KEYWORDS = /\b(fn |let mut |use |impl |pub |struct |enum |match |Some\(|None|unwrap\(\)|println!\()\b/;
const PHP_KEYWORDS = /\b(<\?php|\$[a-zA-Z_]|echo |namespace |use |class |function |->|\$this->)\b/;
const SQL_KEYWORDS = /\b(SELECT |FROM |WHERE |JOIN |INSERT INTO|UPDATE |DELETE FROM|CREATE TABLE|DROP TABLE|ALTER TABLE|GROUP BY|ORDER BY|HAVING |INNER JOIN|LEFT JOIN|RIGHT JOIN)\b/i;
const HTML_PATTERN = /^[\s]*<(!DOCTYPE|html|head|body|div|span|p|a |ul|li|h[1-6]|table|form|input|script|link|meta|nav|header|footer|section|article)/i;
const CSS_PATTERN = /([.#][a-zA-Z][\w-]*\s*\{|@media |@keyframes |:[a-z-]+\s*\{|--[a-zA-Z][\w-]*\s*:)/;
const JSON_PATTERN = /^[\s]*(\{[\s\S]*\}|\[[\s\S]*\])[\s]*$/;
const BASH_SHEBANG = /^#![/\\]/;
const BASH_COMMANDS = /^(\$ |sudo |apt-get |brew |npm |yarn |pip |git |curl |wget |echo |cd |ls |mkdir |chmod |chown )/m;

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

  // SQL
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
    const bracketLines = lines.filter(l => /[{}();]/.test(l)).length;
    const indentRatio = indentedLines / lines.length;
    const bracketRatio = bracketLines / lines.length;

    if (indentRatio > 0.3 && bracketRatio > 0.3) {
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
 * Detection cascade:
 * 1. HTML analysis — find `language-XXX` in hljs class names (most reliable)
 * 2. HTML structure — `<pre>` / hljs token presence → unknown language
 * 3. Heuristic text patterns — keyword & structure matching
 */
export function detectCodeInsight(
  highlightText: string,
  highlightHtml?: string,
): CodeDetectionResult {
  if (highlightHtml) {
    const hasCodeBlock = htmlContainsCodeBlock(highlightHtml);
    const hasTextBlocks = /<p[\s>]|<h[1-6][\s>]|<ul[\s>]|<ol[\s>]/i.test(highlightHtml);

    // If it has BOTH text blocks and a code block, treat it as mixed rich text, NOT pure code.
    // This prevents the entire mixed selection from being forced into a dark CodeBlock container.
    if (hasCodeBlock && hasTextBlocks) {
      return { isCode: false, language: '' };
    }

    // 1. ChatGPT annotated HTML with language class
    const lang = extractLanguageFromHtml(highlightHtml);
    if (lang !== null) {
      return { isCode: true, language: lang };
    }

    // 2. HTML has code block structure but no language annotation
    if (hasCodeBlock) {
      // Try heuristics on the raw text to recover the language
      const heuristic = detectByHeuristics(highlightText);
      return { isCode: true, language: heuristic.language };
    }
  }

  // 3. Text-only heuristics (no HTML or no code block in HTML)
  return detectByHeuristics(highlightText);
}
