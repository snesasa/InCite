# 📘 InsightVault: Technical Architecture & System Guide

Welcome to the **InsightVault** project guide! This document explains the entire workspace, code organization, technological choices, and system workflows. Since you built this project using "vibecoding" (a fast, iterative AI-driven development style) and are a beginner, this guide is designed to be your primary reference for how everything connects and functions under the hood.

---

## 🛠️ The Tech Stack

InsightVault is designed as a **local-first, privacy-respecting, zero-cost** application. All data resides on your machine, and no servers or paid API keys are required.

1. **React 19 (Frontend UI)**: Used to build the side panel interface (`src/sidepanel/`).
2. **TypeScript (Type Safety)**: Standardizes data models (like `Insight` and `Collection`) to prevent programming errors.
3. **Tailwind CSS v4 (Styling)**: Used for rapid, modern utility-first CSS styling inside the side panel.
4. **Vite 8 & Rollup (Build Tooling)**: Bundles the TypeScript, React, and CSS assets into a single extension directory (`dist/`).
5. **Dexie.js (Local Storage)**: A developer-friendly wrapper over the browser's built-in **IndexedDB** database. It manages local transactions, database versions, and collections.
6. **Fuse.js (Fuzzy Search)**: Handles full-text searches inside the side panel, finding results even with minor typos or partial words.
7. **jsPDF (Export Engine)**: Generates study note PDF documents for offline learning.
8. **Chrome Extension APIs**: Leverages Manifest V3 (`permissions: ["storage", "sidePanel", "downloads"]`) to integrate with ChatGPT pages and Chrome's sidebar drawer.

---

## 🧩 Extension Component Architecture

A Chrome Extension is not just a single web page; it is a distributed system consisting of several distinct environments. These environments cannot import code directly from each other, so they communicate using **Chrome Message Passing**.

```mermaid
graph TD
    subgraph ChatGPT Web Page (chatgpt.com)
        CS[Content Script: content.js]
    end

    subgraph Chrome Browser Process
        BG[Background Service Worker: background.js]
        DB[(IndexedDB / Dexie)]
    end

    subgraph Side Panel Drawer
        SP[Sidepanel UI: App.tsx / React]
    end

    %% Communication Links
    CS -- 1. Send Selection / Highlight --> BG
    BG -- 2. Read / Write Data --> DB
    BG -- 3. Broadcast Save Success --> SP
    SP -- 4. "Take Me There" Click --> BG
    BG -- 5. Relays Scroll & Glow Command --> CS
```

### 1. The Content Script (`src/content/index.tsx`)
* **Environment**: Runs directly inside the web page context of `chatgpt.com` or `chat.openai.com`. It has direct access to the web page's HTML (DOM).
* **Role**:
  * Listens to text selections.
  * Shows the floating **"Highlight / Bookmark / Save Both"** context menu.
  * Captures the selected text, surrounding text paragraphs (for context), and ChatGPT message identifiers (`data-message-id`).
  * Listens for commands to highlight specific text nodes on the page and perform the **Teal Glow** scroll animation.
* **Limitation**: Due to security constraints in Chrome extensions, content scripts cannot directly load complex database files like Dexie/IndexedDB. They must delegate database actions to the background script.

### 2. The Background Script / Service Worker (`src/background/index.ts`)
* **Environment**: Runs in a background process in Chrome, independent of any open tab or side panel.
* **Role**:
  * Acts as the main **coordinator and message router**.
  * Opens the side panel when the user clicks the extension's toolbar icon.
  * Listens to messages sent by the Content Script (e.g., `"Save this selection"`) and writes them to the **Dexie Database**.
  * Listens to commands from the Sidepanel (e.g., `"Take Me There"`) to locate the correct ChatGPT tab, switch focus to it, and command the Content Script to scroll to the message.

### 3. The Side Panel UI (`src/sidepanel/App.tsx`)
* **Environment**: Runs inside Chrome's native sidebar panel. It is a React 19 application.
* **Role**:
  * Loads and displays collections (folders) and saved highlights.
  * Handles fuzzy searching, editing titles, adding personal notes, pinning, and deleting.
  * Renders PDF study guides using `jsPDF` or plain text study notes.
  * Handles JSON backups (Import/Export).
