import { useEffect, useState } from 'react';
import {
  findAnchor,
  formatBilingualDate,
  growthProgress,
  isAnniversaryBloom,
  seasonFromDate,
} from '../lib/garden';
import {
  KIND_LABELS,
  SEASON_LABELS,
  SECTION_LABELS,
  STAGE_LABELS,
  UI_COPY,
  ZONE_LABELS,
  formatDaysGrown,
  formatDaysToNextStage,
  formatWateringBonusHint,
  pickText,
} from '../lib/i18n';
import type { MediaStore } from '../lib/storage';
import type { LocaleMode, Memory } from '../types';

export interface VoiceTranscriptDisplay {
  primary: string;
  primaryLang?: Exclude<LocaleMode, 'bilingual'>;
  translation?: string;
  translationLabel?: string;
}

const VOICE_TRANSLATION_LABEL = {
  en: 'English translation',
  zh: '英文译文',
} as const;

export function resolveVoiceTranscript(
  memory: Pick<Memory, 'transcript' | 'transcriptZh' | 'transcriptEn'>,
  locale: LocaleMode,
): VoiceTranscriptDisplay | null {
  const zh = memory.transcriptZh?.trim();
  const en = memory.transcriptEn?.trim();

  if (zh) {
    if (en && locale !== 'zh') {
      return {
        primary: zh,
        primaryLang: 'zh',
        translation: en,
        translationLabel: pickText(VOICE_TRANSLATION_LABEL, locale),
      };
    }
    return { primary: zh, primaryLang: 'zh' };
  }

  if (en) {
    return { primary: en, primaryLang: 'en' };
  }

  const legacy = memory.transcript?.trim();
  return legacy ? { primary: legacy } : null;
}

interface MemoryDetailPanelProps {
  memory: Memory | null;
  referenceDate: Date;
  locale: LocaleMode;
  mediaStore: MediaStore;
  onClose: () => void;
  onWater: (memoryId: string, note: string) => Promise<void>;
}

