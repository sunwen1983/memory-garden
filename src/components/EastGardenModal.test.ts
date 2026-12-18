import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EastGardenModal } from './EastGardenModal';

describe('EastGardenModal', () => {
  it('renders nothing when closed', () => {
    const html = renderToStaticMarkup(
      createElement(EastGardenModal, {
        open: false,
        plantedCount: 9,
        totalSpots: 16,
        locale: 'en',
        onClose: () => {},
        onConfirm: async () => {},
      }),
    );
    expect(html).toBe('');
  });

  it('renders bilingual East Garden unlock flow with explanation, progress, and confirm button', () => {
    const enHtml = renderToStaticMarkup(
      createElement(EastGardenModal, {
        open: true,
        plantedCount: 9,
        totalSpots: 16,
        locale: 'en',
        onClose: () => {},
        onConfirm: async () => {},
      }),
    );
    expect(enHtml).toContain('role="dialog"');
    expect(enHtml).toContain('East Garden');
    expect(enHtml).toContain('16 New Plots');
    expect(enHtml).toContain('9 / 16');
    expect(enHtml).toContain('Unlock East Garden');
    expect(enHtml).not.toContain('Coming Soon');

    const zhHtml = renderToStaticMarkup(
      createElement(EastGardenModal, {
        open: true,
        plantedCount: 9,
        totalSpots: 16,
        locale: 'zh',
        onClose: () => {},
        onConfirm: async () => {},
      }),
    );
    expect(zhHtml).toContain('东园');
    expect(zhHtml).toContain('新增 16 处花圃');
    expect(zhHtml).toContain('9 / 16');
    expect(zhHtml).toContain('开启东园');
    expect(zhHtml).not.toContain('即将开放');

    const bilingualFullHtml = renderToStaticMarkup(
      createElement(EastGardenModal, {
        open: true,
        plantedCount: 16,
        totalSpots: 16,
        locale: 'bilingual',
        onClose: () => {},
        onConfirm: async () => {},
      }),
    );
    expect(bilingualFullHtml).toContain('东园');
    expect(bilingualFullHtml).toContain('East Garden');
    expect(bilingualFullHtml).toContain('16 / 16');
    expect(bilingualFullHtml).toContain('All 16 spots in the West Garden are full');
    expect(bilingualFullHtml).toContain('西园的 16 处位置已全部种满');
    expect(bilingualFullHtml).toContain('开启东园 · Unlock East Garden');
  });
});