* **Real-time Synchronization**: Listens to changes in `chrome.storage.local` to immediately refresh the UI when the user saves a new highlight on a ChatGPT tab.

---

## 🗄️ Database & Schema Design (`src/lib/db.ts`)

InsightVault uses two tables in IndexedDB (version-managed by Dexie.js under the database name `'InsightVaultV2'`):

### 1. `collections` Table
Used to organize insights into folders.
* **`id`** (`string`): Unique identifier (e.g., `coll_1718567200000_abc123`).
* **`name`** (`string`): User-visible name.
* **`createdAt`** (`string`): Date ISO string.

### 2. `insights` Table
Stores the actual highlights, notes, and navigation targets.
* **`id`** (`string`): Unique identifier.
* **`title`** (`string`): Short title representing the highlight.
* **`highlightText`** (`string`): The precise text selection.
* **`notes`** (`string`): Optional user notes added in the side panel.
* **`collectionId`** (`string`): References the collection it belongs to.
* **`conversationId`** (`string`): ChatGPT UUID (scraped from the URL) or `'unsaved'`.
* **`conversationTitle`** (`string`): Title of the conversation (scraped from the page title).
* **`messageId`** (`string`): ChatGPT message bubble unique attribute (`data-message-id`).
* **`createdAt`** (`string`): Date ISO string.
* **`pinned`** (`boolean`): If true, anchors the card to the top.
* **DOM Location Data** (used to re-locate the highlight):
  * **`domPath`** (`string`): JSON string of the exact relative path of DOM nodes starting from the message bubble.
  * **`startOffset`** & **`endOffset`** (`number`): Text offset boundaries in those nodes.
  * **`previousParagraph`, `highlightedParagraph`, `nextParagraph`**: Cached surrounding context for fallback searches.

---

## ⚡ Core Workflows & Algorithms

Here is exactly how the complex features are built.

### 1. How Highlights are Saved (Floating Menu Workflow)
1. **Highlighting**: You highlight text on ChatGPT. The Content Script catches the window selection.
2. **Context Scraping**: It traverses the HTML tree upward to find the closest element with a `data-message-id` attribute (using `src/lib/chatgpt-dom.ts`). It pulls the text of the previous, current, and next paragraphs to construct search anchors.
3. **Menu Render**: It places a small floating HTML overlay containing the options: "Highlight", "Bookmark", "Save Both".
4. **Saving**: When you click "Save Both", the Content Script serializes the exact DOM path and offsets. It packages this into an `Insight` object and sends it:
   ```javascript
   chrome.runtime.sendMessage({ type: 'INSIGHTVAULT_SAVE_INSIGHT', insight: ... });
   ```
5. **DB Insertion**: The background service worker receives it, saves it to IndexedDB, and updates a write-time timestamp in `chrome.storage.local`.
6. **Side Panel Sync**: The side panel detects the storage timestamp change and automatically re-fetches highlights, showing your new card instantly.

---

### 2. How "Take Me There" Works (Exact Glow and Re-highlighting)
When you click the green "Take Me There" button on an insight card:

1. **Tab Locating**: The side panel tells the background script to open the context.
2. **Matching URL**: The background script queries all open tabs. It looks for a tab with a URL matching the target `conversationId`.
   * **If found**: It activates that tab and focuses the Chrome window.
   * **If not found**: It opens a new tab pointing to `https://chatgpt.com/c/<conversationId>`.
3. **Pending Scroll**: To handle page loads, the background script writes the scroll target parameters to `chrome.storage.local` under a pending scroll key.
4. **Restoration Trigger**: Once the page is active/loaded, the Content Script runs and detects the pending scroll config.
5. **Step-by-Step Selection Restoration**:
   * It finds the message element using `document.querySelector('[data-message-id="..."]')`.
   * **DOM Path Matching**: It attempts to follow the `domPath` tree (e.g., "first child, then second child, etc.") and apply the saved `startOffset` and `endOffset`.
   * **Context Fallback Matching**: If ChatGPT's DOM has shifted (meaning the path fails), it falls back to a custom search algorithm. It scans the text nodes of the message using fuzzy string matching for:
     `[contextBefore/previousParagraph] + [highlightText] + [contextAfter/nextParagraph]`
   * **Applying Styles**: It splits the Text Node at the match boundaries and wraps the matching text in a `<span class="insightvault-highlight">` tag to re-highlight it.
   * **Glow & Scroll**: It executes `element.scrollIntoView({ behavior: 'smooth' })` and adds the CSS animation class `insightvault-glow` to the message block, producing the fading green glow.

