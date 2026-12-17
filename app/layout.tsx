import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Audio Stream Resolver',
  description:
    'Standalone Next.js App Router backend service for resolving direct audio stream URLs for mobile apps, deployable on Render.',
  openGraph: {
    title: 'Audio Stream Resolver',
    description:
      'Standalone Next.js App Router backend service for resolving direct audio stream URLs for mobile apps, deployable on Render.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Audio Stream Resolver',
    description:
      'Standalone Next.js App Router backend service for resolving direct audio stream URLs for mobile apps, deployable on Render.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased selection:bg-blue-100 selection:text-slate-900"
      >
        {children}
      </body>
    </html>
  );
}
