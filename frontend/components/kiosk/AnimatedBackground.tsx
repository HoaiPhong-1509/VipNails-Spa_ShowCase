'use client';

import { useEffect, useRef } from 'react';
import styles from './AnimatedBackground.module.css';

export function AnimatedBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    );

    const updatePlayback = () => {
      const video = videoRef.current;

      if (!video) {
        return;
      }

      if (mediaQuery.matches) {
        video.pause();
        return;
      }

      video.play().catch(() => {
        // Autoplay may be blocked by the browser.
      });
    };

    updatePlayback();

    mediaQuery.addEventListener('change', updatePlayback);

    return () => {
      mediaQuery.removeEventListener('change', updatePlayback);
    };
  }, []);

  return (
    <div className={styles.bgContainer} aria-hidden="true">
      <video
        ref={videoRef}
        className={styles.videoBackground}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        poster="/videos/bg-checkin-poster.jpg"
      >
        <source
          src="/videos/bg-checkin.mp4"
          type="video/mp4"
        />
      </video>

      <div className={styles.overlay} />
    </div>
  );
}