import { NextResponse } from 'next/server';

export async function GET() {
  const manifest = {
    name: 'VIP Nails & Spa Check-in',
    short_name: 'VIP Check-in',
    description: 'VIP Nails & Spa Customer Check-in',
    id: '/checkin',
    start_url: '/checkin',
    scope: '/checkin',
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
