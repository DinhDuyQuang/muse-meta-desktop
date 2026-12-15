/**
 * "Đọc to" for agent replies: Web Speech synthesis with the Windows voices,
 * preferring a Vietnamese one. One utterance at a time across the app.
 */
import { useSyncExternalStore } from 'react';

let speakingId: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function speakingIdNow(): string | null {
  return speakingId;
}

export function useSpeakingId(): string | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => speakingId,
  );
}

/** Markdown → plain text that reads naturally. */
export function speakableText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' (đoạn mã) ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ' ')
    .replace(/(\*\*|__|~~|\*|_)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function voices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  // Chromium loads the voice list asynchronously.
  return new Promise((res) => {
    const done = () => res(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200);
  });
}

export function stopSpeaking(): void {
  if (speakingId === null) return;
  speakingId = null;
  speechSynthesis.cancel();
  emit();
}

/** Speaks `text`; returns false when Windows has no voice installed. */
export async function speak(id: string, markdown: string): Promise<boolean> {
  stopSpeaking();
  const list = await voices();
  if (!list.length) return false;
  const voice = list.find((v) => v.lang.toLowerCase().startsWith('vi')) || list.find((v) => v.default) || list[0];
  const u = new SpeechSynthesisUtterance(speakableText(markdown));
  u.voice = voice;
  u.lang = voice.lang;
  const end = () => {
    if (speakingId === id) {
      speakingId = null;
      emit();
    }
  };
  u.onend = end;
  u.onerror = end;
  speakingId = id;
  emit();
  speechSynthesis.speak(u);
  return true;
}
