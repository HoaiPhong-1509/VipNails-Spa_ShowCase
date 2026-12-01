import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'VIP Nails & Spa',
    short_name: 'VIP Nails',
    description: 'VIP Nails & Spa in Metropolis, New York',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAFAF9',
    theme_color: '#FAFAF9',
    icons: [
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
