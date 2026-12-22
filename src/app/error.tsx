'use client';

import { useEffect } from 'react';
import { Button, ButtonLink } from '@/ui';

/**
 * Route-level error boundary. Without it a render error on any page replaced
 * the whole app with Next's blank "Application error" screen; with it the
 * sidebar and top bar stay, and the page offers a way forward.
 */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="mx-auto max-w-[560px] py-14 sm:py-20 text-center">
      <div className="eyebrow">Galat · Halaman gagal dimuat</div>
      <h1 className="mt-3 font-serif text-[32px] sm:text-[42px] leading-[1.08] tracking-[-0.02em] text-ink text-balance">
        Halaman ini tidak dapat ditampilkan.
      </h1>
      <p className="mt-4 text-[15px] leading-relaxed text-ink-3">
        Terjadi kesalahan saat menyusun halaman. Coba muat ulang bagian ini, atau kembali ke Ringkasan.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
        <Button variant="primary" onClick={reset}>
          Coba lagi
        </Button>
        <ButtonLink href="/overview">Ke Ringkasan</ButtonLink>
      </div>
      {error.digest && <p className="mt-6 text-xs text-ink-4 num">Kode galat: {error.digest}</p>}
    </section>
  );
}
