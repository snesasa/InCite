import {
  getConversationId,
  getConversationTitle,
  getMessageElementFromNode,
  getMessageId,
  getContextSnippet,
} from '../lib/chatgpt-dom';
import { detectCodeInsight } from '../lib/codeDetection';
import type { Insight, Collection } from '../types/insight';
import './content.css';

console.log('[InsightVault] Content script loaded');

// Helper to check if the extension context is still active/valid
function isContextValid(): boolean {
  try {
    return typeof chrome !== 'undefined' &&
      chrome.runtime !== undefined &&
      chrome.runtime.id !== undefined &&
      chrome.storage !== undefined;
  } catch (e) {
    return false;
  }
}

// Helper to send messages to background script
async function saveInsightViaBackground(insight: Insight): Promise<string> {
  if (!isContextValid()) {
    throw new Error('Extension context invalidated. Please refresh the page.');
  }
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      { type: 'INSIGHTVAULT_SAVE_INSIGHT', insight },
      (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response?.error) {
          reject(new Error(response.error));
        } else {
          resolve(response?.id || '');
        }
      }
    );
  });
}

async function getCollectionsViaBackground(): Promise<Collection[]> {
  if (!isContextValid()) {
    throw new Error('Extension context invalidated. Please refresh the page.');
  }
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: 'INSIGHTVAULT_GET_COLLECTIONS' }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else if (response?.error) {
        reject(new Error(response.error));
      } else {
        resolve(response?.collections || []);
      }
    });
  });
}

async function createCollectionViaBackground(name: string): Promise<Collection> {
  if (!isContextValid()) {
    throw new Error('Extension context invalidated. Please refresh the page.');
  }
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: 'INSIGHTVAULT_CREATE_COLLECTION', name }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else if (response?.error) {
        reject(new Error(response.error));
      } else {
        resolve(response?.collection);
      }
    });
  });
}

interface LocalHighlight {
  id: string;
  text: string;
  url: string;
  timestamp: number;
  domPath: string;
  startOffset: number;
  endOffset: number;
  messageId: string;
  contextBefore?: string;
  contextAfter?: string;
  previousParagraph?: string;
  highlightedParagraph?: string;
  nextParagraph?: string;
}

async function getLocalHighlights(conversationId: string): Promise<LocalHighlight[]> {
  if (!isContextValid()) {
    console.warn('[InsightVault] Extension context is invalid. Please refresh the page.');
    return [];
  }
  return new Promise<LocalHighlight[]>((resolve) => {
    const key = `insightvault_local_highlights_${conversationId}`;
    chrome.storage.local.get([key], (res) => {
      resolve((res[key] as LocalHighlight[]) || []);
    });
  });
}

async function saveLocalHighlight(conversationId: string, highlight: LocalHighlight): Promise<void> {
  if (!isContextValid()) {
    throw new Error('Extension context invalidated. Please refresh the page.');
  }
  const existing = await getLocalHighlights(conversationId);
  if (existing.some(h => h.id === highlight.id)) return;
  existing.push(highlight);
  const key = `insightvault_local_highlights_${conversationId}`;
  return new Promise((resolve) => {
    chrome.storage.local.set({ [key]: existing }, () => resolve());
  });
}

// Helper to calculate DOM path relative to message element
function getRelativeDOMPath(node: Node, parent: HTMLElement): string {
  const path: number[] = [];
  let current: Node | null = node;
  while (current && current !== parent) {
    const pNode: Node | null = current.parentNode;
    if (!pNode) break;
    const index = Array.from(pNode.childNodes).indexOf(current as ChildNode);
    path.unshift(index);
    current = pNode;
  }
  return path.join('/');
}

// Helper to retrieve DOM node from relative path
function getNodeFromRelativeDOMPath(parent: HTMLElement, pathStr: string): Node | null {
  if (!pathStr) return parent;
  const indices = pathStr.split('/').map(Number);
  let current: Node = parent;
  for (const index of indices) {
    if (index < 0 || index >= current.childNodes.length) {
      return null;
    }
    current = current.childNodes[index];
  }
  return current;
}

// Range serialization
function serializeRange(range: Range, messageEl: HTMLElement) {
  const startPath = getRelativeDOMPath(range.startContainer, messageEl);
  const endPath = getRelativeDOMPath(range.endContainer, messageEl);
  return {
    domPath: JSON.stringify({ startPath, endPath }),
    startOffset: range.startOffset,
    endOffset: range.endOffset,
  };
}

// Helper to generate a clean, short default name from highlighted text (first 5-6 words)
function getDefaultInsightName(text: string): string {
  const cleanText = text.trim().replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
  if (!cleanText) return 'Untitled Insight';
  const words = cleanText.split(' ');
  const shortPhrase = words.slice(0, 6).join(' ');
  return shortPhrase.length > 45 ? shortPhrase.slice(0, 45) + '…' : shortPhrase;
}

// Range deserialization
function deserializeRange(messageEl: HTMLElement, domPath: string, startOffset: number, endOffset: number): Range | null {
  try {
    const { startPath, endPath } = JSON.parse(domPath);
    const startContainer = getNodeFromRelativeDOMPath(messageEl, startPath);
    const endContainer = getNodeFromRelativeDOMPath(messageEl, endPath);
    if (!startContainer || !endContainer) return null;

    const range = document.createRange();
    range.setStart(startContainer, startOffset);
    range.setEnd(endContainer, endOffset);
    return range;
  } catch (e) {
    console.error('[InsightVault] Failed to deserialize range:', e);
    return null;
  }
}

// Fallback search to find a text range within an element
function findTextRange(root: HTMLElement, searchText: string): Range | null {
  // Normalize quotes and spaces in search text
  const cleanStr = (str: string) => str
    .replace(/[\u201c\u201d]/g, '"') // smart double quotes
    .replace(/[\u2018\u2019]/g, "'") // smart single quotes
    .replace(/\u00a0/g, ' ')         // non-breaking spaces
    .replace(/\s+/g, ' ')            // duplicate spaces
    .toLowerCase()
    .trim();

  const normalizedSearch = cleanStr(searchText);
  if (!normalizedSearch) return null;

  const textNodes: { node: Text; start: number; end: number }[] = [];
  let fullText = '';

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.nodeValue || '';
    if (text.length > 0) {
      if (fullText.length > 0) {
        fullText += '\n'; // Add spacing separator between DOM elements
      }
      textNodes.push({
        node: node as Text,
        start: fullText.length,
        end: fullText.length + text.length,
      });
      fullText += text;
    }
  }

  // Build the clean mapping translation table for fullText
  let cleanedFullText = '';
  const indexMap: number[] = [];

  let i = 0;
  while (i < fullText.length) {
    const char = fullText[i];
    if (/\s/.test(char)) {
      cleanedFullText += ' ';
      indexMap.push(i);
      i++;
      while (i < fullText.length && /\s/.test(fullText[i])) {
        i++;
      }
      continue;
    }

    let cleanChar = char;
    if (char === '\u201c' || char === '\u201d') {
      cleanChar = '"';
    } else if (char === '\u2018' || char === '\u2019') {
      cleanChar = "'";
    } else if (char === '\u00a0') {
      cleanChar = ' ';
    }

    cleanedFullText += cleanChar.toLowerCase();
    indexMap.push(i);
    i++;
  }

  const matchIndex = cleanedFullText.indexOf(normalizedSearch);
  if (matchIndex !== -1) {
    const rawStart = indexMap[matchIndex];
    const rawEndIndex = matchIndex + normalizedSearch.length - 1;
    // Handle bounds
    const rawEnd = rawEndIndex < indexMap.length ? indexMap[rawEndIndex] + 1 : fullText.length;
    return createRangeFromOffsets(textNodes, rawStart, rawEnd);
  }

  // Fallback to direct substring search in case clean mapping fails
  const directIdx = fullText.toLowerCase().indexOf(searchText.toLowerCase());
  if (directIdx !== -1) {
    return createRangeFromOffsets(textNodes, directIdx, directIdx + searchText.length);
  }

  return null;
}

function createRangeFromOffsets(
  textNodes: { node: Text; start: number; end: number }[],
  startOffset: number,
  endOffset: number
): Range | null {
  let startNode: Text | null = null;
  let startNodeOffset = 0;
  let endNode: Text | null = null;
  let endNodeOffset = 0;

  for (const tn of textNodes) {
    if (startOffset >= tn.start && startOffset <= tn.end) {
      startNode = tn.node;
      startNodeOffset = startOffset - tn.start;
    }
    if (endOffset >= tn.start && endOffset <= tn.end) {
      endNode = tn.node;
      endNodeOffset = endOffset - tn.start;
      break;
    }
  }

  // Fallback if offset fell exactly on a separator boundary
  if (!startNode && textNodes.length > 0) {
    const nextNode = textNodes.find(tn => tn.start > startOffset);
    if (nextNode) {
      startNode = nextNode.node;
      startNodeOffset = 0;
    }
  }

  if (!endNode && textNodes.length > 0) {
    const prevNode = [...textNodes].reverse().find(tn => tn.end < endOffset);
    if (prevNode) {
      endNode = prevNode.node;
      endNodeOffset = prevNode.node.length;
    }
  }

  if (startNode && endNode) {
    const range = document.createRange();
    range.setStart(startNode, startNodeOffset);
    range.setEnd(endNode, endNodeOffset);
    return range;
  }
  return null;
}

