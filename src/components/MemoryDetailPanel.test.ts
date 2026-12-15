import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createDemoSeedMemories } from '../lib/seed';
import type { MediaStore } from '../lib/storage';
import { MemoryDetailPanel, resolveVoiceTranscript } from './MemoryDetailPanel';

const noopMediaStore: MediaStore = {
  saveBlob: async () => 'noop',
  resolveUrl: (key) => (key.startsWith('data:') ? key : null),
};

describe('resolveVoiceTranscript', () => {
  it('returns Chinese voice quote primary with labeled English translation in EN and bilingual modes, and Chinese-only in ZH mode', () => {
    const bilingualVoice = {
      transcriptZh: '“听，雨刚把青石板浇凉。”',
      transcriptEn: '"Listen — the rain just cooled the flagstones."',
    };

    expect(resolveVoiceTranscript(bilingualVoice, 'en')).toEqual({
      primary: '“听，雨刚把青石板浇凉。”',
      primaryLang: 'zh',
      translation: '"Listen — the rain just cooled the flagstones."',
      translationLabel: 'English translation',
    });

    expect(resolveVoiceTranscript(bilingualVoice, 'bilingual')).toEqual({
      primary: '“听，雨刚把青石板浇凉。”',
      primaryLang: 'zh',
      translation: '"Listen — the rain just cooled the flagstones."',
      translationLabel: '英文译文 · English translation',
    });

    expect(resolveVoiceTranscript(bilingualVoice, 'zh')).toEqual({
      primary: '“听，雨刚把青石板浇凉。”',
      primaryLang: 'zh',
    });
  });

  it('preserves backward compatibility for legacy single-string transcript and empty memories', () => {
    expect(resolveVoiceTranscript({ transcript: 'Recorded by the porch.' }, 'en')).toEqual({
      primary: 'Recorded by the porch.',
    });

    expect(resolveVoiceTranscript({}, 'en')).toBeNull();
  });
});

describe('MemoryDetailPanel bilingual demo moment in EN mode', () => {
  const referenceDate = new Date('2026-12-15T12:00:00Z');
  const seeds = createDemoSeedMemories(referenceDate);

  it('shows Grandma Mei cicadas Chinese voice quote with labeled English translation in EN mode', () => {
    const cicadas = seeds.find((m) => m.id === 'demo-mem-cicadas');
    expect(cicadas).toBeDefined();

    const html = renderToStaticMarkup(
      createElement(MemoryDetailPanel, {
        memory: cicadas!,
        referenceDate,
        locale: 'en',
        mediaStore: noopMediaStore,
        onClose: () => {},
        onWater: async () => {},
      }),
    );

    // Title & body stay English in EN mode
    expect(html).toContain('Cicadas After Summer Rain');
    expect(html).not.toContain('夏雨后的蝉鸣');

    // Demo moment: Chinese voice quote primary + labeled English translation beneath
    expect(html).toContain('lang="zh"');
    expect(html).toContain('“听，雨刚把青石板浇凉。等你长得比芦苇还高时，夏夜再放来听听。”');
    expect(html).toContain('English translation');
    expect(html).toContain(
      'Listen — the rain just cooled the flagstones. When you grow taller than the reeds, play this back on a hot evening.',
    );
    // Chinese quote appears before the English translation
    expect(html.indexOf('“听，雨刚把青石板浇凉')).toBeLessThan(
      html.indexOf('English translation'),
    );
  });

  it('keeps other seed memories English-only in EN mode', () => {
    const otherMemories = seeds.filter((m) => m.id !== 'demo-mem-cicadas');
    expect(otherMemories.length).toBeGreaterThan(0);

    const decodeEntities = (s: string) =>
      s.replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"');

    for (const memory of otherMemories) {
      const html = decodeEntities(
        renderToStaticMarkup(
          createElement(MemoryDetailPanel, {
            memory,
            referenceDate,
            locale: 'en',
            mediaStore: noopMediaStore,
            onClose: () => {},
            onWater: async () => {},
          }),
        ),
      );
      expect(html).toContain(memory.titleEn);
      expect(html).not.toContain(memory.titleCn);
      expect(html).not.toContain(memory.bodyCn);
      expect(html).not.toContain('English translation');
    }
  });
});