---

### 3. The "Unsaved Chats" Healing System
When you highlight text in a brand new chat, ChatGPT has not assigned a URL ID yet (the browser address bar just says `chatgpt.com`).
* **The Problem**: If the extension saves this, the `conversationId` is marked as `'unsaved'`, meaning "Take Me There" wouldn't know where to go.
* **The Healing Solution**:
  1. Once the chat is completed or named, ChatGPT updates the address bar URL to `/c/<uuid>`.
  2. The Content Script continuously monitors the page. When it detects a valid UUID change, it calls the background script:
     ```javascript
     chrome.runtime.sendMessage({
       type: 'INSIGHTVAULT_HEAL_UNSAVED_INSIGHTS',
       conversationId: newId,
       conversationTitle: document.title
     });
     ```
  3. The database script scans the `'unsaved'` insights and matches them up. It checks if the title matches, or if the page URL references align.
  4. If a match is found, it overwrites `'unsaved'` with the actual ChatGPT `conversationId` and title, dynamically restoring full navigation connectivity!

---

## 📁 Source File Directory Mapping

Here is the role of each file in your project workspace:

* [package.json](file:///d:/insightvault/package.json): Lists dependencies (`react`, `dexie`, `fuse.js`, `jspdf`, `vite`, `tailwindcss`).
* [vite.config.ts](file:///d:/insightvault/vite.config.ts): Configures how Vite compiles React code and formats output chunks (`content.js`, `background.js`, `sidepanel.html`).
* [public/manifest.json](file:///d:/insightvault/public/manifest.json): The master Chrome Extension configuration file defining permissions, scripts, icons, and matched URLs.
* [src/types/insight.ts](file:///d:/insightvault/src/types/insight.ts): Defines structural models for `Insight`, `Collection`, and user modes.
* [src/lib/db.ts](file:///d:/insightvault/src/lib/db.ts): Connects to Dexie, handles database updates, database healing, and backups (Import/Export).
* [src/lib/search.ts](file:///d:/insightvault/src/lib/search.ts): Integrates Fuse.js fuzzy search with custom match weights (titles and highlights get double priority over context).
* [src/lib/chatgpt-dom.ts](file:///d:/insightvault/src/lib/chatgpt-dom.ts): Contains scraper selectors to read the ChatGPT web interface and extract message blocks.
* [src/content/index.tsx](file:///d:/insightvault/src/content/index.tsx): The script injected into ChatGPT pages that detects highlights, serializes DOM ranges, handles page scrolling, and overlays selection bubbles.
* [src/content/content.css](file:///d:/insightvault/src/content/content.css): CSS rules for the floating menu bubbles and the glowing highlight visual effect on ChatGPT.
* [src/sidepanel/App.tsx](file:///d:/insightvault/src/sidepanel/App.tsx): The main React 19 code for the Side Panel. Manages view changes, search state, folder creation, backups, and PDF rendering.
* [src/sidepanel/InsightCard.tsx](file:///d:/insightvault/src/sidepanel/InsightCard.tsx): React component displaying individual highlight cards with options to edit notes, pin, delete, export, or trigger tab navigation.

---

## 🚀 How to Build and Run locally

1. **Install modules**:
   ```bash
   npm install
   ```
2. **Run dev watcher**:
   ```bash
   npm run dev
   ```
   *Note: This runs a local Vite server, useful for checking sidebar styles in isolation.*
3. **Build the extension**:
   ```bash
   npm run build
   ```
   *This compiles all files and saves them in the `dist/` folder.*
4. **Load inside Chrome**:
   * Open `chrome://extensions/`
   * Enable **Developer mode** in the top right.
   * Click **Load unpacked** in the top left.
   * Choose the compiled `dist/` directory from this project workspace.

---