// Helper to extract a sub-range from a parent Range based on text content offsets
function extractSubRange(parentRange: Range, charStart: number, charLen: number): Range | null {
  const textNodes: Text[] = [];
  const startNode = parentRange.startContainer;
  const endNode = parentRange.endContainer;

  // Walk text nodes within the parent range
  function collectTextNodes(node: Node, state: { started: boolean; finished: boolean }) {
    if (state.finished) return;
    if (node === startNode) {
      state.started = true;
    }
    if (state.started && node.nodeType === Node.TEXT_NODE) {
      textNodes.push(node as Text);
    }
    if (node === endNode) {
      state.finished = true;
      return;
    }
    for (let i = 0; i < node.childNodes.length; i++) {
      collectTextNodes(node.childNodes[i], state);
    }
  }

  const state = { started: false, finished: false };
  collectTextNodes(parentRange.commonAncestorContainer, state);

  // Calculate character offsets for each text node in this range
  const nodeSegments: { node: Text; start: number; end: number }[] = [];
  let currentOffset = 0;
  for (const node of textNodes) {
    let startIdx = 0;
    let endIdx = node.length;
    if (node === startNode) {
      startIdx = parentRange.startOffset;
    }
    if (node === endNode) {
      endIdx = parentRange.endOffset;
    }
    const len = endIdx - startIdx;
    nodeSegments.push({
      node,
      start: currentOffset,
      end: currentOffset + len
    });
    currentOffset += len;
  }

  // Find start and end nodes for our sub-range
  let resolvedStartNode: Text | null = null;
  let resolvedStartOffset = 0;
  let resolvedEndNode: Text | null = null;
  let resolvedEndOffset = 0;

  const targetStart = charStart;
  const targetEnd = charStart + charLen;

  for (let i = 0; i < nodeSegments.length; i++) {
    const seg = nodeSegments[i];
    let segStartInNode = 0;
    if (seg.node === startNode) {
      segStartInNode = parentRange.startOffset;
    }

    if (targetStart >= seg.start && targetStart <= seg.end) {
      resolvedStartNode = seg.node;
      resolvedStartOffset = segStartInNode + (targetStart - seg.start);
    }
    if (targetEnd >= seg.start && targetEnd <= seg.end) {
      resolvedEndNode = seg.node;
      resolvedEndOffset = segStartInNode + (targetEnd - seg.start);
      break;
    }
  }

  if (resolvedStartNode && resolvedEndNode) {
    const range = document.createRange();
    range.setStart(resolvedStartNode, resolvedStartOffset);
    range.setEnd(resolvedEndNode, resolvedEndOffset);
    return range;
  }

  return null;
}

// Fallback to find text range using context before and after
function findTextRangeWithContext(
  root: HTMLElement,
  searchText: string,
  contextBefore?: string,
  contextAfter?: string
): Range | null {
  // First try direct exact match
  let range = findTextRange(root, searchText);
  if (range) return range;

  if (!contextBefore && !contextAfter) return null;

  // Take the last 30 characters of contextBefore, and first 30 of contextAfter
  const beforeLen = contextBefore ? Math.min(contextBefore.length, 30) : 0;
  const afterLen = contextAfter ? Math.min(contextAfter.length, 30) : 0;

  const beforeSnippet = beforeLen > 0 ? contextBefore!.substring(contextBefore!.length - beforeLen) : '';
  const afterSnippet = afterLen > 0 ? contextAfter!.substring(0, afterLen) : '';

  // Try matching: beforeSnippet + searchText + afterSnippet
  if (beforeSnippet || afterSnippet) {
    const combinedQuery = beforeSnippet + searchText + afterSnippet;
    const combinedRange = findTextRange(root, combinedQuery);
    if (combinedRange) {
      const rangeText = combinedRange.toString();
      const cleanRangeText = rangeText.toLowerCase().replace(/\s+/g, ' ');
      const cleanSearchText = searchText.toLowerCase().replace(/\s+/g, ' ');
      const matchIdx = cleanRangeText.indexOf(cleanSearchText);
      if (matchIdx !== -1) {
        return extractSubRange(combinedRange, matchIdx, searchText.length);
      }
    }
  }

  // Try matching just beforeSnippet + searchText
  if (beforeSnippet) {
    const combinedQuery = beforeSnippet + searchText;
    const combinedRange = findTextRange(root, combinedQuery);
    if (combinedRange) {
      const rangeText = combinedRange.toString();
      const cleanRangeText = rangeText.toLowerCase().replace(/\s+/g, ' ');
      const cleanSearchText = searchText.toLowerCase().replace(/\s+/g, ' ');
      const matchIdx = cleanRangeText.indexOf(cleanSearchText);
      if (matchIdx !== -1) {
        return extractSubRange(combinedRange, matchIdx, searchText.length);
      }
    }
  }

  // Try matching just searchText + afterSnippet
  if (afterSnippet) {
    const combinedQuery = searchText + afterSnippet;
    const combinedRange = findTextRange(root, combinedQuery);
    if (combinedRange) {
      const rangeText = combinedRange.toString();
      const cleanRangeText = rangeText.toLowerCase().replace(/\s+/g, ' ');
      const cleanSearchText = searchText.toLowerCase().replace(/\s+/g, ' ');
      const matchIdx = cleanRangeText.indexOf(cleanSearchText);
      if (matchIdx !== -1) {
        return extractSubRange(combinedRange, matchIdx, searchText.length);
      }
    }
  }

  return null;
}

// Single centralized helper to resolve highlight ranges
function resolveHighlightRange(
  root: HTMLElement,
  text: string,
  domPath?: string,
  startOffset?: number,
  endOffset?: number,
  contextBefore?: string,
  contextAfter?: string,
  previousParagraph?: string,
  nextParagraph?: string
): Range | null {
  let range: Range | null = null;
  if (domPath && startOffset !== undefined && endOffset !== undefined) {
    range = deserializeRange(root, domPath, startOffset, endOffset);
  }
  if (range && range.toString().trim() === text.trim()) {
    return range;
  }
  
  range = findTextRange(root, text);
  if (range) return range;

  const beforeContext = contextBefore || previousParagraph;
  const afterContext = contextAfter || nextParagraph;
  if (beforeContext || afterContext) {
    range = findTextRangeWithContext(root, text, beforeContext, afterContext);
    if (range) return range;
  }

  return null;
}

// Helper to pull up surrounding context
function getSurroundingContext(range: Range, root: HTMLElement, contextLength = 100): { before: string; after: string } {
  try {
    const textNodes: Text[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      textNodes.push(node as Text);
    }

    const startNode = range.startContainer as Text;
    const startOff = range.startOffset;
    const endNode = range.endContainer as Text;
    const endOff = range.endOffset;

    let beforeText = '';
    let afterText = '';

    const startIdx = textNodes.indexOf(startNode);
    if (startIdx !== -1) {
      let collected = 0;
      const initialSegment = (startNode.nodeValue || '').substring(0, startOff);
      beforeText = initialSegment + beforeText;
      collected += initialSegment.length;

      let idx = startIdx - 1;
      while (idx >= 0 && collected < contextLength) {
        const val = textNodes[idx].nodeValue || '';
        beforeText = val + beforeText;
        collected += val.length;
        idx--;
      }
      if (beforeText.length > contextLength) {
        beforeText = beforeText.substring(beforeText.length - contextLength);
      }
    }

    const endIdx = textNodes.indexOf(endNode);
    if (endIdx !== -1) {
      let collected = 0;
      const initialSegment = (endNode.nodeValue || '').substring(endOff);
      afterText += initialSegment;
      collected += initialSegment.length;

      let idx = endIdx + 1;
      while (idx < textNodes.length && collected < contextLength) {
        const val = textNodes[idx].nodeValue || '';
        afterText += val;
        collected += val.length;
        idx++;
      }
      if (afterText.length > contextLength) {
        afterText = afterText.substring(0, contextLength);
      }
    }

    return {
      before: beforeText,
      after: afterText
    };
  } catch (err) {
    console.error('[InsightVault] Failed to get surrounding context:', err);
    return { before: '', after: '' };
  }
}

