# 🚀 InsightVault - Getting Started

## How It Works

InsightVault is a Chrome extension that lets you highlight text in ChatGPT and save it to a personal vault.

### 🔄 The Flow

1. **Highlight text** in ChatGPT → Floating menu appears (teal "Save both" button)
2. **Click "Save both"** → Insight is saved to IndexedDB (browser storage)
3. **Click extension icon** → Sidebar opens showing all saved insights
4. **Search or filter** → Find insights by text, tags, or collection
5. **Click "Glow context"** → Jump back to that message in the conversation with a teal glow animation

---

## 🛠️ Build & Test

### Prerequisites
- Node.js 18+
- npm or yarn
- Chrome/Chromium browser

### 1. Install Dependencies
```bash
npm install
```

### 2. Build the Extension
```bash
npm run build
```
This creates a `dist/` folder with:
- `sidepanel.html` + assets
- `content.js` (injected into ChatGPT)
- `background.js` (service worker)

### 3. Load in Chrome
1. Open `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `dist/` folder

### 4. Test Locally (Dev Server)
For live reloading during development:
```bash
npm run dev
```
Then manually update the extension in Chrome after each change.

---

## ✨ Features Breakdown

### Selection Menu (Floating)
Appears when you highlight text in ChatGPT with 3 save modes:
- **✎ Highlight** - Save just the text
- **🔖 Bookmark** - Save with conversation context
- **✓ Save both** - Full metadata (recommended)

### Sidebar Panel
- **Search bar** - Full-text search (title, highlights, tags, conversations)
- **Collection chips** - Filter by collection (auto-created as you save)
- **Insight cards** showing:
  - Collection tag (color-coded)
  - Highlighted text with coral left border
  - Tags
  - Conversation reference
  - "✨ Glow context" button to jump back
  - Delete button

### Data Storage
- **IndexedDB** - Local browser storage (no cloud, zero cost)
- **Export/Import** - Manual JSON backup between devices

---

## 📊 Data Model

Each saved insight contains:
```typescript
{
  id: number                      // Auto-generated
  title: string                   // First 60 chars of highlight
  highlightText: string           // The actual text you highlighted
  tags: string[]                  // User-added tags
  collection: string              // Collection name (Uncategorized by default)
  conversationId: string          // ChatGPT conversation ID
  conversationTitle: string       // Chat title from page
  messageId: string               // Message element ID for precise scrolling
  contextSnippet: string          // ~280 chars around selection
  createdAt: number               // Unix timestamp
}
```

---

## 🎨 Design System

- **Teal** (#22c55e) - Active insights, "Glow context" button, collection tags
- **Coral** (#f97316) - Highlight accent (left border on quotes)
- **Gray** - Structural UI, secondary actions

---

## 🔧 Common Tasks

### Add Tags to an Insight
Currently manual - edit the DB via DevTools Console:
```javascript
const db = new InsightVaultDB();
await db.insights.update(insightId, { tags: ['react', 'hooks'] });
```

### Delete All Insights
```javascript
const db = new InsightVaultDB();
await db.insights.clear();
```

### Export Your Vault
Use the "⬇ Export" button in the sidebar - saves as JSON file.

### Import from Another Device
1. Export vault on device A → JSON file
2. Open InsightVault on device B
3. Click "⬆ Import" → select the JSON file

---

## 🐛 Troubleshooting

**Selection menu doesn't appear?**
- Make sure you're on chatgpt.com or chat.openai.com
- Try refreshing the page after loading the extension

**"Glow context" doesn't scroll?**
- The conversation might have been updated/deleted
- Try opening a fresh conversation and re-saving

**No insights showing in sidebar?**
- Check DevTools Console for errors
- Verify IndexedDB in DevTools > Storage > IndexedDB

---

## 📈 Next Steps

- **Auto-tagging** - Use ML to suggest tags
- **Themes** - Light/dark mode
- **Cloud sync** - Optional Supabase backend
- **Analytics** - Track what you learn most from
- **Sharing** - Share vaults with others

---

**Happy learning! 💡**
