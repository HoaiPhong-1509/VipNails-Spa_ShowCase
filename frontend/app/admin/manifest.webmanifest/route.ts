import { NextResponse } from 'next/server';

export async function GET() {
  const manifest = {
    name: 'VIP Nails & Spa Admin',
    short_name: 'VIP Admin',
    description: 'VIP Nails & Spa Admin Dashboard',
    id: '/admin',
    start_url: '/admin',
    scope: '/admin',
    display: 'standalone',
    orientation: 'any',
    background_color: '#FAFAF9',
    theme_color: '#FAFAF9',
    icons: [
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
    ],
  };

  return NextResponse.json(manifest, {
    headers: {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
