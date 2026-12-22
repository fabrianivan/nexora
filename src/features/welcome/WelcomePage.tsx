import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Logo } from '@/shell/Sidebar';
import { Badge, ButtonLink, ComplianceRing, NexoraSymbol, cn } from '@/ui';

/**
 * Public welcome page — grounded in the official Nexora Logo Kit palette
 * (Deep Forest #173F33, Warm Parchment #FBF3E4, Burnished Amber #C8620A / #F5A524).
 * Everything here is a fact the product already delivers; the figures come
 * from the README and the sample workspace, not from marketing.
 */

const CONTAINER = 'mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-10';

const FIGURES = [
  { label: 'Negara', value: '4', detail: 'Indonesia secara penuh; Singapura, Malaysia, dan AS dalam pratinjau.' },
  { label: 'Ruang kerja', value: '1', detail: 'Induk dan anak usaha bersama, tiap orang dibatasi sesuai perannya.' },
  { label: 'Orang per keputusan', value: '2', detail: 'Maker dan checker. Tidak ada yang menyetujui pekerjaannya sendiri.' },
  { label: 'Perubahan tercatat', value: 'Semua', detail: 'Jejak audit append-only yang bisa diekspor ke CSV.' },
];

const FEATURES = [
  { n: '01', title: 'Dokumen', body: 'Unggah faktur dan register saham. Field diekstraksi beserta tingkat keyakinannya, lalu diperiksa mesin aturan.' },
  { n: '02', title: 'Risiko & kasus', body: 'Aturan yang bisa dijelaskan memunculkan kasus. Investigasi dengan bukti bersumber, lalu putuskan bersama peninjau kedua.' },
  { n: '03', title: 'Kepemilikan', body: 'Telusuri setiap rantai pemegang saham sampai ke orangnya, dengan kepemilikan efektif dihitung di tiap jalur.' },
  { n: '04', title: 'SPT & pembayaran', body: 'Rekonsiliasi koreksi fiskal, siapkan SPT tahunan, dan pantau setiap setoran serta tenggat per entitas.' },
];

const RULES = [
  { title: 'Pemilik menentukan peran', body: 'Anggota baru hanya bisa melihat sampai pemilik memberi salah satu dari lima peran.' },
  { title: 'Dibatasi per entitas', body: 'Eksekutif grup melihat semua entitas. Staf anak usaha hanya melihat entitasnya sendiri.' },
  { title: 'Maker dan checker', body: 'Penyusun SPT atau usulan keputusan kasus tidak bisa menyetujuinya sendiri.' },
  { title: 'Tersamar secara default', body: 'Nomor identitas tersembunyi sampai dibuka, dan setiap pembukaan dicatat.' },
];

const CASES: { tone: 'danger' | 'warning' | 'brand'; level: string; title: string; entity: string }[] = [
  { tone: 'danger', level: 'Tinggi', title: 'PPh 23 dipotong atas 4 faktur, belum disetor', entity: 'PT Nusantara Kreasi Digital Tbk' },
  { tone: 'warning', level: 'Sedang', title: 'Rantai kepemilikan berakhir di perusahaan', entity: 'Company SH 1 · 20% belum tertelusur' },
  { tone: 'brand', level: 'Tinjau', title: 'SPT tahunan siap untuk checker', entity: 'Nusantara FinTech Pte. Ltd.' },
];

