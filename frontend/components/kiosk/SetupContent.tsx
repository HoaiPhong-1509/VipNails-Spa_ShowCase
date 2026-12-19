'use client';

import React, { useState } from 'react';
import { fetchApi, ApiError } from '@/lib/api-client';
import { useRouter } from 'next/navigation';
import { AnimatedBackground } from './AnimatedBackground';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export function SetupContent() {
  const [code, setCode] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();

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
    <div className="arc-ui-ops relative flex flex-col items-center justify-center min-h-screen w-full px-4 sm:px-6 lg:px-8">
      <AnimatedBackground />
      <div className="relative z-10 w-full max-w-xl bg-white/70 backdrop-blur-md border border-slate-200/80 rounded-2xl shadow-[0_24px_60px_-15px_rgba(17,17,17,0.14)] overflow-hidden">
        <div className="p-8 sm:p-12">
          <div className="text-center mb-8 pb-6 border-b border-slate-200">
            <h2 className="text-3xl sm:text-4xl font-display font-semibold text-slate-900">Kiosk Setup</h2>
          </div>

          {error && (
            <div className="mb-6">
              <Alert type="error" message={error} />
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <label htmlFor="code" className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-600">
                Setup Code
              </label>
              <Input
                id="code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="px-5 py-4 h-auto text-3xl tracking-[0.25em] text-center font-mono font-bold uppercase"
                required
                disabled={isSubmitting}
                autoFocus
                maxLength={10}
              />
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="deviceName" className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-600">
                Device Name
              </label>
              <Input
                id="deviceName"
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Front Desk iPad"
                className="px-5 py-4 h-auto text-lg sm:text-xl font-medium"
                required
                disabled={isSubmitting}
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="xl"
              isLoading={isSubmitting}
              disabled={isSubmitting || !code.trim() || !deviceName.trim()}
              className="w-full mt-2 uppercase tracking-wider"
            >
              CONNECT DEVICE
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
