# 💡 InsightVault

> Highlight, bookmark, and organize valuable insights from your ChatGPT conversations with full context preserved—100% locally, private, and free.

InsightVault is a Chrome and Edge browser extension designed for students, researchers, and developers who use ChatGPT as a learning companion. Instead of copy-pasting code, lists, and explanations into random text files, InsightVault lets you select any text inside ChatGPT to save it, organize it into collections, and jump back to the exact location in the chat with a single click.

---

## 📸 Screenshots

*Tip: To add screenshots to your GitHub page, take screenshots of your app, save them in a folder (e.g., `images/`), upload them to your repo, and update the links below!*

| 1. Highlighting & Saving | 2. Organizing in Sidebar |
| :---: | :---: |
| ![Saving Highlights](https://raw.githubusercontent.com/snesasa/Insightvault/main/public/icons/icon128.png) <br> *Placeholder: Add screenshot of floating save menu* | ![Sidebar Vault](https://raw.githubusercontent.com/snesasa/Insightvault/main/public/icons/icon128.png) <br> *Placeholder: Add screenshot of side panel vault* |

| 3. Jump to Context (Teal Glow) | 4. Study Guide PDF Export |
| :---: | :---: |
| ![Take Me There](https://raw.githubusercontent.com/snesasa/Insightvault/main/public/icons/icon128.png) <br> *Placeholder: Add screenshot of scrolling context* | ![PDF Export Sheet](https://raw.githubusercontent.com/snesasa/Insightvault/main/public/icons/icon128.png) <br> *Placeholder: Add screenshot of generated study notes* |

---

## ✨ Features

* **✎ Selection Menu (Floating Overlay)**: Appears instantly when you select text in ChatGPT. Save as a simple highlight, a context bookmark, or both.
* **🔖 Take Me There (Context Recovery)**: Clicking an insight card automatically focuses the ChatGPT tab, scrolls directly to the message bubble, and highlights it with a temporary **Teal Glow** animation.
* **📂 Notebook Collections**: Categorize highlights into folders. Easily rename, delete, or move insights between folders.
* **🔍 Offline Fuzzy Search**: Instantly find notes or highlighted text, even if you make typos, powered by a lightweight local search index (Fuse.js).
* **◀ Collapsible Panel**: Slide the collections sidebar away with a single click to focus entirely on your notes and study sheets.
* **📋 Structured Spacing**: Retains code block indents, list spacing, and tabular formats matching exactly how it looks in ChatGPT.
* **⬇ Export Study Sheets**: Export single notes or entire collections as cleanly formatted PDF study guides or TXT notes.
* **🔒 100% Privacy first**: No cloud synchronization, no servers, and no tracking. All data is saved inside your browser's private **IndexedDB** storage.

---

## 🛠️ The Tech Stack

* **Frontend**: React 19, TypeScript
* **Styling**: Tailwind CSS v4, Vanilla CSS
* **Build Tooling**: Vite 8, Rollup
* **Storage**: Dexie.js (IndexedDB wrapper)
* **Fuzzy Search**: Fuse.js
* **PDF Engine**: jsPDF

---

## 📥 How to Install (For Users)

### Option 1: Microsoft Edge Web Store (Recommended)
*Coming soon! Once published, insert your store link here.*
1. Visit the store link.
2. Click **Get** to install instantly.

### Option 2: Manual ZIP Installation
1. Go to the **Releases** tab on this GitHub repository and download the latest `insightvault-vX.Y.Z.zip` file.
2. Unzip the file to a folder on your computer.
3. Open your browser and navigate to the extension settings:
   * Chrome: `chrome://extensions/`
   * Edge: `edge://extensions/`
   * Brave: `brave://extensions/`
4. Toggle **Developer mode** to **ON** (top right of the page).
5. Click **Load unpacked** (top left) and select the unzipped folder.
6. Open ChatGPT, highlight some text, and click the InsightVault toolbar icon to start!

---

## 💻 Developer Setup (How to Build)

If you want to run the project locally or make modifications, follow these steps:

### Prerequisites
* [Node.js](https://nodejs.org/) (Version 18+)
* npm (included with Node.js)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/snesasa/Insightvault.git
cd Insightvault
npm install
```

### 2. Run the Development Server
This runs a local preview server of the sidepanel interface, useful for styling changes:
```bash
npm run dev
```

### 3. Build for Production
This bundles all JavaScript, React, and CSS assets into the `dist/` directory, which is the unpacked folder you load into your browser:
```bash
npm run build
```

---

## 🔧 Database Schema (`types/insight.ts`)

Every saved insight contains:
```typescript
{
  id: string;                 // Unique auto-generated key
  title: string;               // First few words of selection
  highlightText: string;       // Exact selection text
  notes: string;               // Optional user notes
  collectionId: string;        // Folder folder association
  conversationId: string;      // ChatGPT conversation UUID
  conversationTitle: string;   // ChatGPT page title
  messageId: string;           // Message bubble identifier
  createdAt: string;           // Date timestamp
  pinned: boolean;             // Pin card status
  domPath: string;             // DOM serialization indices
  startOffset: number;         // Highlight start index
  endOffset: number;           // Highlight end index
}
```

---

*Built with ❤️ for better learning. Happy studying! 💡*
