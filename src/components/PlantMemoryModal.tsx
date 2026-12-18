import { useEffect, useMemo, useRef, useState } from 'react';
import { anchorsForKind } from '../lib/garden';
import { KIND_LABELS, SECTION_LABELS, UI_COPY, ZONE_LABELS, pickText } from '../lib/i18n';
import type { CaptionService, MediaStore } from '../lib/storage';
import type { GardenSection, LocaleMode, MemoryKind, NewMemoryInput, PlantAnchor } from '../types';

interface PlantMemoryModalProps {
  open: boolean;
  section?: GardenSection;
  initialAnchor: PlantAnchor | null;
  occupiedAnchorIds: ReadonlySet<string>;
  locale: LocaleMode;
  mediaStore: MediaStore;
  captionService: CaptionService;
  onClose: () => void;
  onPlant: (input: NewMemoryInput) => Promise<void>;
}

const KINDS: readonly MemoryKind[] = ['photo', 'voice', 'note', 'milestone'];

async function extractDominantHex(file: File): Promise<string | undefined> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return undefined;
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, 16, 16);
    const { data } = ctx.getImageData(0, 0, 16, 16);
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count += 1;
    }
    if (!count) return undefined;
    const toHex = (n: number) => Math.round(n / count).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function PlantMemoryModal({
  open,
  section = 'west',
  initialAnchor,
  occupiedAnchorIds,
  locale,
  mediaStore,
  captionService,
  onClose,
  onPlant,
}: PlantMemoryModalProps) {
  const [kind, setKind] = useState<MemoryKind>(
    initialAnchor?.zone === 'grove' ? 'milestone' : 'photo',
  );
  const [titleEn, setTitleEn] = useState('');
  const [titleCn, setTitleCn] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [bodyCn, setBodyCn] = useState('');
  const [transcript, setTranscript] = useState('');
  const [authorLabel, setAuthorLabel] = useState('');
  const [anchorId, setAnchorId] = useState(initialAnchor?.id ?? '');
  const [mediaKey, setMediaKey] = useState<string | undefined>(undefined);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [bloomColor, setBloomColor] = useState<string | undefined>(undefined);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const targetSection: GardenSection = initialAnchor?.section ?? section;

  const eligibleAnchors = useMemo(() => {
    const allowed = anchorsForKind(kind, targetSection);
    const free = allowed.filter((a) => !occupiedAnchorIds.has(a.id));
    return free.length > 0 ? free : allowed;
  }, [kind, targetSection, occupiedAnchorIds]);

  const resolvedAnchorId = eligibleAnchors.some((a) => a.id === anchorId)
    ? anchorId
    : (eligibleAnchors[0]?.id ?? '');

  useEffect(() => {
    if (!open) return;
    if (initialAnchor) {
      setKind(initialAnchor.zone === 'grove' ? 'milestone' : 'photo');
      setAnchorId(initialAnchor.id);
    }
  }, [open, initialAnchor]);

  if (!open) return null;

  const stopRecordingIfActive = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleSelectKind = (nextKind: MemoryKind) => {
    if (nextKind === kind) return;
    stopRecordingIfActive();
    const bothImageKinds =
      (kind === 'photo' || kind === 'milestone') &&
      (nextKind === 'photo' || nextKind === 'milestone');
    if (!bothImageKinds) {
      setMediaKey(undefined);
      setMediaPreviewUrl(null);
      setBloomColor(undefined);
    }
    setRecordingError(null);
    setKind(nextKind);
  };

  const resetForm = () => {
    stopRecordingIfActive();
    setTitleEn('');
    setTitleCn('');
    setBodyEn('');
    setBodyCn('');
    setTranscript('');
    setAuthorLabel('');
    setMediaKey(undefined);
    setMediaPreviewUrl(null);
    setBloomColor(undefined);
    setRecordingError(null);
  };

  const handlePhotoFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const key = await mediaStore.saveBlob(file, 'photo');
    const hex = await extractDominantHex(file);
    setMediaKey(key);
    setMediaPreviewUrl(mediaStore.resolveUrl(key));
    setBloomColor(hex);
  };

  const handleAudioFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const key = await mediaStore.saveBlob(file, 'voice');
    setMediaKey(key);
    setMediaPreviewUrl(mediaStore.resolveUrl(key));
    setRecordingError(null);
  };

  const handleToggleRecording = async () => {
    setRecordingError(null);
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecordingError(pickText(UI_COPY.micUnavailable, locale));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const key = await mediaStore.saveBlob(blob, 'voice');
        setMediaKey(key);
        setMediaPreviewUrl(mediaStore.resolveUrl(key));
      };
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setRecordingError(pickText(UI_COPY.micDenied, locale));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!resolvedAnchorId || (!titleEn.trim() && !titleCn.trim())) return;
    setSubmitting(true);
    try {
      const caption = await captionService.suggestBilingual({
        textEn: bodyEn,
        textCn: bodyCn,
        transcript,
      });
      await onPlant({
        kind,
        titleEn,
        titleCn,
        bodyEn: caption.bodyEn,
        bodyCn: caption.bodyCn,
        mediaKey,
        bloomColor,
        transcript: caption.transcript,
        anchorId: resolvedAnchorId,
        authorLabel: authorLabel.trim() || undefined,
      });
      resetForm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="plant-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <div className="east-garden-title-group">
            <h2 id="plant-modal-title">{pickText(UI_COPY.plantMemory, locale)}</h2>
            {targetSection === 'east' && (
              <span className="east-garden-badge">
                {pickText(SECTION_LABELS.east, locale)}
              </span>
            )}
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label={pickText(UI_COPY.close, locale)}>
            ×
          </button>
        </div>

        <form className="plant-form" onSubmit={handleSubmit}>
          <div className="field">
            <label>{pickText(UI_COPY.kindLabel, locale)}</label>
            <div className="kind-grid">
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`kind-chip ${kind === k ? 'is-selected' : ''}`}
                  onClick={() => handleSelectKind(k)}
                >
                  {pickText(KIND_LABELS[k], locale)}
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="title-en">{pickText(UI_COPY.titleEnLabel, locale)}</label>
              <input
                id="title-en"
                type="text"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="Sunday dumplings after rain"
              />
            </div>
            <div className="field">
              <label htmlFor="title-cn">{pickText(UI_COPY.titleCnLabel, locale)}</label>
              <input
                id="title-cn"
                type="text"
                value={titleCn}
                onChange={(e) => setTitleCn(e.target.value)}
                placeholder="雨后的周日饺子"
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="body-en">{pickText(UI_COPY.bodyEnLabel, locale)}</label>
              <textarea
                id="body-en"
                rows={2}
                value={bodyEn}
                onChange={(e) => setBodyEn(e.target.value)}
                placeholder="Write a sentence or story worth returning to…"
              />
            </div>
            <div className="field">
              <label htmlFor="body-cn">{pickText(UI_COPY.bodyCnLabel, locale)}</label>
              <textarea
                id="body-cn"
                rows={2}
                value={bodyCn}
                onChange={(e) => setBodyCn(e.target.value)}
                placeholder="写下一段将来想回来重温的话……"
              />
            </div>
          </div>

          {(kind === 'photo' || kind === 'milestone') && (
            <div className="field">
              <label htmlFor="photo-input">{pickText(UI_COPY.photoUploadLabel, locale)}</label>
              <input id="photo-input" type="file" accept="image/*" onChange={handlePhotoFile} />
              {mediaPreviewUrl && (
                <div className="upload-preview">
                  <img src={mediaPreviewUrl} alt="Uploaded preview" />
                  {bloomColor && (
                    <span className="hue-swatch">
                      <i style={{ backgroundColor: bloomColor }} /> {bloomColor}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {kind === 'voice' && (
            <div className="field">
              <label>{pickText(UI_COPY.voiceRecordLabel, locale)}</label>
              <div className="voice-controls">
                <button
                  type="button"
                  className={`secondary-btn ${isRecording ? 'is-recording' : ''}`}
                  onClick={handleToggleRecording}
                >
                  {isRecording
                    ? pickText(UI_COPY.stopRecording, locale)
                    : pickText(UI_COPY.startRecording, locale)}
                </button>
                <input type="file" accept="audio/*" onChange={handleAudioFile} />
              </div>
              {isRecording && <p className="helper-note">{pickText(UI_COPY.recordingNow, locale)}</p>}
              {recordingError && <p className="helper-error">{recordingError}</p>}
              {mediaPreviewUrl && (
                <div className="audio-preview">
                  <span className="helper-note">{pickText(UI_COPY.voiceReady, locale)}</span>
                  <audio controls src={mediaPreviewUrl} />
                </div>
              )}
              <label htmlFor="voice-transcript" className="sub-label">
                {pickText(UI_COPY.transcriptLabel, locale)}
              </label>
              <input
                id="voice-transcript"
                type="text"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Optional note or spoken line…"
              />
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label htmlFor="anchor-select">{pickText(UI_COPY.anchorLabel, locale)}</label>
              <select
                id="anchor-select"
                value={resolvedAnchorId}
                onChange={(e) => setAnchorId(e.target.value)}
              >
                {eligibleAnchors.map((a) => {
                  const taken = occupiedAnchorIds.has(a.id);
                  return (
                    <option key={a.id} value={a.id}>
                      {pickText(ZONE_LABELS[a.zone], locale)} —{' '}
                      {pickText({ en: a.labelEn, zh: a.labelCn }, locale)}
                      {taken ? ` ${pickText(UI_COPY.occupiedSpot, locale)}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="field">
              <label htmlFor="author-input">{pickText(UI_COPY.authorLabel, locale)}</label>
              <input
                id="author-input"
                type="text"
                value={authorLabel}
                onChange={(e) => setAuthorLabel(e.target.value)}
                placeholder="Grandma Mei / Dad"
              />
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="ghost-btn" onClick={onClose}>
              {pickText(UI_COPY.cancel, locale)}
            </button>
            <button
              type="submit"
              className="primary-btn"
              disabled={submitting || (!titleEn.trim() && !titleCn.trim())}
            >
              {pickText(UI_COPY.plantSubmit, locale)}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
