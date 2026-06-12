import { createRoot } from 'react-dom/client';
import SelectionMenu from './SelectionMenu';
import './content.css';
import { scrollToAndGlow } from '../lib/chatgpt-dom';

function mount() {
  if (document.getElementById('insightvault-root')) return;

  const root = document.createElement('div');
  root.id = 'insightvault-root';
  document.body.appendChild(root);

  createRoot(root).render(<SelectionMenu />);
}

mount();

// Listen for "open original context" requests from the side panel.
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'INSIGHTVAULT_SCROLL_TO_MESSAGE') {
    scrollToAndGlow(message.messageId, message.highlightText);
  }
});