function ProductPreview() {
  return (
    <figure className="relative">
      <figcaption className="sr-only">Contoh halaman Ringkasan Nexora dengan data contoh.</figcaption>
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-3 rounded-2xl bg-gradient-to-br from-brand-700/[0.08] via-transparent to-accent-400/[0.14] blur-xl"
      />
      <div aria-hidden className="relative rounded-2xl border border-line bg-surface shadow-lg overflow-hidden">
        <div className="surface-forest flex items-center justify-between gap-2 px-4 py-3 border-b border-nav-line">
          <div className="flex items-center gap-2.5">
            <NexoraSymbol variant="inverted" className="h-4" />
            <span className="h-3.5 w-px bg-white/15" />
            <span className="text-[12px] font-medium text-cream/90">Ringkasan · TB 2026</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-accent-400/80" />
            <span className="size-2 rounded-full bg-cream/30" />
            <span className="size-2 rounded-full bg-cream/20" />
          </div>
        </div>
        <div className="p-5 sm:p-7 space-y-6">
          <div className="flex items-center gap-5">
            <ComplianceRing value={86} tone="amber" size={84} label="Skor kepatuhan grup 86 dari 100" />
            <div className="min-w-0">
              <div className="eyebrow text-accent-700">Kepatuhan grup</div>
              <div className="font-serif text-[20px] sm:text-[23px] leading-tight text-ink truncate">PT Nusantara Kreasi Digital Tbk</div>
              <div className="mt-1 text-[13px] text-ink-3">4 entitas · 3 kasus terbuka · 2 SPT jatuh tempo bulan ini</div>
            </div>
          </div>
          <div className="border-t-2 border-brand-700 grid grid-cols-3">
            {[
              { label: 'Kasus terbuka', value: '3', cls: 'text-ink' },
              { label: 'Tenggat 30 hari', value: '2', cls: 'text-accent-700' },
              { label: 'UBO tertelusur', value: '96%', cls: 'text-brand-700' },
            ].map((f, i) => (
              <div key={f.label} className={cn('pt-3 pb-1', i > 0 && 'border-l border-line pl-4')}>
                <div className="eyebrow !text-[10px]">{f.label}</div>
                <div className={cn('figure text-[30px] leading-tight', f.cls)}>{f.value}</div>
              </div>
            ))}
          </div>
          <div>
            <div className="eyebrow pb-2">Perlu perhatian</div>
            <ul className="divide-y divide-line border-t border-line">
              {CASES.map((c) => (
                <li key={c.title} className="flex items-center gap-3 py-3">
                  <Badge tone={c.tone} className="w-[58px] justify-center shrink-0">{c.level}</Badge>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium text-ink truncate">{c.title}</span>
                    <span className="block text-[12px] text-ink-3 truncate">{c.entity}</span>
                  </span>
                  <span className="text-[13px] font-semibold text-brand-700">Buka</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </figure>
  );
}

export function WelcomePage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a href="#utama" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[90] focus:bg-surface focus:px-3 focus:py-2 focus:rounded-lg focus:shadow-lg">
        Lewati ke konten
      </a>

      <header className="sticky top-0 z-20 border-b border-line bg-canvas/90 backdrop-blur-md">
        <div className={cn(CONTAINER, 'h-16 flex items-center justify-between gap-4')}>
          <Link href="/" className="rounded-md" aria-label="Nexora, beranda">
            <Logo />
          </Link>
          <nav aria-label="Bagian halaman" className="hidden md:flex items-center gap-8 text-[14px] font-medium text-ink-2">
            <a href="#produk" className="hover:text-brand-700 transition-colors">Produk</a>
            <a href="#negara" className="hover:text-brand-700 transition-colors">Negara</a>
            <a href="#tata-kelola" className="hover:text-brand-700 transition-colors">Tata kelola</a>
          </nav>
          <div className="flex items-center gap-2">
            <ButtonLink href="/sign-in" variant="ghost">Masuk</ButtonLink>
            <ButtonLink href="/sign-up" variant="primary">Buat akun</ButtonLink>
          </div>
        </div>
      </header>

      <main id="utama">
        {/* Hero */}
        <section className={cn(CONTAINER, 'pt-14 pb-16 lg:pt-20 lg:pb-20 grid gap-12 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:items-center')}>
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 shadow-xs">
              <span className="size-1.5 rounded-full bg-accent-600" aria-hidden />
              <span className="eyebrow !text-[10.5px] !text-brand-700">Kepatuhan pajak korporat · ID SG MY US</span>
            </div>
            <h1 className="mt-5 font-serif text-[42px] sm:text-[56px] lg:text-[64px] leading-[1.04] tracking-[-0.025em] text-ink text-balance">
              Kepatuhan pajak untuk grup yang bekerja{' '}
              <em className="italic text-brand-700 mark mark-sweep">lintas negara</em>.
            </h1>
            <p className="mt-6 max-w-xl text-[17px] sm:text-[18px] leading-[1.6] text-ink-2 text-pretty">
              Nexora menyatukan dokumen, pemeriksaan risiko, rantai kepemilikan, SPT, dan pembayaran setiap entitas di Indonesia,
              Singapura, Malaysia, dan Amerika Serikat dalam satu ruang kerja, dengan peninjau kedua di setiap keputusan.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <ButtonLink href="/sign-up" variant="primary" size="lg" iconRight={<ArrowRight />}>Buat akun</ButtonLink>
              <ButtonLink href="/sign-in" variant="secondary" size="lg">Masuk</ButtonLink>
            </div>
            <p className="mt-4 text-[13px] text-ink-4">Akun pertama menjadi pemilik ruang kerja grup Anda.</p>
          </div>
          <ProductPreview />
        </section>

        {/* Key figures */}
        <section id="negara" aria-label="Sekilas" className={cn(CONTAINER, 'pb-20')}>
          <div className="rounded-xl border border-line bg-surface shadow-card overflow-hidden">
            <div aria-hidden className="h-[3px] w-full bg-brand-700 flex">
              <span className="w-28 h-full bg-accent-500" />
            </div>
            <dl className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-line">
              {FIGURES.map((f, i) => (
                <div
                  key={f.label}
                  className={cn(
                    'p-6',
                    i % 2 === 1 && 'border-l border-line lg:border-l',
                  )}
                >
                  <dt className="eyebrow">{f.label}</dt>
                  <dd className="figure mt-1.5 text-[40px] sm:text-[46px] leading-tight text-brand-700">{f.value}</dd>
                  <dd className="mt-1.5 text-[14px] leading-[1.5] text-ink-3">{f.detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* What it does */}
        <section id="produk" className="bg-surface border-y border-line">
          <div className={cn(CONTAINER, 'py-20')}>
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-2xl">
                <div className="eyebrow text-accent-700">Apa yang dikerjakan</div>
                <h2 className="mt-3 font-serif text-[34px] sm:text-[44px] leading-[1.1] tracking-[-0.02em] text-ink text-balance">
                  Dari faktur pertama sampai SPT yang ditandatangani.
                </h2>
              </div>
              <p className="max-w-sm text-[16px] leading-[1.6] text-ink-3">
                Setiap langkah menyerahkan hasilnya ke langkah berikutnya, jadi tidak ada yang diketik ulang dan setiap angka bisa ditelusuri ke dokumennya.
              </p>
            </div>
            <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <li key={f.n} className="rounded-xl border border-line bg-canvas/70 p-6 flex flex-col">
                  <div className="inline-flex w-fit items-center rounded-md bg-cream px-2 py-0.5 text-[12px] font-semibold tracking-[0.06em] text-accent-700 ring-1 ring-inset ring-accent-200">
                    {f.n}
                  </div>
                  <h3 className="mt-4 font-serif text-[24px] text-ink">{f.title}</h3>
                  <p className="mt-2 text-[14.5px] leading-[1.6] text-ink-3">{f.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Governance */}
        <section id="tata-kelola" className={cn(CONTAINER, 'py-20 grid gap-12 grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]')}>
          <div>
            <div className="eyebrow text-accent-700">Akses & kendali</div>
            <h2 className="mt-3 font-serif text-[34px] sm:text-[44px] leading-[1.1] tracking-[-0.02em] text-ink text-balance">
              Dibangun untuk segregasi tugas.
            </h2>
            <p className="mt-5 max-w-md text-[16px] leading-[1.6] text-ink-3">
              Setiap orang masuk dengan akunnya sendiri. Orang yang membuat ruang kerja menjadi pemiliknya dan menentukan apa yang bisa dilihat dan dikerjakan orang lain.
            </p>
          </div>
          <ol className="border-y border-line divide-y divide-line">
            {RULES.map((r, i) => (
              <li key={r.title} className="flex gap-5 py-5">
                <span className="figure text-[24px] leading-none text-accent-700 pt-0.5">{String(i + 1).padStart(2, '0')}</span>
                <span>
                  <span className="block text-[16px] font-semibold text-ink">{r.title}</span>
                  <span className="mt-1 block text-[15px] leading-[1.55] text-ink-3">{r.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* Closing call to action — signature Deep Forest surface */}
        <section className={cn(CONTAINER, 'pb-20')}>
          <div className="surface-forest relative overflow-hidden rounded-2xl border border-brand-800 px-6 py-10 sm:px-12 sm:py-12 shadow-lg">
            <div aria-hidden className="forest-grid pointer-events-none absolute inset-0 opacity-80" />
            <NexoraSymbol
              variant="inverted"
              className="pointer-events-none absolute -right-4 -bottom-8 h-52 opacity-[0.07]"
            />
            <div className="relative flex flex-wrap items-center justify-between gap-8">
              <div className="max-w-xl">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent-400">
                  Siap digunakan hari ini
                </div>
                <h2 className="mt-2 font-serif text-[32px] sm:text-[40px] leading-[1.08] text-cream text-balance">
                  Mulai dengan ruang kerja grup Anda.
                </h2>
                <p className="mt-2.5 text-[16px] text-nav-ink-2">
                  Data contoh untuk empat entitas siap dijelajahi kalau Anda ingin melihat-lihat dulu.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <ButtonLink href="/sign-in" variant="cream" size="lg">Masuk</ButtonLink>
                <ButtonLink href="/sign-up" variant="accent" size="lg" iconRight={<ArrowRight />}>Buat akun</ButtonLink>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface/60">
        <div className={cn(CONTAINER, 'py-7 flex flex-wrap items-center justify-between gap-4')}>
          <div className="flex items-center gap-4">
            <Logo />
            <span className="text-[13px] text-ink-4">© 2026 Nexora</span>
          </div>
          <nav aria-label="Tautan kaki" className="flex items-center gap-6 text-[13px] font-medium text-ink-3">
            <a href="#tata-kelola" className="hover:text-brand-700">Keamanan</a>
            <Link href="/overview" className="hover:text-brand-700">Ruang kerja contoh</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
