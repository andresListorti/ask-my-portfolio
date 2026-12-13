'use client';

// Runs the chat in the visitor's browser, on the visitor's own AI account.
import { AiConnect } from '@tensorpass/aiconnect';
import { AiChatInline, AiConnectProvider } from '@tensorpass/aiconnect-react';
import { useEffect, useState } from 'react';
import { chatPolicy } from '../lib/chatPolicy.ts';

const SUGGESTIONS = [
  'Which projects are in production?',
  'What has he built with MCP?',
  'How does he work with coding agents?',
  'Is he open to remote roles?',
];

const TOOL_LABELS = {
  search_projects: 'Searching the projects',
  get_project: 'Reading a project',
  get_background: 'Reading his background',
};

export function PortfolioChat() {
  const [client, setClient] = useState<AiConnect | null>(null);

  // The client reads browser storage, so it cannot exist during the server render.
  useEffect(() => {
    setClient(new AiConnect());
  }, []);

  if (client === null) return <p className="chat-loading">The chat needs JavaScript. The rest of the page does not.</p>;

  return (
    <AiConnectProvider client={client} locale="en">
      <AiChatInline
        system={chatPolicy.instructions}
        mcp="/api/mcp"
        guards={chatPolicy}
        toolLabels={TOOL_LABELS}
        suggestions={SUGGESTIONS}
      />
    </AiConnectProvider>
  );
}
