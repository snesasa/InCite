# 🔧 Troubleshooting Guide

## Issue: Selection Menu Not Appearing When Highlighting Text

### Step 1: Reload the Extension

1. Go to `chrome://extensions/`
2. Find **InsightVault** in the list
3. Click the **refresh icon** (or toggle off then on)
4. Verify it says **"Unpacked extension"** and shows as enabled

### Step 2: Verify Content Script is Running

1. Open any ChatGPT conversation (chatgpt.com or chat.openai.com)
2. Press **F12** to open Developer Tools
3. Go to the **Console** tab
4. You should see messages like:
   ```
   [InsightVault] Content script loaded
   [InsightVault] Setting up selection listener
   [InsightVault] Content script fully initialized
   ```

**If you don't see these messages:**
- Refresh the ChatGPT page (F5)
- Check that the manifest.json matches your dist/ version
- Verify the URL is exactly `https://chatgpt.com/c/...` or `https://chat.openai.com/c/...`

### Step 3: Test Selection

1. In the ChatGPT conversation, **highlight any text**
2. Watch the Console tab in DevTools
3. You should see:
   ```
   [InsightVault] Selection detected: (highlighted text)
   [InsightVault] Menu shown at {top: X, left: Y}
   ```

**If no messages appear:**
- The selectionchange listener isn't firing
- Try a hard refresh: **Ctrl+Shift+R** (Windows) or **Cmd+Shift+R** (Mac)
- Close all ChatGPT tabs and reopen

### Step 4: Click "Save Both"

If the menu appears and you click "Save both":

1. Check the console for:
   ```
   [InsightVault] Saving insight with mode: both
   ```

2. You should see success:
   ```
   💾 Saved to vault
   ```

**If you see an error:**
```
[InsightVault] Failed to save insight: (error message)
```

Check:
- Is IndexedDB accessible? Go to DevTools → **Storage** → **IndexedDB** → Should see "InsightVaultDB"
- Check for network/CORS errors in Console
- Verify `db.ts` functions are available

### Step 5: Open the Sidebar

1. Click the **InsightVault icon** (blue circle) in the top-right extension area
2. The sidebar should open showing your insights
3. If it's empty, you haven't saved any yet - try saving from step 4
4. Click on any insight's **"✨ Glow context"** button to test jumping back

---

## Common Errors & Fixes

### ❌ "Error saving"

**Cause:** IndexedDB is blocked or Dexie couldn't initialize

**Fix:**
- Open DevTools → **Storage** → **IndexedDB** 
- Look for **"InsightVaultDB"** - if it's not there, IndexedDB may be disabled
- Try incognito mode (IndexedDB should work there)
- Check if your browser has extensions/policies blocking IndexedDB

### ❌ Content menu appears but clicks don't work

**Cause:** Event listeners not attached or db module not loading

**Fix:**
- Check console for errors about missing modules
- Verify `assets/db-Be4kzlgK.js` exists in dist/
- Try reloading the extension from chrome://extensions

### ❌ Sidebar opens but shows "No insights yet" after clicking "Save both"

**Cause:** Insights saved to IndexedDB but sidebar isn't reading them

**Fix:**
- Click the **Refresh** button (↻) if visible in sidebar
- Close sidebar and reopen it
- Check DevTools → **Storage** → **IndexedDB** → **InsightVaultDB** → **insights** table - should have records

### ❌ "Cannot find message element"

**Cause:** ChatGPT's DOM structure changed or selection is outside a message

**Fix:**
- Make sure you're selecting text within a ChatGPT message bubble (not just any page text)
- Refresh ChatGPT page if it was recently updated
- Try selecting a longer piece of text

---

## Console Commands for Advanced Debugging

Open DevTools **Console** tab and try these:

```javascript
// Check if InsightVault is running
window.location.pathname

// Check if IndexedDB exists
await indexedDB.databases()

// Access the Dexie database directly
// (This depends on how it's exported - may not work)
```

---

## Still Stuck?

1. **Check the manifest matches dist/manifest.json exactly**
   - Compare `dist/manifest.json` with `public/manifest.json`
   - Re-run `npm run build` to sync

2. **Clear extension data**
   - Go to chrome://extensions/
   - Find InsightVault → click Details
   - Click "Clear data"
   - This wipes IndexedDB, but helps if it's corrupted

3. **Check browser logs**
   - On Windows: Look in Chrome error logs  
   - On Mac: System Report → Log Report

4. **Try a different profile**
   - Create a new Chrome profile and load the extension there
   - This rules out conflicting extensions

---

## Testing Without Installing as Extension

For development, you can test with:
```bash
npm run dev
```
This starts a dev server at `http://localhost:5173/sidepanel.html` - useful for testing the sidebar UI in isolation.

For testing the content script with real Chrome APIs, you must load it as an unpacked extension from dist/.

---

**Questions?** Check the QUICKSTART.md for initial setup, or file an issue on GitHub.
