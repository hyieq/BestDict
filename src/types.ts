export interface Entry {
  id: number; dictionaryId?: string; word: string; phonetic: string; translation: string; definition: string;
  exchange: string; tags: string; rank: number;
}
export interface LookupResult { entries: Entry[]; exact: boolean; corrected: boolean; dictionaryId?: string }
export type Direction = 'auto' | 'en-zh' | 'zh-en' | 'es-zh' | 'zh-es' | 'ja-zh' | 'zh-ja' | 'ko-zh' | 'zh-ko' | 'fr-zh' | 'zh-fr';
export type Mode = 'auto' | 'dictionary' | 'translate';
export type Intent = 'word' | 'sentence' | null;
export interface AIStyle { id: string; name: string; prompt: string }
export interface AIOptions { forceRefresh?: boolean; styleName?: string; stylePrompt?: string; polishPrompt?: string; previousText?: string }
export interface Settings {
  platform: string;
  captureShortcut: string; captureShortcutError: string;
  miniShortcut: string; miniShortcutError: string; miniHideOnBlur: boolean; miniRememberPosition: boolean;
  speech: SpeechSettings;
  aiStyles: AIStyle[]; aiStyleId: string;
  locale: 'zh-CN' | 'en'; traySettingsAvailable: boolean; captureAvailable: boolean;
  startup: boolean; shortcut: string; theme: 'system' | 'light' | 'dark';
  shortcutError: string; startupAvailable: boolean;
  dictionaryId: string; autoDictionary: boolean; translationEngine: 'none' | 'argos' | 'hy'; translationNoticeDismissed: boolean;
}
export interface Status { version: string; dictionaryCount: number; modelReady: boolean; error: string; shortcutError: string; dictionaryName: string; engine: string }
export interface UpdateStatus { state: 'latest' | 'available' | 'unavailable' | 'unpublished'; currentVersion: string; latestVersion: string | null }
export interface Translation { text: string; direction: string; cached: boolean; engine: string; targetLanguage?: string; styleName?: string; polished?: boolean; notice?: string; styleApplied?: boolean }
export interface DictionaryInfo {
  id: string; name: string; languageName: string; languageCode: string; example: string;
  installed: boolean; builtIn: boolean; count: number; source: string; license: string; homepage: string;
  pack?: boolean;
}
export interface ResourceProgress { id: string; phase: string; message: string; received?: number; total?: number; count?: number }
export interface ResourceCatalog {
  kokoro: { ready: boolean; bytes: number; name: string; license: string };
  dictionaries: DictionaryInfo[];
  argos: { ready: boolean; bytes: number; name: string; license: string };
  hy: { ready: boolean; bytes: number; name: string; license: string; filename: string };
  progress: ResourceProgress | null;
}
export interface DownloadOptions { source?: string; urls?: string[] }
export interface DownloadEntry {
  id: string; title: string; bytes: number; ready: boolean; count?: number; total?: number; supported?: boolean;
  license: string; homepage: string; files: string[]; partialBytes: number;
  sources: { id: string; name: string; urls: string[] }[];
}
export interface DownloadJob {
  id: string; state: 'queued' | 'running' | 'paused' | 'error' | 'complete';
  options: DownloadOptions; phase?: string; message?: string; received?: number; total?: number;
}
export interface DownloadCatalog { entries: DownloadEntry[]; jobs: DownloadJob[] }
export interface DesktopAPI {
  startCapture(): Promise<void>;
  getOCR(): Promise<OCRStatus>;
  installOCR(): Promise<OCRStatus>;
  cancelOCRDownload(): Promise<void>;
  uninstallOCR(): Promise<OCRStatus>;
  onCaptureOpen(callback: (data: { text: string; settings: boolean; tab?: string }) => void): () => void;
  onCaptureError(callback: (message: string) => void): () => void;
  getWindowMode(): Promise<{ mini: boolean; pinned: boolean }>;
  setMiniMode(mini: boolean): Promise<{ mini: boolean; pinned: boolean }>;
  pinMini(pinned: boolean): Promise<{ mini: boolean; pinned: boolean }>;
  resizeMini(height: number): Promise<void>;
  onWindowMode(callback: (state: { mini: boolean; pinned: boolean }) => void): () => void;
  getSpeechCatalog(): Promise<SpeechCatalog>;
  getSpeechCache(): Promise<SpeechCacheStatus>;
  clearSpeechCache(): Promise<SpeechCacheStatus>;
  synthesizeSpeech(text: string, language: string, requestId?: string): Promise<SpeechAudio>;
  previewSpeech(language: string, settings: SpeechSettings, requestId?: string): Promise<SpeechAudio>;
  onSpeechChunk(callback: (chunk: SpeechChunk) => void): () => void;
  cancelSpeech(requestId?: string): Promise<void>;
  onStopSpeech(callback: () => void): () => void;
  getAppearance(): Promise<{ material: 'acrylic' | 'fallback' | 'solid'; dark: boolean; reducedTransparency: boolean }>;
  onAppearance(callback: (appearance: { material: 'acrylic' | 'fallback' | 'solid'; dark: boolean; reducedTransparency: boolean }) => void): () => void;
  lookup(text: string): Promise<LookupResult>;
  translate(text: string, direction: Direction, requestId: number, options?: AIOptions): Promise<Translation>;
  onTranslationPartial(callback: (data: { requestId: number; text: string }) => void): () => void;
  cancelTranslation(): Promise<void>;
  classify(text: string): Promise<Intent>;
  status(): Promise<Status>;
  checkForUpdates(): Promise<UpdateStatus>;
  openUpdatePage(target: 'release' | 'download'): Promise<void>;
  setShortcutRecording(recording: boolean): Promise<{ recording: boolean; errors: Record<string, string> }>;
  checkShortcut(value: string): Promise<string>;
  getSettings(): Promise<Settings>;
  setSettings(settings: Partial<Settings>): Promise<Settings>;
  getResources(): Promise<ResourceCatalog>;
  getDownloads(): Promise<DownloadCatalog>;
  queueDownloads(ids: string[], options?: Record<string, DownloadOptions>): Promise<DownloadJob[]>;
  pauseDownload(id: string): Promise<void>;
  clearDownloadCache(id: string): Promise<boolean>;
  removeResource(id: string): Promise<boolean>;
  downloadResource(id: string): Promise<unknown>;
  importResource(id: string): Promise<unknown>;
  copyDownloadLinks(id: 'argos' | 'hy-mt3' | 'kokoro'): Promise<number>;
  cancelDownload(): Promise<void>;
  openSource(id: string): Promise<void>;
  openTraySettings(): Promise<void>;
  onOpenSettings(callback: () => void): () => void;
  onResourceProgress(callback: (progress: ResourceProgress) => void): () => void;
  hide(): void; minimize(): void; quit(): void; copy(text: string): Promise<boolean>;
  onFocus(callback: () => void): () => void;
}
declare global { interface Window { bestdict: DesktopAPI } }
export interface SpeechSettings { engine: 'auto' | 'system' | 'kokoro'; rate: number; systemVoices: Record<string, string>; kokoroVoices: { en: number; zh: number } }
export interface SpeechVoice { id: string; name: string; language: string }
export interface SpeechCatalog { system: SpeechVoice[]; kokoro: SpeechVoice[]; systemError: string }
export interface SpeechCacheStatus { bytes: number; count: number; maxBytes: number; maxEntries: number }
export interface SpeechAudio { audio?: string; engine: string; cached: boolean; streamed?: boolean }
export interface SpeechChunk { requestId: string; sequence: number; pcm: string; sampleRate: number; generationMs: number }
export interface OCRStatus { ready: boolean; supported: boolean; bytes: number; progress: { received: number; total: number } | null }
