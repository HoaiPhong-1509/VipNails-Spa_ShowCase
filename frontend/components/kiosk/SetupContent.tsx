'use client';

import React, { useState, useEffect } from 'react';
import { fetchApi, ApiError } from '@/lib/api-client';
import { useRouter } from 'next/navigation';
import { AnimatedBackground } from './AnimatedBackground';

export function SetupContent() {
  const [code, setCode] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [businessName, setBusinessName] = useState('VIP Nails & Spa');
  const router = useRouter();

  useEffect(() => {
    fetchApi<{ settings?: { businessName?: string } }>('/api/public/business')
      .then((res) => {
        if (res?.settings?.businessName) {
          setBusinessName(res.settings.businessName);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !deviceName.trim()) return;

    setIsSubmitting(true);
    setError(null);

    try {
      await fetchApi('/api/kiosk/enroll', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim(), deviceName: deviceName.trim() }),
      });
      // Success, redirect to checkin
      router.push('/checkin');
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 400 && err.message.toLowerCase().includes('expired')) {
          setError('SETUP CODE EXPIRED');
        } else if (err.status === 400 && err.message.toLowerCase().includes('already used')) {
          setError('SETUP CODE ALREADY USED');
        } else if (err.status === 400 || err.status === 401) {
          setError('INVALID SETUP CODE');
        } else {
          setError(err.message);
        }
      } else {
        setError('Failed to connect device.');
      }
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative flex flex-col items-center justify-center min-h-screen w-full px-4 sm:px-6 lg:px-8">
      <AnimatedBackground />
      <div className="relative z-10 w-full max-w-xl bg-white/30 backdrop-blur-md border border-white/50 rounded-xl shadow-[0_24px_60px_-15px_rgba(38,28,25,0.16)] overflow-hidden">
        <div className="p-10 sm:p-12">
          <div className="text-center mb-8 pb-6 border-b border-white/50">
            <span className="text-xs sm:text-sm font-semibold uppercase tracking-[0.2em] text-[#B45309]">Tablet Enrollment</span>
            <h2 className="text-3xl sm:text-4xl font-serif font-semibold text-[#261C19] mt-1.5">Kiosk Setup</h2>
            <p className="text-sm sm:text-base text-[#5C514B] mt-1.5">Pair this device with {businessName}</p>
          </div>

          {error && (
            <div className="mb-6 p-4 bg-red-50/85 border border-red-200 text-[#B91C1C] rounded-lg text-center text-sm sm:text-base font-semibold">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <label htmlFor="code" className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#5C514B]">
                Setup Code
              </label>
              <input
                id="code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-lg border border-white/70 bg-white/70 focus:bg-white/90 px-5 py-4 text-3xl tracking-[0.25em] text-center font-mono font-bold text-[#261C19] placeholder:text-[#5C514B]/45 backdrop-blur-sm focus:outline-none focus:border-[#261C19] focus:ring-2 focus:ring-[#261C19]/10 transition-all uppercase"
                required
                disabled={isSubmitting}
                autoFocus
                maxLength={10}
              />
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="deviceName" className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#5C514B]">
                Device Name
              </label>
              <input
                id="deviceName"
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Front Desk iPad"
                className="w-full rounded-lg border border-white/70 bg-white/70 focus:bg-white/90 px-5 py-4 text-lg sm:text-xl text-[#261C19] placeholder:text-[#5C514B]/45 backdrop-blur-sm focus:outline-none focus:border-[#261C19] focus:ring-2 focus:ring-[#261C19]/10 transition-all font-medium"
                required
                disabled={isSubmitting}
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !code.trim() || !deviceName.trim()}
              className="w-full mt-2 bg-[#261C19] text-white rounded-lg py-4 sm:py-5 px-8 text-base sm:text-lg font-semibold uppercase tracking-wider transition-all hover:bg-[#382A25] active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
            >
              {isSubmitting ? 'CONNECTING...' : 'CONNECT DEVICE'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