// Helper to find the nearest paragraph-like element parent
function getParagraphAncestor(node: Node, root: HTMLElement): HTMLElement | null {
  let current: Node | null = node;
  const paragraphTags = new Set(['P', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
  
  while (current && current !== root) {
    if (current.nodeType === Node.ELEMENT_NODE) {
      const el = current as HTMLElement;
      if (paragraphTags.has(el.tagName)) {
        return el;
      }
      if (el.tagName === 'DIV' && !el.classList.contains('markdown')) {
        const hasBlockChildren = el.querySelector('p, li, blockquote, pre, h1, h2, h3, h4, h5, h6');
        if (!hasBlockChildren) {
          return el;
        }
      }
    }
    current = current.parentNode;
  }
  return null;
}

// Helper to traverse and find the previous or next block-like element containing text
function findSiblingBlock(el: HTMLElement, direction: 'prev' | 'next', root: HTMLElement): HTMLElement | null {
  const paragraphTags = new Set(['P', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
  
  const isValidBlock = (node: Element): node is HTMLElement => {
    if (node.nodeType !== Node.ELEMENT_NODE) return false;
    const htmlEl = node as HTMLElement;
    if (!paragraphTags.has(htmlEl.tagName)) {
      if (htmlEl.tagName === 'DIV' && !htmlEl.classList.contains('markdown')) {
        const hasBlockChildren = htmlEl.querySelector('p, li, blockquote, pre, h1, h2, h3, h4, h5, h6');
        if (hasBlockChildren) return false;
      } else {
        return false;
      }
    }
    const text = (htmlEl.innerText || htmlEl.textContent || '').trim();
    return text.length > 0;
  };

  // 1. Direct siblings
  let sibling = direction === 'prev' ? el.previousElementSibling : el.nextElementSibling;
  while (sibling) {
    if (isValidBlock(sibling)) {
      return sibling as HTMLElement;
    }
    if (sibling.tagName === 'UL' || sibling.tagName === 'OL') {
      const lis = sibling.querySelectorAll('li');
      if (lis.length > 0) {
        const li = direction === 'prev' ? lis[lis.length - 1] : lis[0];
        if (isValidBlock(li)) return li;
      }
    }
    sibling = direction === 'prev' ? sibling.previousElementSibling : sibling.nextElementSibling;
  }

  // 2. Parent's siblings
  let parent = el.parentElement;
  while (parent && parent !== root) {
    let parentSibling = direction === 'prev' ? parent.previousElementSibling : parent.nextElementSibling;
    while (parentSibling) {
      if (isValidBlock(parentSibling)) {
        return parentSibling as HTMLElement;
      }
      const queryBlocks = parentSibling.querySelectorAll('p, li, blockquote, pre, h1, h2, h3, h4, h5, h6');
      if (queryBlocks.length > 0) {
        const subBlock = direction === 'prev' ? queryBlocks[queryBlocks.length - 1] : queryBlocks[0];
        if (isValidBlock(subBlock)) return subBlock as HTMLElement;
      }
      parentSibling = direction === 'prev' ? parentSibling.previousElementSibling : parentSibling.nextElementSibling;
    }
    parent = parent.parentElement;
  }

  // 3. Fallback to tree traversal
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = el;
    let node: Node | null = el;
    while ((node = direction === 'prev' ? walker.previousNode() : walker.nextNode())) {
      const htmlNode = node as HTMLElement;
      if (htmlNode !== el && isValidBlock(htmlNode)) {
        if (!el.contains(htmlNode) && !htmlNode.contains(el)) {
          return htmlNode;
        }
      }
    }
  } catch (walkerErr) {
    console.error('[InsightVault] TreeWalker sibling lookup failed:', walkerErr);
  }

  return null;
}

// Scrape paragraph boundaries and support fallbacks
function extractParagraphContext(range: Range, root: HTMLElement): {
  previousParagraph: string;
  highlightedParagraph: string;
  nextParagraph: string;
} {
  let prevText = '';
  let highlightedText = '';
  let nextText = '';

  try {
    const startNode = range.startContainer;
    let highlightedEl = getParagraphAncestor(startNode, root);
    
    if (!highlightedEl) {
      highlightedEl = getParagraphAncestor(range.endContainer, root);
    }
    
    if (!highlightedEl) {
      highlightedEl = startNode.nodeType === Node.ELEMENT_NODE 
        ? (startNode as HTMLElement) 
        : startNode.parentElement;
    }

    if (highlightedEl && highlightedEl !== root) {
      highlightedText = highlightedEl.innerText || highlightedEl.textContent || '';
      
      let prevEl = findSiblingBlock(highlightedEl, 'prev', root);
      if (prevEl) {
        prevText = prevEl.innerText || prevEl.textContent || '';
      }
      
      let nextEl = findSiblingBlock(highlightedEl, 'next', root);
      if (nextEl) {
        nextText = nextEl.innerText || nextEl.textContent || '';
      }
    }
  } catch (err) {
    console.error('[InsightVault] Paragraph context extraction error:', err);
  }

  // Fallback 1: use selection text if element text was empty
  if (!highlightedText.trim()) {
    highlightedText = range.toString().trim();
  }

  // Fallback 2: if previous/next are empty, generate snippet fallback
  if (!prevText.trim() || !nextText.trim()) {
    try {
      const surrounding = getSurroundingContext(range, root, 150);
      if (!prevText.trim()) {
        prevText = surrounding.before.trim() ? '...' + surrounding.before.trim() : '';
      }
      if (!nextText.trim()) {
        nextText = surrounding.after.trim() ? surrounding.after.trim() + '...' : '';
      }
    } catch (fallbackErr) {
      console.error('[InsightVault] Fallback text snippet generation error:', fallbackErr);
    }
  }

  return {
    previousParagraph: prevText.trim(),
    highlightedParagraph: highlightedText.trim(),
    nextParagraph: nextText.trim()
  };
}

// Helper to highlight a DOM range using spans
function highlightRange(range: Range, selectionId: string, isTemporaryGlow = false): HTMLSpanElement[] {
  const startContainer = range.startContainer;
  const endContainer = range.endContainer;
  const textNodes: Text[] = [];

  function collectTextNodes(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      textNodes.push(node as Text);
    } else {
      for (let i = 0; i < node.childNodes.length; i++) {
        collectTextNodes(node.childNodes[i]);
      }
    }
  }

  const commonAncestor = range.commonAncestorContainer;
  collectTextNodes(commonAncestor);

  const selectedTextNodes: Text[] = [];
  let foundStart = false;
  for (const node of textNodes) {
    if (node === startContainer) {
      foundStart = true;
    }
    if (foundStart) {
      selectedTextNodes.push(node);
    }
    if (node === endContainer) {
      break;
    }
  }

  const spans: HTMLSpanElement[] = [];

  for (let i = 0; i < selectedTextNodes.length; i++) {
    const node = selectedTextNodes[i];
    const text = node.nodeValue || '';

    let startIdx = 0;
    let endIdx = text.length;

    if (node === startContainer) {
      startIdx = range.startOffset;
    }
    if (node === endContainer) {
      endIdx = range.endOffset;
    }

    if (startIdx === endIdx) continue;

    const beforeText = text.substring(0, startIdx);
    const selectedText = text.substring(startIdx, endIdx);
    const afterText = text.substring(endIdx);

    const span = document.createElement('span');
    span.className = isTemporaryGlow ? 'insightvault-temp-glow' : 'insightvault-highlight';
    span.setAttribute('data-selection-id', selectionId);
    span.textContent = selectedText;

    const parent = node.parentNode;
    if (parent) {
      if (afterText) {
        const afterNode = document.createTextNode(afterText);
        parent.insertBefore(afterNode, node.nextSibling);
      }
      parent.insertBefore(span, node.nextSibling);
      if (beforeText) {
        node.nodeValue = beforeText;
      } else {
        parent.removeChild(node);
      }
      spans.push(span);
    }
  }

  return spans;
}

// Helper to remove temporary glow spans
function removeTemporaryGlows(selectionId: string) {
  const spans = document.querySelectorAll(`span.insightvault-temp-glow[data-selection-id="${selectionId}"]`);
  spans.forEach(span => {
    const parent = span.parentNode;
    if (parent) {
      const textNode = document.createTextNode(span.textContent || '');
      parent.replaceChild(textNode, span);
      parent.normalize();
    }
  });
}

// Premium Toast Notification helper
function showToast(message: string, duration = 3000) {
  let toastContainer = document.getElementById('insightvault-toast-container') as HTMLDivElement | null;
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'insightvault-toast-container';
    toastContainer.className = 'insightvault-toast-container';
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement('div');
  toast.className = 'insightvault-toast';
  toast.textContent = message;
  toastContainer.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('insightvault-toast-show');
  });

  setTimeout(() => {
    toast.classList.remove('insightvault-toast-show');
    toast.classList.add('insightvault-toast-hide');
    toast.addEventListener('transitionend', () => {
      toast.remove();
    });
  }, duration);
}

