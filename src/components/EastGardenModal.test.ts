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
      }),
    );
    expect(html).toBe('');
  });

  it('renders bilingual expansion teaser explaining 16 full unlocks East Garden (coming soon)', () => {
    const enHtml = renderToStaticMarkup(
      createElement(EastGardenModal, {
        open: true,
        plantedCount: 9,
        totalSpots: 16,
        locale: 'en',
        onClose: () => {},
      }),
    );
    expect(enHtml).toContain('role="dialog"');
    expect(enHtml).toContain('East Garden');
    expect(enHtml).toContain('Coming Soon');
    expect(enHtml).toContain('9 / 16');
    expect(enHtml).toContain('16');

    const zhHtml = renderToStaticMarkup(
      createElement(EastGardenModal, {
        open: true,
        plantedCount: 9,
        totalSpots: 16,
        locale: 'zh',
        onClose: () => {},
      }),
    );
    expect(zhHtml).toContain('东园');
    expect(zhHtml).toContain('即将开放');
    expect(zhHtml).toContain('9 / 16');
    expect(zhHtml).toContain('16');

    const bilingualHtml = renderToStaticMarkup(
      createElement(EastGardenModal, {
        open: true,
        plantedCount: 16,
        totalSpots: 16,
        locale: 'bilingual',
        onClose: () => {},
      }),
    );
    expect(bilingualHtml).toContain('东园');
    expect(bilingualHtml).toContain('East Garden');
    expect(bilingualHtml).toContain('即将开放');
    expect(bilingualHtml).toContain('Coming Soon');
    expect(bilingualHtml).toContain('16 / 16');
    expect(bilingualHtml).toContain('All 16 spots are full');
    expect(bilingualHtml).toContain('16 处位置已全部种满');
  });
});
