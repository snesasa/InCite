import fs from 'fs';

const filePath = 'src/sidepanel/App.tsx';
let content = fs.readFileSync(filePath, 'utf8');

// Remove getLanguageLabel import
content = content.replace("import { getLanguageLabel } from '../lib/codeDetection';\\n", "");

// Replace insight.source with insight.conversationTitle
content = content.replace("Source: ${insight.source}", "Source: ${insight.conversationTitle || 'Insight Vault'}");

// Replace insight.type with insight.isCode
content = content.replace("if (insight.type === 'code') {", "if (insight.isCode) {");

fs.writeFileSync(filePath, content, 'utf8');
console.log("Fixed App.tsx typescript errors");
