import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App, DEFAULT_LOCALE } from './App';

describe('App default locale', () => {
  it('defaults to English on initial load while keeping EN / 中文 / bilingual toggle controls', () => {
    expect(DEFAULT_LOCALE).toBe('en');

    const html = renderToStaticMarkup(createElement(App));

    // Brand heading opens in English-only, not bilingual
    expect(html).toContain('<h1 class="brand-title">Memory Garden</h1>');
    expect(html).not.toContain('记忆花园 · Memory Garden');

    // Primary CTA is English
    expect(html).toContain('+ Plant a Memory');

    // Language toggle stays functional with all 3 options, EN active by default
    expect(html).toMatch(/aria-pressed="true"[^>]*>EN<\/button>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>中文<\/button>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>双语<\/button>/);
  });
});