export function MemoryDetailPanel({
  memory,
  referenceDate,
  locale,
  mediaStore,
  onClose,
  onWater,
}: MemoryDetailPanelProps) {
  const [waterNote, setWaterNote] = useState('');
  const [watering, setWatering] = useState(false);
  const [justWatered, setJustWatered] = useState(false);

  useEffect(() => {
    setJustWatered(false);
  }, [memory?.id]);

  if (!memory) return null;

  const growth = growthProgress(memory.plantedAt, memory.waterings.length, referenceDate);
  const {
    stage,
    effectiveDays,
    wateringBonusDays,
    nextStage,
    daysToNextStage,
    stageProgress,
    daysPerWatering,
  } = growth;
  const anniversary = isAnniversaryBloom(memory, referenceDate);
  const anchor = findAnchor(memory.anchorId);
  const plantedSeason = seasonFromDate(new Date(memory.plantedAt), 'north');
  const resolvedMediaUrl = memory.mediaKey ? mediaStore.resolveUrl(memory.mediaKey) : null;

  const daysGrownText = formatDaysGrown(effectiveDays, wateringBonusDays, locale);
  const nextStageText = formatDaysToNextStage(daysToNextStage, nextStage, locale);
  const wateringHintText = formatWateringBonusHint(daysPerWatering, locale);

  const isAudioMedia =
    memory.kind === 'voice' &&
    resolvedMediaUrl &&
    !resolvedMediaUrl.startsWith('data:image/');
  const voiceTranscript = memory.kind === 'voice' ? resolveVoiceTranscript(memory, locale) : null;

  const handleWaterSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!waterNote.trim()) return;
    setWatering(true);
    try {
      await onWater(memory.id, waterNote.trim());
      setWaterNote('');
      setJustWatered(true);
    } finally {
      setWatering(false);
    }
  };

  return (
    <aside className="detail-panel" aria-label="Memory details">
      <div className="detail-header">
        <div className="detail-kicker">
          <span>{pickText(KIND_LABELS[memory.kind], locale)}</span>
          {anniversary && (
            <span className="anniversary-pill">
              ✦ {pickText(UI_COPY.anniversaryBloom, locale)}
            </span>
          )}
        </div>
        <button
          type="button"
          className="icon-close"
          onClick={onClose}
          aria-label={pickText(UI_COPY.close, locale)}
        >
          ×
        </button>
      </div>

      <div className="detail-titles">
        {locale !== 'zh' && <h2 className="title-en">{memory.titleEn}</h2>}
        {locale !== 'en' && <h2 className="title-cn">{memory.titleCn}</h2>}
      </div>

      {resolvedMediaUrl && memory.kind !== 'voice' && (
        <figure className="detail-media">
          <img src={resolvedMediaUrl} alt={memory.titleEn} />
        </figure>
      )}

      {memory.kind === 'voice' && (
        <div className="detail-voice-box">
          {isAudioMedia && resolvedMediaUrl ? (
            <audio controls src={resolvedMediaUrl} className="detail-audio" />
          ) : (
            <div className="demo-voice-badge">
              <span>◌</span>{' '}
              {pickText(
                memory.isDemoVoice ? UI_COPY.demoVoiceBadge : UI_COPY.transcriptOnlyBadge,
                locale,
              )}
            </div>
          )}
          {voiceTranscript && (
            <div className="voice-transcript-group">
              <blockquote
                className={`voice-transcript${voiceTranscript.primaryLang === 'zh' ? ' is-zh' : ''}`}
                lang={voiceTranscript.primaryLang}
              >
                {voiceTranscript.primary}
              </blockquote>
              {voiceTranscript.translation && (
                <div className="voice-translation">
                  {voiceTranscript.translationLabel && (
                    <span className="voice-translation-label">
                      {voiceTranscript.translationLabel}
                    </span>
                  )}
                  <p className="voice-translation-text">{voiceTranscript.translation}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="detail-body">
        {locale !== 'zh' && memory.bodyEn && <p className="body-en">{memory.bodyEn}</p>}
        {locale !== 'en' && memory.bodyCn && <p className="body-cn">{memory.bodyCn}</p>}
      </div>

      <dl className="detail-meta">
        <div>
          <dt>{pickText(UI_COPY.plantedOn, locale)}</dt>
          <dd>
            {formatBilingualDate(memory.plantedAt, locale)} ·{' '}
            {pickText(SEASON_LABELS[plantedSeason], locale, ' ')}
          </dd>
        </div>
        <div className="detail-growth-row">
          <dt>{pickText(UI_COPY.growthStage, locale)}</dt>
          <dd className="detail-growth-summary">
            <span className="growth-stage-line">
              <span className="stage-dots" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((dot) => (
                  <i key={dot} className={dot <= stage ? 'is-filled' : ''} />
                ))}
              </span>
              {pickText(STAGE_LABELS[stage], locale)} ({stage + 1}/5)
            </span>
            <span className="growth-progress-track" aria-hidden="true">
              <span
                className="growth-progress-fill"
                style={{ width: `${Math.round(stageProgress * 100)}%` }}
              />
            </span>
            <span className="growth-subline">
              <span>{daysGrownText}</span>
              <span className="hint-separator">·</span>
              <span>{nextStageText}</span>
            </span>
          </dd>
        </div>
        {anchor && (
          <div>
            <dt>{pickText(UI_COPY.location, locale)}</dt>
            <dd>
              {anchor.section === 'east'
                ? `${pickText(SECTION_LABELS.east, locale)} · `
                : ''}
              {pickText(ZONE_LABELS[anchor.zone], locale)} ·{' '}
              {pickText({ en: anchor.labelEn, zh: anchor.labelCn }, locale)}
            </dd>
          </div>
        )}
        {memory.authorLabel && (
          <div>
            <dt>{pickText(UI_COPY.plantedBy, locale)}</dt>
            <dd>{memory.authorLabel}</dd>
          </div>
        )}
      </dl>

      <section className="watering-section">
        <h3>
          {pickText(UI_COPY.wateringsCount, locale)} ({memory.waterings.length})
        </h3>
        {memory.waterings.length > 0 && (
          <ul className="watering-list">
            {memory.waterings.map((w) => (
              <li key={w.id}>
                <p>{w.body}</p>
                <time>{formatBilingualDate(w.createdAt, locale)}</time>
              </li>
            ))}
          </ul>
        )}

        <form className="watering-form" onSubmit={handleWaterSubmit}>
          <input
            type="text"
            value={waterNote}
            onChange={(e) => setWaterNote(e.target.value)}
            placeholder={pickText(UI_COPY.waterPlaceholder, locale)}
          />
          <button type="submit" className="secondary-btn" disabled={watering || !waterNote.trim()}>
            {pickText(UI_COPY.waterSubmit, locale)}
          </button>
        </form>
        <p className="watering-hint">{wateringHintText}</p>
        {justWatered && (
          <p className="helper-note watering-feedback" role="status">
            ✦ {pickText(UI_COPY.wateredToast, locale)}
          </p>
        )}
      </section>
    </aside>
  );
}
