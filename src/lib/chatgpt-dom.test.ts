import { describe, it, expect, beforeEach, vi } from 'vitest';
import { 
  getConversationId, 
  getConversationTitle, 
  getMessageElementFromNode, 
  getMessageId 
} from './chatgpt-dom';

describe('chatgpt-dom', () => {
  beforeEach(() => {
    // Reset document state before each test
    document.title = '';
    document.body.innerHTML = '';
    
    // Mock window.location
    vi.stubGlobal('window', {
      ...window,
      location: {
        pathname: '/'
      }
    });
  });

  describe('getConversationId', () => {
    it('extracts UUID from standard /c/ path', () => {
      window.location.pathname = '/c/123e4567-e89b-12d3-a456-426614174000';
      expect(getConversationId()).toBe('123e4567-e89b-12d3-a456-426614174000');
    });

    it('returns "unsaved" for unknown paths', () => {
      window.location.pathname = '/something-else';
      expect(getConversationId()).toBe('unsaved');
    });
  });

  describe('getConversationTitle', () => {
    it('removes "ChatGPT - " prefix from title', () => {
      document.title = 'ChatGPT - My Awesome Chat';
      expect(getConversationTitle()).toBe('My Awesome Chat');
    });

    it('returns "Untitled conversation" if title is empty', () => {
      document.title = '';
      expect(getConversationTitle()).toBe('Untitled conversation');
    });
  });

  describe('getMessageElementFromNode', () => {
    it('finds the parent element with data-message-id', () => {
      document.body.innerHTML = `
        <div data-message-id="msg-123" class="message-bubble">
          <div class="content">
            <p id="target-paragraph">Hello world</p>
          </div>
        </div>
      `;
      
      const target = document.getElementById('target-paragraph');
      const messageEl = getMessageElementFromNode(target);
      
      expect(messageEl).not.toBeNull();
      expect(messageEl?.getAttribute('data-message-id')).toBe('msg-123');
    });

    it('returns null if no parent has data-message-id', () => {
      document.body.innerHTML = `
        <div class="message-bubble">
          <div class="content">
            <p id="target-paragraph">Hello world</p>
          </div>
        </div>
      `;
      
      const target = document.getElementById('target-paragraph');
      const messageEl = getMessageElementFromNode(target);
      
      expect(messageEl).toBeNull();
    });
  });

  describe('getMessageId', () => {
    it('returns the data-message-id attribute value', () => {
      document.body.innerHTML = `
        <div data-message-id="msg-456">
          <span id="text-node">Sample</span>
        </div>
      `;
      const target = document.getElementById('text-node');
      expect(getMessageId(target)).toBe('msg-456');
    });

    it('returns "unknown" if element is not found', () => {
      document.body.innerHTML = `<span id="text-node">Sample</span>`;
      const target = document.getElementById('text-node');
      expect(getMessageId(target)).toBe('unknown');
    });
  });
});
