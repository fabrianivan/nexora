import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page, request }) => {
  await request.post('/api/db/reset');
  await page.goto('/overview');
  await page.evaluate(() => localStorage.clear());
});

test('reopening an applied case takes its correction out of the reconciliation', async ({ page }) => {
  await page.goto('/calculation');
  await expect(page.locator('tr', { hasText: '5100' })).toContainText('Rp 120.000.000');

  await page.goto(`/cases?tab=done&f=${encodeURIComponent('TBTS:DOC-ID-001')}`);
  await page.getByRole('button', { name: 'Buka kembali' }).click();
  await expect(page.getByText('Koreksi fiskalnya dikeluarkan dari rekonsiliasi')).toBeVisible();

  await page.goto('/calculation');
  await expect(page.locator('tr', { hasText: '5100' })).not.toContainText('Rp 120.000.000');
});

test('deleting a document takes the correction of its case with it', async ({ page }) => {
  await page.goto('/documents?d=DOC-ID-010');
  await page.getByRole('button', { name: 'Hapus', exact: true }).click();
  const dialog = page.getByRole('dialog').filter({ hasText: 'Hapus dokumen ini?' });
  await expect(dialog).toContainText('1 koreksi fiskal dari kasus tersebut ikut dikeluarkan dari rekonsiliasi');
  await dialog.getByRole('button', { name: 'Hapus dokumen' }).click();
  await expect(page.getByText('Dokumen dihapus. 1 koreksi fiskal dikeluarkan dari rekonsiliasi.')).toBeVisible();

  await page.goto('/calculation');
  await expect(page.locator('tr', { hasText: '5100' })).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('Daftar Nominatif');
});

test('a new sign-up acts under their own name, not the seed CFO', async ({ page }) => {
  await page.goto('/sign-up');
  await page.getByLabel('Nama lengkap').fill('Siti Rahmawati');
  await page.getByLabel('Email kerja').fill('siti.rahmawati@nusantara-holding.com');
  await page.getByLabel('Kata sandi', { exact: true }).fill('AmanSekali2026!');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await page.getByRole('button', { name: 'Isi otomatis' }).click();
  await page.getByRole('button', { name: 'Verifikasi email' }).click();
  await page.getByRole('button', { name: 'Buka ruang kerja' }).click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByRole('button', { name: 'Akun & peran' })).toContainText('Siti Rahmawati');

  await page.goto('/reports?tab=audit');
  const entry = page.locator('tr', { hasText: 'CREATE_WORKSPACE_ACCOUNT' }).first();
  await expect(entry).toContainText('Siti Rahmawati');
  await expect(entry).not.toContainText('Aditya');

  // What she proposes is hers, so the seed CFO can still act as an independent checker.
  await page.goto(`/cases?f=${encodeURIComponent('NON_DEDUCTIBLE:DOC-ID-011')}`);
  await expect(page.getByText(/^sebagai /).first()).toContainText('Siti Rahmawati');
});

test('a member without a role opens the summary and nothing else', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: /Rina/ }).click();
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page).toHaveURL(/\/waiting/);
  await page.getByRole('button', { name: 'Buka Ringkasan' }).click();
  await expect(page.getByText('Akun Anda sedang menunggu penetapan peran')).toBeVisible();

  for (const path of ['/calculation', '/tax-return', '/payments', '/documents', '/cases']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Modul ini terbuka setelah peran Anda ditetapkan.' })).toBeVisible();
    await expect(page.getByRole('main').locator('input, textarea')).toHaveCount(0);
  }
});
