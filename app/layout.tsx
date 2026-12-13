// Document shell, page metadata and global styles.
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@tensorpass/aiconnect-react/styles.css';
// Imported after the library so that the page's --aic-* values win.
import './globals.css';

export const metadata: Metadata = {
  title: 'Andrés Listorti | AI-Native Full Stack Engineer',
  description: 'Ask about the projects and experience of Andrés Listorti, using your own AI account.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, colorScheme: 'light dark' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
