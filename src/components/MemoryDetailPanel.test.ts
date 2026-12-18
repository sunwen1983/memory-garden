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

describe('MemoryDetailPanel growth visibility', () => {
  const referenceDate = new Date('2026-12-15T12:00:00Z');
  const seeds = createDemoSeedMemories(referenceDate);

  it('displays days grown, stage, days to next stage, and +14 days watering hint in EN, ZH, and bilingual modes', () => {
    // demo-mem-dumplings is planted 14 days before referenceDate with 0 waterings:
    // effectiveDays = 14, stage = 1 (Seedling / 幼苗), next = 2 (Blooming / 绽放), daysToNext = 16
    const seedling = seeds.find((m) => m.id === 'demo-mem-dumplings')!;
    expect(seedling).toBeDefined();

    const enHtml = renderToStaticMarkup(
      createElement(MemoryDetailPanel, {
        memory: seedling,
        referenceDate,
        locale: 'en',
        mediaStore: noopMediaStore,
        onClose: () => {},
        onWater: async () => {},
      }),
    );
    expect(enHtml).toContain('Seedling (2/5)');
    expect(enHtml).toContain('14 days grown');
    expect(enHtml).toContain('16 days to Blooming');
    expect(enHtml).toContain('+14 days');

    const zhHtml = renderToStaticMarkup(
      createElement(MemoryDetailPanel, {
        memory: seedling,
        referenceDate,
        locale: 'zh',
        mediaStore: noopMediaStore,
        onClose: () => {},
        onWater: async () => {},
      }),
    );
    expect(zhHtml).toContain('幼苗 (2/5)');
    expect(zhHtml).toContain('已生长 14 天');
    expect(zhHtml).toContain('距绽放还差 16 天');
    expect(zhHtml).toContain('+14 天');

    const bilingualHtml = renderToStaticMarkup(
      createElement(MemoryDetailPanel, {
        memory: seedling,
        referenceDate,
        locale: 'bilingual',
        mediaStore: noopMediaStore,
        onClose: () => {},
        onWater: async () => {},
      }),
    );
    expect(bilingualHtml).toContain('已生长 14 天');
    expect(bilingualHtml).toContain('14 days grown');
    expect(bilingualHtml).toContain('距绽放还差 16 天');
    expect(bilingualHtml).toContain('16 days to Blooming');
    expect(bilingualHtml).toContain('+14 天');
    expect(bilingualHtml).toContain('+14 days');
  });

  it('shows fully grown status for Evergreen memories without a next-stage countdown', () => {
    const evergreen = seeds.find((m) => m.id === 'demo-mem-first-snow')!;
    expect(evergreen).toBeDefined();

    const enHtml = renderToStaticMarkup(
      createElement(MemoryDetailPanel, {
        memory: evergreen,
        referenceDate,
        locale: 'en',
        mediaStore: noopMediaStore,
        onClose: () => {},
        onWater: async () => {},
      }),
    );
    expect(enHtml).toContain('Evergreen (5/5)');
    expect(enHtml).toContain('Fully grown');
    expect(enHtml).toContain('+14 days');
  });

  it('displays East Garden section, anchor label, and identical growth visibility for an East Garden memory', () => {
    const eastMemory = {
      ...seeds[0],
      id: 'mem-east-lotus',
      anchorId: 'east-pond-lotus',
      titleEn: 'Morning Lotus',
      titleCn: '晨荷',
      plantedAt: '2026-12-01T12:00:00Z',
      waterings: [],
    };

    const enHtml = renderToStaticMarkup(
      createElement(MemoryDetailPanel, {
        memory: eastMemory,
        referenceDate,
        locale: 'en',
        mediaStore: noopMediaStore,
        onClose: () => {},
        onWater: async () => {},
      }),
    );

    expect(enHtml).toContain('East Garden');
    expect(enHtml).toContain('Pond Edge');
    expect(enHtml).toContain('Lotus Reed Bank');
    expect(enHtml).toContain('Seedling (2/5)');
    expect(enHtml).toContain('14 days grown');
  });
});
