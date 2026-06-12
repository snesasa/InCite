# InsightVault

Highlight and bookmark valuable insights from ChatGPT conversations, with full
context preserved. Free, local-first, no account, no AI calls, no server.

## What's built (MVP)

- Floating "Save highlight / Create bookmark / Save both" menu on text
  selection inside ChatGPT (chatgpt.com)
- Insights stored locally in IndexedDB (via Dexie) - nothing leaves the browser
- Side panel vault: search (Fuse.js), collection filters, insight cards
- "Open context" - jumps to the original conversation, scrolls to the message,
  and applies a glow animation
- Export / import vault as JSON for manual backup or transfer between devices

## Develop

    npm install
    npm run build

This produces dist/, which is the unpacked extension.

## Load into Chrome

1. Run `npm run build`
2. Open chrome://extensions
3. Enable "Developer mode" (top right)
4. Click "Load unpacked" and select the dist/ folder
5. Open chatgpt.com, select some text in a response - the action menu appears
6. Click the extension icon to open the InsightVault side panel

## Project structure

    src/
      background/   service worker - opens side panel, relays "open context"
      content/      injected into chatgpt.com - selection menu + glow restoration
      sidepanel/    the vault UI - search, collections, insight cards, export/import
      lib/          db.ts (Dexie/IndexedDB), search.ts (Fuse.js), chatgpt-dom.ts
      types/        shared TypeScript types
    public/
      manifest.json
      icons/

## Notes on next steps

- Tags: insights currently save with an empty tag list and "Uncategorized"
  collection - editing tags/collection inline on the card is the natural next
  feature.
- ChatGPT's DOM (data-message-id) can change between releases; if "Open
  context" stops finding messages, the selectors in
  src/lib/chatgpt-dom.ts are the place to fix it.
- Timeline markers (jump points within a long conversation) aren't wired up
  yet - contextSnippet is already stored per insight to support this later.