// Helper to check if a DOM node is inside an editable rich text container
function isInsideEditable(node: Node | null): boolean {
  let el = node instanceof HTMLElement ? node : node?.parentElement ?? null;
  while (el) {
    if (el.contentEditable === 'true' || el.hasAttribute('contenteditable')) {
      return true;
    }
    if (el.classList.contains('contenteditable') || el.classList.contains('ProseMirror') || el.classList.contains('lexical-editor')) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

// Helper to scroll all potential containers to top to trigger virtualization loading
function scrollContainersToTop() {
  if (window.scrollY === 0) {
    window.scrollTo({ top: 10 });
  }
  window.scrollTo({ top: 0 });
  window.dispatchEvent(new Event('scroll', { bubbles: true }));
  document.dispatchEvent(new Event('scroll', { bubbles: true }));

  // Scrape and scroll any container with overflow-y auto, scroll, or overlay
  const scrollArea = document.querySelector('main') || document.body;
  const allElements = scrollArea.querySelectorAll('*');
  allElements.forEach(el => {
    try {
      const style = window.getComputedStyle(el);
      const isOverflowStyle = style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay';
      const hasOverflowHeight = el.scrollHeight > el.clientHeight && style.overflowY !== 'hidden';
      if (isOverflowStyle || hasOverflowHeight) {
        const currentScroll = el.scrollTop;
        if (currentScroll === 0) {
          el.scrollTop = 10;
        }
        el.scrollTop = 0;
        el.dispatchEvent(new Event('scroll', { bubbles: true }));
      }
    } catch (e) {
      // ignore
    }
  });

  const scrollables = document.querySelectorAll('main div.overflow-y-auto, div[class*="react-scroll-to-bottom"], main, [class*="ConversationLog"], [class*="conversation-log"]');
  scrollables.forEach(el => {
    const currentScroll = el.scrollTop;
    if (currentScroll === 0) {
      el.scrollTop = 10;
    }
    el.scrollTop = 0;
    el.dispatchEvent(new Event('scroll', { bubbles: true }));
  });
}

// Vanilla JS Selection Menu
class SelectionMenu {
  private menuElement: HTMLDivElement | null = null;
  private position: { top: number; left: number } | null = null;
  private selectedText = '';
  private selectedHtml = '';
  private conversationId = '';
  private messageId = 'unknown';
  private isLoading = false;
  private previousSelectedText = '';
  private updateTimeout: ReturnType<typeof setTimeout> | null = null;
  private lastGlowedSpans: HTMLSpanElement[] = [];
  private isGlowing = false;
  private bookmarkedInsights: Insight[] = [];
  private localHighlights: LocalHighlight[] = [];
  private currentRange: Range | null = null;
  private mutationObserver: MutationObserver | null = null;
  private lastUrl = '';
  private unsavedInsightIdsSavedThisSession: string[] = [];
  private lastLoadTimestamp = Date.now();
  private failedMatchesSet = new Set<string>();
  private inactivityTimeout: ReturnType<typeof setTimeout> | null = null;
  private isSelecting = false;

  private selectionChangeListenerRef = () => this.handleSelectionChange();
  private keydownListenerRef = (e: KeyboardEvent) => this.handleKeyDown(e);
  private mousedownListenerRef = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (this.menuElement && this.menuElement.contains(target)) {
      return;
    }
    this.isSelecting = true;
    this.hide();
  };
  private mouseupListenerRef = () => {
    this.isSelecting = false;
    this.handleSelectionChange();
  };
  private touchstartListenerRef = (e: TouchEvent) => {
    const target = e.target as HTMLElement;
    if (this.menuElement && this.menuElement.contains(target)) {
      return;
    }
    this.isSelecting = true;
    this.hide();
  };
  private touchendListenerRef = () => {
    this.isSelecting = false;
    this.handleSelectionChange();
  };
  private clickOutsideListenerRef = (e: MouseEvent) => {
    if (!this.menuElement || !this.menuElement.classList.contains('insightvault-menu-show')) return;
    const target = e.target as HTMLElement;
    if (!this.menuElement.contains(target)) {
      this.hide();
      window.getSelection()?.removeAllRanges();
    }
  };
  private mutationTimeout: ReturnType<typeof setTimeout> | null = null;

  private messageListenerRef = (message: any) => {
    console.log('[InsightVault] Message received:', message);
    if (message?.type === 'INSIGHTVAULT_SCROLL_TO_MESSAGE') {
      this.scrollToAndGlowSelection(message);
    } else if (message?.type === 'INSIGHTVAULT_HIGHLIGHTS_RELOAD') {
      this.loadConversationState();
    }
  };

  private storageListenerRef = (changes: any, areaName: string) => {
    if (!isContextValid()) return;
    if (areaName === 'local' && changes['insightvault_pending_scroll']) {
      const newValue = changes['insightvault_pending_scroll'].newValue;
      if (newValue) {
        this.checkAndProcessPendingScroll();
      }
    }
  };

  private visibilityChangeListenerRef = () => {
    if (!isContextValid()) return;
    if (document.visibilityState === 'visible') {
      this.checkAndProcessPendingScroll();
    }
  };

  private windowFocusListenerRef = () => {
    if (!isContextValid()) return;
    this.checkAndProcessPendingScroll();
  };

  constructor() {
    this.lastUrl = window.location.href;
    this.setupSelectionListener();
    this.setupMessageListener();
    this.setupStorageListener();
    this.setupVisibilityListener();
    this.setupMutationObserver();
    this.setupClickOutsideListener();
    this.loadConversationState();
  }

  public destroy() {
    console.log('[InsightVault] Destroying SelectionMenu instance');
    document.removeEventListener('selectionchange', this.selectionChangeListenerRef);
    document.removeEventListener('mousedown', this.clickOutsideListenerRef);
    document.removeEventListener('keydown', this.keydownListenerRef);
    document.removeEventListener('mousedown', this.mousedownListenerRef);
    document.removeEventListener('mouseup', this.mouseupListenerRef);
    document.removeEventListener('touchstart', this.touchstartListenerRef);
    document.removeEventListener('touchend', this.touchendListenerRef);
    document.removeEventListener('visibilitychange', this.visibilityChangeListenerRef);
    window.removeEventListener('focus', this.windowFocusListenerRef);
    
    try {
      chrome.storage.onChanged.removeListener(this.storageListenerRef);
    } catch (e) {}
    try {
      chrome.runtime.onMessage.removeListener(this.messageListenerRef);
    } catch (e) {}
    
    this.clearInactivityTimer();
    
    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
    }
    if (this.mutationTimeout) {
      clearTimeout(this.mutationTimeout);
    }
    if (this.updateTimeout) {
      clearTimeout(this.updateTimeout);
    }
    
    if (this.menuElement) {
      this.menuElement.remove();
    }
    const modalOverlay = document.getElementById('insightvault-modal-overlay');
    if (modalOverlay) {
      modalOverlay.remove();
    }
  }

  private setupSelectionListener() {
    console.log('[InsightVault] Setting up selection listener');
    document.addEventListener('selectionchange', this.selectionChangeListenerRef);
    document.addEventListener('keydown', this.keydownListenerRef);
    document.addEventListener('mousedown', this.mousedownListenerRef);
    document.addEventListener('mouseup', this.mouseupListenerRef);
    document.addEventListener('touchstart', this.touchstartListenerRef);
    document.addEventListener('touchend', this.touchendListenerRef);
  }

  private setupClickOutsideListener() {
    document.addEventListener('mousedown', this.clickOutsideListenerRef);
  }

  private setupMutationObserver() {
    this.mutationObserver = new MutationObserver(() => {
      if (!isContextValid()) {
        if (this.mutationObserver) {
          this.mutationObserver.disconnect();
        }
        if (this.mutationTimeout) {
          clearTimeout(this.mutationTimeout);
        }
        return;
      }

      if (window.location.href !== this.lastUrl) {
        this.lastUrl = window.location.href;
        this.loadConversationState();
      } else {
        if (this.mutationTimeout) {
          clearTimeout(this.mutationTimeout);
        }
        this.mutationTimeout = setTimeout(() => {
          this.applyAllStoredHighlightsToDOM();
          this.checkAndProcessPendingScroll();
        }, 300);
      }
    });

    this.mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  private clearAllHighlightsFromDOM() {
    const highlights = document.querySelectorAll('span.insightvault-highlight');
    highlights.forEach(span => {
      const parent = span.parentNode;
      if (parent) {
        const textNode = document.createTextNode(span.textContent || '');
        parent.replaceChild(textNode, span);
        parent.normalize();
      }
    });
  }

  private async loadConversationState() {
    this.lastLoadTimestamp = Date.now();
    this.failedMatchesSet.clear();
    const convoId = getConversationId();
    if (!convoId || convoId === 'unsaved') {
      this.bookmarkedInsights = [];
      this.localHighlights = [];
      this.clearAllHighlightsFromDOM();
      return;
    }

    const convoTitle = getConversationTitle();

    // Trigger self-healing check for old unsaved insights belonging to this chat title
    if (isContextValid()) {
      chrome.runtime.sendMessage({
        type: 'INSIGHTVAULT_HEAL_UNSAVED_INSIGHTS',
        conversationId: convoId,
        conversationTitle: convoTitle
      }, () => {
        if (chrome.runtime.lastError) { /* ignore */ }
      });

      chrome.runtime.sendMessage({ type: 'INSIGHTVAULT_GET_UNSAVED_INSIGHTS' }, (res) => {
        if (chrome.runtime.lastError || !res?.ok || !res.insights) return;
        const unsavedInsights = res.insights as Insight[];
        for (const insight of unsavedInsights) {
          if (!insight.id) continue;
          
          let shouldHeal = false;
          
          // 1. Message ID exists in the DOM
          if (insight.messageId && insight.messageId !== 'unknown') {
            const el = document.querySelector(`[data-message-id="${insight.messageId}"]`);
            if (el) {
              shouldHeal = true;
            }
          }
          
          // 2. Fuzzy text match if the highlight text is unique and found in the DOM
          if (!shouldHeal && insight.highlightText && insight.highlightText.length > 25) {
            const range = resolveHighlightRange(
              document.body,
              insight.highlightText,
              insight.domPath,
              insight.startOffset,
              insight.endOffset,
              insight.contextBefore,
              insight.contextAfter,
              insight.previousParagraph,
              insight.nextParagraph
            );
            if (range) {
              shouldHeal = true;
            }
          }
          
          if (shouldHeal) {
            console.log(`[InsightVault] Dynamic healing matched unsaved insight ${insight.id} to conversation ${convoId}`);
            chrome.runtime.sendMessage({
              type: 'INSIGHTVAULT_HEAL_SINGLE_INSIGHT',
              insightId: insight.id,
              newConversationId: convoId,
              conversationTitle: convoTitle
            }, () => {
              if (chrome.runtime.lastError) { /* ignore */ }
            });
          }
        }
      });
    }

    // Check if we transitioned from 'unsaved' to a real conversation UUID
    if (this.conversationId === 'unsaved' && this.unsavedInsightIdsSavedThisSession.length > 0) {
      const idsToUpdate = [...this.unsavedInsightIdsSavedThisSession];
      this.unsavedInsightIdsSavedThisSession = [];
      try {
        await new Promise<void>((resolve, reject) => {
          chrome.runtime.sendMessage({
            type: 'INSIGHTVAULT_UPDATE_UNSAVED_CONVERSATION_ID',
            insightIds: idsToUpdate,
            newConversationId: convoId,
            newConversationTitle: getConversationTitle()
          }, (res) => {
            if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
            else if (res?.error) reject(new Error(res.error));
            else resolve();
          });
        });
        console.log(`[InsightVault] Migrated ${idsToUpdate.length} unsaved insights to new conversation ID: ${convoId}`);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (errMsg.includes('context invalidated') || errMsg.includes('Context invalidated')) {
          if (this.mutationObserver) {
            this.mutationObserver.disconnect();
          }
          return;
        }
        console.error('[InsightVault] Failed to migrate unsaved insights:', err);
      }
    }

    this.conversationId = convoId;

    // Clear existing DOM highlights before reloading to keep synced
    this.clearAllHighlightsFromDOM();

    if (!isContextValid()) {
      console.warn('[InsightVault] Extension context is invalid. Please refresh the page.');
      return;
    }

    // Load bookmarks from IndexedDB (via background)
    try {
      const response = await new Promise<any>((resolve, reject) => {
        chrome.runtime.sendMessage({
          type: 'INSIGHTVAULT_GET_CONVERSATION_INSIGHTS',
          conversationId: convoId
        }, (res) => {
          if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
          else resolve(res);
        });
      });
      if (response && response.ok) {
        this.bookmarkedInsights = response.insights || [];
      }
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      if (errMsg.includes('context invalidated') || errMsg.includes('Context invalidated')) {
        if (this.mutationObserver) {
          this.mutationObserver.disconnect();
        }
        return;
      }
      console.error('[InsightVault] Failed to load conversation insights:', e);
    }

    // Load local highlights
    this.localHighlights = await getLocalHighlights(convoId);

    // Apply highlights to DOM
    this.applyAllStoredHighlightsToDOM();
    this.checkAndProcessPendingScroll();
  }

  private async checkAndProcessPendingScroll() {
    if (this.isGlowing) return;
    if (!isContextValid()) return;

    try {
      const currentConvoId = getConversationId();
      const currentUrl = window.location.href;

      const key = 'insightvault_pending_scroll';
      const res = await new Promise<any>((resolve) => {
        chrome.storage.local.get([key], (r) => resolve(r));
      });

      const pending = res[key];
      if (!pending) return;

      let isMatch = false;

      if (pending.conversationId && pending.conversationId !== 'unsaved' && currentConvoId !== 'unsaved') {
        isMatch = (currentConvoId.toLowerCase() === pending.conversationId.toLowerCase());
      }

      if (!isMatch && pending.pageUrl) {
        try {
          const currentPath = new URL(currentUrl).pathname.replace(/\/$/, '').toLowerCase();
          const pendingPath = new URL(pending.pageUrl).pathname.replace(/\/$/, '').toLowerCase();
          isMatch = (currentPath === pendingPath);
        } catch (e) {
          // ignore
        }
      }

      if (isMatch) {
        // Check if any message element is rendered (indicates the chat has loaded)
        const anyMessageEl = document.querySelector('[data-message-id]');
        if (anyMessageEl) {
          // Found at least one message! Let's clear the pending scroll first to prevent repeat execution
          await new Promise<void>((resolve) => {
            chrome.storage.local.remove([key], () => resolve());
          });

          // Wait for event listeners to settle if page was recently loaded/routed
          const timeSinceLoad = Date.now() - this.lastLoadTimestamp;
          const delay = timeSinceLoad < 3000 ? 1200 : 0;

          setTimeout(() => {
            this.scrollToAndGlowSelection(pending);
          }, delay);
        } else {
          // If the pending scroll is too old (e.g. older than 25 seconds), discard it to avoid stale scrolls
          if (Date.now() - pending.timestamp > 25000) {
            await new Promise<void>((resolve) => {
              chrome.storage.local.remove([key], () => resolve());
            });
          }
        }
      } else {
        // Mismatch between pending scroll convo/URL and current page!
        // If the pending scroll is very recent (e.g. less than 10 seconds old),
        // and we are currently on a different page (like 'unsaved' or another conversation),
        // it means we failed to load the target conversation (e.g., redirected).
        if (Date.now() - pending.timestamp < 10000) {
          const isUnsaved = currentConvoId === 'unsaved';
          const hasMain = document.querySelector('main');
          if (isUnsaved && hasMain) {
            await new Promise<void>((resolve) => {
              chrome.storage.local.remove([key], () => resolve());
            });
            showToast('Unable to locate conversation. It may have been deleted.');
          }
        } else {
          // Discard old stale pending scrolls for other conversations
          await new Promise<void>((resolve) => {
            chrome.storage.local.remove([key], () => resolve());
          });
        }
      }
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      if (errMsg.includes('context invalidated') || errMsg.includes('Context invalidated')) {
        if (this.mutationObserver) {
          this.mutationObserver.disconnect();
        }
        return;
      }
      console.error('[InsightVault] Error checking pending scroll:', e);
    }
  }

  private applyAllStoredHighlightsToDOM() {
    if (this.isGlowing) return;

    const allStored = [
      ...this.bookmarkedInsights.filter(i => i.selectionId && i.domPath).map(i => ({
        id: i.selectionId!,
        text: i.highlightText,
        domPath: i.domPath!,
        startOffset: i.startOffset!,
        endOffset: i.endOffset!,
        messageId: i.messageId,
        contextBefore: i.contextBefore,
        contextAfter: i.contextAfter,
        previousParagraph: i.previousParagraph,
        nextParagraph: i.nextParagraph,
      })),
      ...this.localHighlights
    ];

    for (const h of allStored) {
      if (this.failedMatchesSet.has(h.id)) continue;

      const existingSpans = document.querySelectorAll(`span.insightvault-highlight[data-selection-id="${h.id}"]`);
      if (existingSpans.length > 0) continue;

      const messageEl = h.messageId && h.messageId !== 'unknown'
        ? document.querySelector(`[data-message-id="${h.messageId}"]`) as HTMLElement | null
        : null;

      // Skip search if the message element is virtualized out of the DOM
      if (h.messageId && h.messageId !== 'unknown' && !messageEl) {
        continue;
      }

      const parentEl = messageEl || document.body;

      if (isInsideEditable(parentEl)) continue;

      const range = resolveHighlightRange(
        parentEl,
        h.text,
        h.domPath,
        h.startOffset,
        h.endOffset,
        h.contextBefore,
        h.contextAfter,
        h.previousParagraph,
        h.nextParagraph
      );

      if (range) {
        highlightRange(range, h.id);
      } else {
        // If the element is present but text search fails, add to failedMatchesSet (if not streaming)
        if (messageEl) {
          const isStreaming = messageEl.classList.contains('result-streaming') ||
                              messageEl.querySelector('.result-streaming') !== null;
          if (!isStreaming) {
            this.failedMatchesSet.add(h.id);
            console.log(`[InsightVault] Bypassing future DOM searches for highlight: ${h.id} (not found and not streaming)`);
          }
        } else {
          this.failedMatchesSet.add(h.id);
        }
      }
    }
  }

  private handleSelectionChange() {
    if (!isContextValid()) {
      document.removeEventListener('selectionchange', this.selectionChangeListenerRef);
      document.removeEventListener('mousedown', this.clickOutsideListenerRef);
      document.removeEventListener('keydown', this.keydownListenerRef);
      document.removeEventListener('mousedown', this.mousedownListenerRef);
      document.removeEventListener('mouseup', this.mouseupListenerRef);
      document.removeEventListener('touchstart', this.touchstartListenerRef);
      document.removeEventListener('touchend', this.touchendListenerRef);
      if (this.mutationObserver) {
        this.mutationObserver.disconnect();
      }
      if (this.mutationTimeout) {
        clearTimeout(this.mutationTimeout);
      }
      return;
    }
    if (this.isGlowing) return;
    if (this.isSelecting) return; // Skip if still dragging

    if (this.updateTimeout) {
      clearTimeout(this.updateTimeout);
    }

    this.updateTimeout = setTimeout(() => {
      this.processSelection();
    }, 150);
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      this.hide();
      window.getSelection()?.removeAllRanges();
    }
  }

  private startInactivityTimer(delay = 6000) {
    this.clearInactivityTimer();
    this.inactivityTimeout = setTimeout(() => {
      this.hide();
      window.getSelection()?.removeAllRanges();
    }, delay);
  }

  private clearInactivityTimer() {
    if (this.inactivityTimeout) {
      clearTimeout(this.inactivityTimeout);
      this.inactivityTimeout = null;
    }
  }

  private processSelection() {
    if (this.isGlowing) return;

    const modalOverlay = document.getElementById('insightvault-modal-overlay');
    if (modalOverlay && modalOverlay.style.display === 'flex') {
      return;
    }

    const selection = window.getSelection();
    const text = (selection?.toString() ?? '').trim();

    if (!text || !selection || selection.rangeCount === 0) {
      if (this.previousSelectedText) {
        this.hide();
        this.previousSelectedText = '';
      }
      return;
    }

    if (text === this.previousSelectedText) {
      return;
    }

    this.previousSelectedText = text;

    const range = selection.getRangeAt(0);
    const rects = range.getClientRects();
    if (rects.length === 0) return;
    const lastRect = rects[rects.length - 1];

    const anchorEl = range.commonAncestorContainer;
    const anchorElElement = anchorEl instanceof HTMLElement ? anchorEl : anchorEl.parentElement;
    if (
      anchorElElement && (
        anchorElElement.closest('#insightvault-root, #insightvault-toast-container, #insightvault-modal-overlay, .insightvault-menu') ||
        anchorElElement.tagName === 'INPUT' ||
        anchorElElement.tagName === 'TEXTAREA'
      )
    ) {
      return;
    }

    const messageEl = getMessageElementFromNode(range.commonAncestorContainer);

    this.selectedText = this.previousSelectedText;
    this.conversationId = getConversationId();
    this.messageId = messageEl ? getMessageId(range.commonAncestorContainer) : 'unknown';
    this.currentRange = range.cloneRange();

    try {
      const container = document.createElement('div');
      container.appendChild(this.currentRange.cloneContents());
      let html = container.innerHTML;

      // Walk up the DOM to preserve immediate formatting tags for tight selections
      let node: Node | null = this.currentRange.commonAncestorContainer;
      if (node.nodeType === Node.TEXT_NODE) {
        node = node.parentNode;
      }
      
      const preserveTags = [
        'strong', 'b', 'em', 'i', 'u', 's', 'code', 
        'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 
        'li', 'ul', 'ol', 'blockquote', 'pre',
        'th', 'td', 'tr', 'table', 'tbody', 'thead'
      ];

      while (node && node instanceof HTMLElement && !node.hasAttribute('data-message-id') && node.id !== 'insightvault-root') {
        const tagName = node.tagName.toLowerCase();
        if (preserveTags.includes(tagName)) {
           const clone = node.cloneNode(false) as HTMLElement;
           clone.innerHTML = html;
           html = clone.outerHTML;
        }
        node = node.parentNode;
      }
      
      this.selectedHtml = html;
    } catch (err) {
      console.error('[InsightVault] Failed to capture HTML of selection:', err);
      this.selectedHtml = '';
    }

    // Prevent re-prompting if this selection text inside the message is already bookmarked
    const isAlreadyBookmarked = this.bookmarkedInsights.some(
      (insight) =>
        insight.messageId === this.messageId &&
        (insight.highlightText || '').trim() === this.selectedText.trim()
    );

    if (isAlreadyBookmarked) {
      this.hide();
      return;
    }

    const bubbleWidth = 112;
    const bubbleHeight = 36;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let targetTop = 0;
    let targetLeft = 0;
    let positioned = false;

    // Candidate 1: Right of selection end (centered vertically with last line)
    const rightLeft = lastRect.right + 8;
    const rightTop = lastRect.bottom - lastRect.height / 2 - bubbleHeight / 2;
    if (
      rightLeft + bubbleWidth < viewportWidth - 16 &&
      rightTop > 8 &&
      rightTop + bubbleHeight < viewportHeight - 8
    ) {
      targetLeft = rightLeft;
      targetTop = rightTop;
      positioned = true;
    }

    // Candidate 2: Below selection end (aligned right edge)
    if (!positioned) {
      const belowLeft = lastRect.right - bubbleWidth;
      const belowTop = lastRect.bottom + 8;
      if (
        belowLeft > 16 &&
        belowTop + bubbleHeight < viewportHeight - 16
      ) {
        targetLeft = belowLeft;
        targetTop = belowTop;
        positioned = true;
      }
    }

    // Candidate 3: Above selection (aligned right edge) - Fallback
    if (!positioned) {
      targetLeft = Math.max(16, Math.min(viewportWidth - bubbleWidth - 16, lastRect.right - bubbleWidth));
      targetTop = Math.max(8, lastRect.top - bubbleHeight - 8);
    }

    // Absolute positioning page coordinates
    this.position = {
      top: targetTop + window.scrollY,
      left: targetLeft + window.scrollX,
    };

    this.show();
  }

  private show() {
    if (!this.menuElement) {
      this.menuElement = document.createElement('div');
      this.menuElement.id = 'insightvault-menu';
      this.menuElement.className = 'insightvault-menu insightvault-menu-hide';
      document.body.appendChild(this.menuElement);

      this.menuElement.innerHTML = `
        <button class="insightvault-menu-btn insightvault-menu-primary" id="insightvault-open-modal-btn" title="Save highlight/bookmark">
          Save Insight
        </button>
      `;

      const btn = this.menuElement.querySelector('#insightvault-open-modal-btn') as HTMLButtonElement;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.hide();
        this.showModal();
      });

      this.menuElement.addEventListener('mouseenter', () => {
        this.clearInactivityTimer();
      });

      this.menuElement.addEventListener('mouseleave', () => {
        this.startInactivityTimer(3000);
      });
    }

    if (this.position) {
      this.menuElement.style.top = `${this.position.top}px`;
      this.menuElement.style.left = `${this.position.left}px`;
    }

    this.menuElement.classList.remove('insightvault-menu-hide');
    void this.menuElement.offsetWidth; // Force reflow
    this.menuElement.classList.add('insightvault-menu-show');

    this.startInactivityTimer(6000);
  }

  private hide() {
    if (this.menuElement && this.menuElement.classList.contains('insightvault-menu-show')) {
      this.menuElement.classList.remove('insightvault-menu-show');
      this.menuElement.classList.add('insightvault-menu-hide');
    }
    this.position = null;
    this.clearInactivityTimer();
  }

  private showModal() {
    getCollectionsViaBackground().then((collections) => {
      const defaultName = getDefaultInsightName(this.selectedText);

      let modalOverlay = document.getElementById('insightvault-modal-overlay') as HTMLDivElement | null;
      if (!modalOverlay) {
        modalOverlay = document.createElement('div');
        modalOverlay.id = 'insightvault-modal-overlay';
        modalOverlay.className = 'insightvault-modal-overlay';
        document.body.appendChild(modalOverlay);
      }

      const collectionsHTML = collections.map((coll) => `
        <label class="insightvault-collection-option">
          <input type="radio" name="insightvault-collection-select" value="${coll.id}" ${coll.id === 'my-insights' ? 'checked' : ''}>
          <span class="insightvault-radio-label">${coll.name}</span>
        </label>
      `).join('');

      modalOverlay.innerHTML = `
        <div class="insightvault-modal">
          <div class="insightvault-modal-header">
            <h3>Save Insight</h3>
          </div>
          <div class="insightvault-modal-body">
            <div class="insightvault-field">
              <label for="insightvault-name-input">Insight Name <span class="insightvault-required">*</span></label>
              <input type="text" id="insightvault-name-input" class="insightvault-text-input" placeholder="e.g. Key Concept" value="${defaultName}">
            </div>
            
            <div class="insightvault-field">
              <label>Save To</label>
              <div class="insightvault-collections-list">
                ${collectionsHTML}
              </div>
              <div class="insightvault-create-collection-inline">
                <input type="text" id="insightvault-new-collection-input" class="insightvault-text-input-sm" placeholder="Create new collection...">
                <button type="button" id="insightvault-add-collection-btn" class="insightvault-btn-sm">+ Create</button>
              </div>
            </div>

            <div class="insightvault-field">
              <label for="insightvault-notes-input">Notes (Optional)</label>
              <textarea id="insightvault-notes-input" class="insightvault-textarea-input" placeholder="Thoughts, reminders, explanations, exam tips, action items, or personal understanding..." rows="4"></textarea>
            </div>
          </div>
          <div class="insightvault-modal-footer">
            <button type="button" id="insightvault-cancel-btn" class="insightvault-btn-secondary">Cancel</button>
            <button type="button" id="insightvault-save-btn" class="insightvault-btn-primary">Save Insight</button>
          </div>
        </div>
      `;

      modalOverlay.style.display = 'flex';

      const nameInput = document.getElementById('insightvault-name-input') as HTMLInputElement;
      const newCollectionInput = document.getElementById('insightvault-new-collection-input') as HTMLInputElement;
      const addCollectionBtn = document.getElementById('insightvault-add-collection-btn') as HTMLButtonElement;
      const cancelBtn = document.getElementById('insightvault-cancel-btn') as HTMLButtonElement;
      const saveBtn = document.getElementById('insightvault-save-btn') as HTMLButtonElement;
      const collectionsListContainer = modalOverlay.querySelector('.insightvault-collections-list') as HTMLDivElement;

      addCollectionBtn.addEventListener('click', async () => {
        const name = newCollectionInput.value.trim();
        if (!name) return;

        try {
          addCollectionBtn.disabled = true;
          const newColl = await createCollectionViaBackground(name);
          newCollectionInput.value = '';

          const label = document.createElement('label');
          label.className = 'insightvault-collection-option';
          label.innerHTML = `
            <input type="radio" name="insightvault-collection-select" value="${newColl.id}" checked>
            <span class="insightvault-radio-label">${newColl.name}</span>
          `;
          collectionsListContainer.appendChild(label);
        } catch (error) {
          console.error('[InsightVault] Failed to create collection:', error);
          alert('Failed to create collection.');
        } finally {
          addCollectionBtn.disabled = false;
        }
      });

      cancelBtn.addEventListener('click', () => {
        modalOverlay!.style.display = 'none';
        window.getSelection()?.removeAllRanges();
      });

      saveBtn.addEventListener('click', async () => {
        let title = nameInput.value.trim();
        if (!title) {
          title = getDefaultInsightName(this.selectedText);
        }

        const selectedCollectionInput = modalOverlay!.querySelector('input[name="insightvault-collection-select"]:checked') as HTMLInputElement;
        const collectionId = selectedCollectionInput ? selectedCollectionInput.value : 'my-insights';

        const notesInput = document.getElementById('insightvault-notes-input') as HTMLTextAreaElement;
        const notes = notesInput ? notesInput.value.trim() : '';

        try {
          saveBtn.disabled = true;
          saveBtn.innerText = 'Saving...';

          await this.executeSave(title, collectionId, true, true, notes);

          modalOverlay!.style.display = 'none';
          window.getSelection()?.removeAllRanges();
        } catch (error) {
          console.error('[InsightVault] Failed to save:', error);
          showToast('Error saving');
        } finally {
          saveBtn.disabled = false;
          saveBtn.innerText = 'Save Insight';
        }
      });
    }).catch((err) => {
      console.error('[InsightVault] Failed to get collections:', err);
      showToast('❌ Failed to load collections. Please refresh.');
    });
  }

  private async executeSave(title: string, collectionId: string, doHighlight: boolean, doBookmark: boolean, notes = '') {
    if (!this.selectedText || !this.currentRange || this.isLoading) return;

    if (!isContextValid()) {
      showToast('⚠️ Extension updated/reloaded. Please refresh the page to save.');
      this.hide();
      return;
    }

    this.isLoading = true;

    const messageEl = getMessageElementFromNode(this.currentRange.commonAncestorContainer);
    const parentEl = messageEl || document.body;

    const uniqueSelectionId = `sel_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const pageUrl = window.location.href;
    const timestamp = new Date().toISOString();

    let domPath = '';
    let startOffset = 0;
    let endOffset = 0;
    try {
      const serialized = serializeRange(this.currentRange, parentEl);
      domPath = serialized.domPath;
      startOffset = serialized.startOffset;
      endOffset = serialized.endOffset;
    } catch (err) {
      console.error('[InsightVault] Failed to serialize range:', err);
    }

    let contextBefore = '';
    let contextAfter = '';
    try {
      const surrounding = getSurroundingContext(this.currentRange, parentEl);
      contextBefore = surrounding.before;
      contextAfter = surrounding.after;
    } catch (err) {
      console.error('[InsightVault] Failed to get surrounding context:', err);
    }

    let previousParagraph = '';
    let highlightedParagraph = '';
    let nextParagraph = '';
    try {
      const paragraphs = extractParagraphContext(this.currentRange, parentEl);
      previousParagraph = paragraphs.previousParagraph;
      highlightedParagraph = paragraphs.highlightedParagraph;
      nextParagraph = paragraphs.nextParagraph;
    } catch (err) {
      console.error('[InsightVault] Failed to extract paragraph context:', err);
    }

    const selectionObj = {
      id: uniqueSelectionId,
      text: this.selectedText,
      url: pageUrl,
      timestamp: Date.now(),
      domPath,
      startOffset,
      endOffset,
      messageId: this.messageId,
      contextBefore,
      contextAfter,
      previousParagraph,
      highlightedParagraph,
      nextParagraph
    };

    try {
      if (doHighlight && !isInsideEditable(this.currentRange.commonAncestorContainer)) {
        try {
          highlightRange(this.currentRange, uniqueSelectionId);
          await saveLocalHighlight(this.conversationId, selectionObj);
          this.localHighlights.push(selectionObj);
        } catch (domErr) {
          console.warn('[InsightVault] DOM highlighting failed, skipping visual span:', domErr);
        }
      }

      if (doBookmark) {
        // Detect if the selection is a code snippet and identify its language
        const { isCode, language: codeLanguage } = detectCodeInsight(this.selectedText, this.selectedHtml);

        const newInsight: Insight = {
          title,
          highlightText: this.selectedText,
          highlightHtml: this.selectedHtml,
          notes,
          contextSnippet: getContextSnippet(messageEl, this.selectedText),
          collectionId,
          conversationId: this.conversationId,
          conversationTitle: getConversationTitle(),
          messageId: this.messageId,
          createdAt: timestamp,
          pinned: false,
          selectionId: uniqueSelectionId,
          domPath,
          startOffset,
          endOffset,
          pageUrl,
          contextBefore,
          contextAfter,
          previousParagraph,
          highlightedParagraph,
          nextParagraph,
          isCode,
          codeLanguage: isCode ? codeLanguage : undefined,
        };

        const insightId = await saveInsightViaBackground(newInsight);

        if (this.conversationId === 'unsaved' && insightId) {
          this.unsavedInsightIdsSavedThisSession.push(insightId);
        }

        chrome.runtime.sendMessage({
          type: 'INSIGHTVAULT_INSIGHT_SAVED',
          insightId,
        }).catch(() => { });

        newInsight.id = insightId;
        this.bookmarkedInsights.push(newInsight);
      }

      this.hide();

      showToast('Saved ✓', 1500);

    } catch (error) {
      console.error('[InsightVault] Failed to save:', error);
      showToast('Error saving');
    } finally {
      this.isLoading = false;
    }
  }

  private setupMessageListener() {
    chrome.runtime.onMessage.addListener((message) => {
      console.log('[InsightVault] Message received:', message);
      if (message?.type === 'INSIGHTVAULT_SCROLL_TO_MESSAGE') {
        this.scrollToAndGlowSelection(message);
      } else if (message?.type === 'INSIGHTVAULT_HIGHLIGHTS_RELOAD') {
        this.loadConversationState();
      }
    });
  }

  private setupStorageListener() {
    if (!isContextValid()) return;
    try {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (!isContextValid()) return;
        if (areaName === 'local' && changes['insightvault_pending_scroll']) {
          const newValue = changes['insightvault_pending_scroll'].newValue;
          if (newValue) {
            this.checkAndProcessPendingScroll();
          }
        }
      });
    } catch (e) {
      console.warn('[InsightVault] Failed to setup storage listener:', e);
    }
  }

  private setupVisibilityListener() {
    if (!isContextValid()) return;
    try {
      document.addEventListener('visibilitychange', () => {
        if (!isContextValid()) return;
        if (document.visibilityState === 'visible') {
          this.checkAndProcessPendingScroll();
        }
      });
      window.addEventListener('focus', () => {
        if (!isContextValid()) return;
        this.checkAndProcessPendingScroll();
      });
    } catch (e) {
      console.warn('[InsightVault] Failed to setup visibility listener:', e);
    }
  }

  private async scrollToAndGlowSelection(message: any) {
    const { insightId, messageId, highlightText, selectionId, domPath, startOffset, endOffset } = message;

    // Clear pending scroll static key
    if (isContextValid()) {
      chrome.storage.local.remove(['insightvault_pending_scroll']).catch(() => { });
    }

    this.isGlowing = true;

    // Safety net: always reset isGlowing after 12 seconds regardless of what happens
    const glowSafetyTimeout = setTimeout(() => {
      if (this.isGlowing) {
        console.warn('[InsightVault] isGlowing safety timeout triggered — resetting stuck glow state');
        this.isGlowing = false;
      }
    }, 12000);

    try {

    if (this.lastGlowedSpans.length > 0) {
      this.lastGlowedSpans.forEach(span => span.classList.remove('insightvault-glow-active'));
    }

    let messageEl: HTMLElement | null = null;
    let finalMessageId = messageId || 'unknown';
    let resolvedRange: Range | null = null;

    // 1. First, check if message is already in DOM
    if (finalMessageId && finalMessageId !== 'unknown') {
      messageEl = document.querySelector(`[data-message-id="${finalMessageId}"]`) as HTMLElement | null;
      if (messageEl) {
        resolvedRange = resolveHighlightRange(
          messageEl,
          highlightText,
          domPath,
          startOffset,
          endOffset,
          message.contextBefore,
          message.contextAfter,
          message.previousParagraph,
          message.nextParagraph
        );
      }
    }

    // 2. If message not found or range not resolved inside it, try searching the whole page immediately
    if (!resolvedRange) {
      resolvedRange = resolveHighlightRange(
        document.body,
        highlightText,
        domPath,
        startOffset,
        endOffset,
        message.contextBefore,
        message.contextAfter,
        message.previousParagraph,
        message.nextParagraph
      );
      if (resolvedRange) {
        messageEl = getMessageElementFromNode(resolvedRange.commonAncestorContainer);
        if (messageEl) {
          const realMessageId = messageEl.getAttribute('data-message-id') || 'unknown';
          finalMessageId = realMessageId;
        }
      }
    }

    // 3. Only if it is NOT found in the current DOM, scroll up to load older history
    if (!resolvedRange) {
      console.log('[InsightVault] Highlight not found in current DOM. Scrolling up to load older messages...');
      let retries = 25; // 7.5 seconds budget max
      while (retries > 0 && !resolvedRange) {
        scrollContainersToTop();
        await new Promise(r => setTimeout(r, 300));

        // Re-check by message element first
        if (finalMessageId && finalMessageId !== 'unknown') {
          messageEl = document.querySelector(`[data-message-id="${finalMessageId}"]`) as HTMLElement | null;
          if (messageEl) {
            resolvedRange = resolveHighlightRange(
              messageEl,
              highlightText,
              domPath,
              startOffset,
              endOffset,
              message.contextBefore,
              message.contextAfter,
              message.previousParagraph,
              message.nextParagraph
            );
          }
        }

        // Re-check document body
        if (!resolvedRange) {
          resolvedRange = resolveHighlightRange(
            document.body,
            highlightText,
            domPath,
            startOffset,
            endOffset,
            message.contextBefore,
            message.contextAfter,
            message.previousParagraph,
            message.nextParagraph
          );
          if (resolvedRange) {
            messageEl = getMessageElementFromNode(resolvedRange.commonAncestorContainer);
            if (messageEl) {
              const realMessageId = messageEl.getAttribute('data-message-id') || 'unknown';
              finalMessageId = realMessageId;
            }
          }
        }

        retries--;
        console.log(`[InsightVault] Scrolling/searching older history. Retries remaining: ${retries}`);
      }
    }

    // 4. Heal the old highlight's range and message ID coordinates in IndexedDB if resolved during full-page fallback
    if (resolvedRange && messageEl && finalMessageId !== 'unknown' && isContextValid() && insightId) {
      try {
        const { domPath: healedPath, startOffset: healedStart, endOffset: healedEnd } = serializeRange(resolvedRange, messageEl);
        chrome.runtime.sendMessage({
          type: 'INSIGHTVAULT_HEAL_INSIGHT_DOM_PROPERTIES',
          insightId,
          messageId: finalMessageId,
          domPath: healedPath,
          startOffset: healedStart,
          endOffset: healedEnd
        }, () => {
          if (chrome.runtime.lastError) { /* ignore */ }
        });
      } catch (err) {
        console.error('[InsightVault] Failed to serialize range for healing:', err);
      }
    }

    if (!messageEl) {
      if (resolvedRange) {
        // Fallback Scroll & Highlight directly using the resolved range if no message container was found
        const parentEl = resolvedRange.startContainer.parentElement;
        if (parentEl) {
          parentEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (isInsideEditable(parentEl)) {
            // Safe glow for editable areas
            parentEl.classList.remove('insightvault-glow-active');
            void parentEl.offsetWidth; // force reflow
            parentEl.classList.add('insightvault-glow-active');
            setTimeout(() => {
              parentEl.classList.remove('insightvault-glow-active');
              this.isGlowing = false;
            }, 2400);
            return;
          }
          const isTemp = !selectionId;
          const spans = highlightRange(resolvedRange, selectionId || 'temp_glow', isTemp);
          if (spans.length > 0) {
            spans[0].scrollIntoView({ behavior: 'smooth', block: 'center' });

            // Trigger active glow (restart animation using reflow)
            spans.forEach(span => {
              span.classList.remove('insightvault-glow-active');
              void span.offsetWidth; // Force reflow to restart CSS animation
              span.classList.add('insightvault-glow-active');
            });
            this.lastGlowedSpans = spans;

            setTimeout(() => {
              spans.forEach(span => span.classList.remove('insightvault-glow-active'));
              if (spans.some(span => span.classList.contains('insightvault-temp-glow'))) {
                removeTemporaryGlows(selectionId || 'temp_glow');
              }
              this.isGlowing = false;
            }, 2400);
            return;
          }
        }
      }

      console.warn('[InsightVault] Could not find message element for text context:', finalMessageId);
      showToast('Highlight not found. Try scrolling up manually to load older messages.');
      this.isGlowing = false;
      return;
    }

    messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

    let spansToGlow: HTMLSpanElement[] = [];

    if (selectionId) {
      const existing = messageEl.querySelectorAll(`span[data-selection-id="${selectionId}"]`);
      if (existing.length > 0) {
        spansToGlow = Array.from(existing) as HTMLSpanElement[];
      }
    }

    if (spansToGlow.length === 0) {
      // Re-use resolved range if found during fallback search, otherwise resolve
      let range = resolvedRange;
      if (!range) {
        range = resolveHighlightRange(
          messageEl,
          highlightText,
          domPath,
          startOffset,
          endOffset,
          message.contextBefore,
          message.contextAfter,
          message.previousParagraph,
          message.nextParagraph
        );
      }

      if (range) {
        const isEditableArea = isInsideEditable(messageEl || document.body);
        if (isEditableArea) {
          // For editable zones, scroll to the paragraph and glow it without injecting DOM highlight spans (prevents editor corruption)
          const parentEl = range.startContainer.parentElement;
          if (parentEl) {
            parentEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            parentEl.classList.remove('insightvault-glow-active');
            void parentEl.offsetWidth; // force reflow
            parentEl.classList.add('insightvault-glow-active');
            setTimeout(() => {
              parentEl.classList.remove('insightvault-glow-active');
              this.isGlowing = false;
            }, 2400);
            return;
          }
        } else {
          // Since the user is navigating to a saved highlight, highlight it permanently
          const isTemp = !selectionId;
          spansToGlow = highlightRange(range, selectionId || 'temp_glow', isTemp);

          // Keep local highlights list in sync so the MutationObserver doesn't un-apply it
          if (selectionId && isContextValid()) {
            try {
              const pageUrl = window.location.href;
              const { domPath: finalDomPath, startOffset: finalStart, endOffset: finalEnd } = serializeRange(range, messageEl || document.body);
              const selectionObj: LocalHighlight = {
                id: selectionId,
                text: highlightText,
                url: pageUrl,
                timestamp: Date.now(),
                domPath: finalDomPath,
                startOffset: finalStart,
                endOffset: finalEnd,
                messageId: finalMessageId,
                contextBefore: message.contextBefore,
                contextAfter: message.contextAfter
              };
              if (!this.localHighlights.some(h => h.id === selectionId)) {
                this.localHighlights.push(selectionObj);
                saveLocalHighlight(this.conversationId, selectionObj).catch(() => { });
              }
            } catch (e) {
              console.error('[InsightVault] Failed to register local highlight from scroll:', e);
            }
          }
        }
      }
    }

    if (spansToGlow.length > 0) {
      spansToGlow[0].scrollIntoView({ behavior: 'smooth', block: 'center' });

      // Trigger active glow (restart animation using reflow)
      spansToGlow.forEach(span => {
        span.classList.remove('insightvault-glow-active');
        void span.offsetWidth; // Force reflow to restart CSS animation
        span.classList.add('insightvault-glow-active');
      });
      this.lastGlowedSpans = spansToGlow;

      setTimeout(() => {
        spansToGlow.forEach(span => span.classList.remove('insightvault-glow-active'));
        if (spansToGlow.some(span => span.classList.contains('insightvault-temp-glow'))) {
          removeTemporaryGlows(selectionId || 'temp_glow');
        }
        this.isGlowing = false;
      }, 2400);
    } else {
      // Glow the whole message block
      messageEl.classList.remove('insightvault-glow-active');
      void messageEl.offsetWidth; // Force reflow to restart CSS animation
      messageEl.classList.add('insightvault-glow-active');
      setTimeout(() => {
        messageEl.classList.remove('insightvault-glow-active');
        this.isGlowing = false;
      }, 2400);
    }
    } catch (err) {
      console.error('[InsightVault] Error in scrollToAndGlowSelection:', err);
      this.isGlowing = false;
    } finally {
      clearTimeout(glowSafetyTimeout);
    }
  }
}

let isLocalMounted = false;

function mount() {
  if (isLocalMounted) return;
  console.log('[InsightVault] Attempting to mount');

  // Clean up any existing elements from previous/orphaned installations
  const existingRoot = document.getElementById('insightvault-root');
  if (existingRoot) {
    existingRoot.remove();
  }
  const existingMenu = document.getElementById('insightvault-menu');
  if (existingMenu) {
    existingMenu.remove();
  }
  const existingModal = document.getElementById('insightvault-modal-overlay');
  if (existingModal) {
    existingModal.remove();
  }

  if ((window as any).__insightvault_instance__) {
    try {
      (window as any).__insightvault_instance__.destroy();
    } catch (e) {
      console.warn('[InsightVault] Error destroying previous instance:', e);
    }
  }

  try {
    const root = document.createElement('div');
    root.id = 'insightvault-root';
    root.style.display = 'none';
    document.body.appendChild(root);

    (window as any).__insightvault_instance__ = new SelectionMenu();
    isLocalMounted = true;
    console.log('[InsightVault] SelectionMenu initialized successfully');
  } catch (error) {
    console.error('[InsightVault] Failed to mount:', error);
  }
}

mount();

document.addEventListener('DOMContentLoaded', () => {
  mount();
});
