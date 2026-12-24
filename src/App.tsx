import AIStylePicker from './AIStylePicker';
import ChoiceMenu from './ChoiceMenu';
import { pickRecommendations } from './recommendations';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronDown, Copy, Github, Globe2, Keyboard, LoaderCircle, Minus, Search, Settings2, Sparkles, X } from 'lucide-react';
import SettingsDialog from './SettingsDialog';
import appIcon from './assets/app-icon.png';
import { createTranslator } from './i18n';
import type { Direction, Entry, LookupResult, Settings, Status, Translation, ResourceCatalog, AIOptions } from './types';
import { formatShortcut } from '../electron/shortcut-policy.mjs';
import { classifyQuick, isSentence, isPhraseLike } from '../electron/query-policy.mjs';
import { useSpeech } from './useSpeech';
import SpeechButton from './SpeechButton';
import MiniDictionary from './MiniDictionary';
import { PanelTop, ScanLine } from 'lucide-react';

const api = window.bestdict;
const emptyLookup: LookupResult = { entries: [], exact: false, corrected: false };
const HAN_DICTIONARY = 'wiktionary-zh-zh';
const CN = /[\u3400-\u9fff]/;
const tagNames: Record<string, string> = { cet4: 'CET-4', cet6: 'CET-6', ielts: 'IELTS', toefl: 'TOEFL', gre: 'GRE', gk: '高考', zk: '中考' };
const exchangeNames: Record<string, string> = { p: '过去式', d: '过去分词', i: '现在分词', '3': '第三人称', s: '复数', r: '比较级', t: '最高级', '0': '原形' };
function errorText(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': Error: /, '');
}

// The Chinese dictionary stores its extras as `注音：…`, `英：…` and `例：…`
// lines under a definition; the panel renders them as labelled sections.
function hanDefinition(entry?: Entry) {
  const sections = { zhuyin: '', english: '', examples: [] as string[] };
  for (const line of (entry?.definition || '').split('\n')) {
    if (line.startsWith('注音：')) sections.zhuyin = line.slice(3).trim();
    else if (line.startsWith('英：')) sections.english = line.slice(2).trim();
    else if (line.startsWith('例：')) { const text = line.slice(2).trim(); if (text) sections.examples.push(text); }
  }
  return sections;
}
function definitionLines(entry?: Entry) {
  return (entry?.translation || '').split('\n').filter(Boolean).map((line, index) => {
    const match = line.match(/^([a-z]+\.)\s*(.*)$/);
    return <div className="definition-row" key={index}>{match ? <><span className="pos-label">{match[1]}</span><p>{match[2]}</p></> : <p>{line}</p>}</div>;
  });
}

export default function App() {
  const [windowMode, setWindowMode] = useState({ mini: false, pinned: false });
  const mini = windowMode.mini;
  const [query, setQuery] = useState('');
  const [recommendations, setRecommendations] = useState(pickRecommendations);
  const [forcedQuery, setForcedQuery] = useState<string | null>(null);
  const [direction, setDirection] = useState<Direction>('auto');
  const [lookup, setLookup] = useState<LookupResult>(emptyLookup);
  const [selected, setSelected] = useState(0);
  const [translation, setTranslation] = useState<Translation | null>(null);
  const [partial, setPartial] = useState('');
  const [view, setView] = useState<'idle' | 'dictionary' | 'translate'>('idle');
  const [resolving, setResolving] = useState(false);
  const [autoTranslated, setAutoTranslated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('general');
  const [catalog, setCatalog] = useState<ResourceCatalog | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');
  const nextOptions = useRef<AIOptions>({});
  const [polishPrompt, setPolishPrompt] = useState('');
  useEffect(() => setPolishPrompt(''), [query]);
  const [composing, setComposing] = useState(false);
  const [runNonce, setRunNonce] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [zhExpanded, setZhExpanded] = useState(false);
  const [systemDark, setSystemDark] = useState(window.matchMedia('(prefers-color-scheme: dark)').matches);
  const input = useRef<HTMLTextAreaElement>(null);
  const revision = useRef(0);
  const activeRequest = useRef(0);
  const statusRevision = useRef(0);
  const immediateRun = useRef(false);
  const selectAfterTranslation = useRef(false);
  const lastTranslated = useRef<{ id: number; text: string } | null>(null);
  const currentEntry = lookup.entries[selected];
  const isHanEntry = currentEntry?.dictionaryId === HAN_DICTIONARY;
  const han = hanDefinition(isHanEntry ? currentEntry : undefined);
  const activeStyle = settings?.aiStyles.find(s => s.id === settings.aiStyleId);
  const useHy = settings?.translationEngine === 'hy';
  const mac = settings?.platform === 'darwin';
  const translateShortcut = mac ? '⌘ + Enter' : 'Ctrl + Enter';
  const prettyShortcut = (value: string) => formatShortcut(value, settings?.platform || 'win32');
  const speech = useSpeech();
  useEffect(() => { speech.stop(); }, [query, selected, translation, busy, view, direction, settingsOpen, settings?.dictionaryId, speech.stop]);
  const resultDictionary = catalog?.dictionaries.find(item => item.id === (currentEntry?.dictionaryId || lookup.dictionaryId || settings?.dictionaryId));
  const sentenceEnabled = !!settings && settings.translationEngine !== 'none';
  const engineName = useHy ? '混元 AI' : '基础翻译';
  const t = createTranslator(settings?.locale || 'zh-CN');
  const dark = settings?.theme === 'dark' || (settings?.theme !== 'light' && systemDark);
  const hanTranslate = view === 'translate' && isHanEntry && lookup.exact;

  useEffect(() => {
    const remove = api.onCaptureOpen(data => {
      if (data.settings) { setSettingsTab(data.tab || 'capture'); setSettingsOpen(true); }
      else setQuery(data.text);
    });
    const removeError = api.onCaptureError(setError);
    // Previews are keyed by request id so an obsolete stream can never
    // overwrite the result of a newer query.
    const removePartial = api.onTranslationPartial(data => {
      if (data.requestId === activeRequest.current) setPartial(data.text);
    });
    return () => { remove(); removeError(); removePartial(); };
  }, []);

  useEffect(() => {
    if (!api) return;
    const update = (state: { mini: boolean; pinned: boolean }) => { setWindowMode(state); setSettingsOpen(false); };
    const unsubscribe = api.onWindowMode(update);
    void api.getWindowMode().then(update).catch(e => setError(errorText(e)));
    return unsubscribe;
  }, []);
  useEffect(() => { input.current?.focus(); input.current?.select(); speech.stop(); }, [mini]);

  function switchMini(value: boolean) {
    void api.setMiniMode(value).catch(e => setError(errorText(e)));
  }


  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const change = () => setSystemDark(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  useEffect(() => { document.documentElement.lang = settings?.locale || 'zh-CN'; }, [settings?.locale]);

  useEffect(() => {
    if (!api) return;
    let active = true;
    const update = (appearance: Awaited<ReturnType<typeof api.getAppearance>>) => {
      if (active) document.documentElement.dataset.material = appearance.material;
    };
    const unsubscribe = api.onAppearance(update);
    void api.getAppearance().then(update).catch(() => {
      if (active) document.documentElement.dataset.material = 'fallback';
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!api) { setError(t("请通过 BestDict 桌面客户端打开。")); return; }
    refreshStatus();
    void api.getSettings().then(setSettings).catch(e => setError(errorText(e)));
    void api.getResources().then(setCatalog).catch(e => setError(errorText(e)));
    const unsubscribe = api.onFocus(() => {
      setRecommendations(previous => pickRecommendations(previous));
      setSettingsOpen(false); input.current?.focus(); input.current?.select();
    });
    const unsubscribeSettings = api.onOpenSettings(() => openSettings());
    const unsubscribeResources = api.onResourceProgress(progress => {
      if (['complete', 'cancelled', 'error'].includes(progress.phase)) void api.getResources().then(setCatalog).catch(e => setError(errorText(e)));
    });
    input.current?.focus();
    return () => { unsubscribe(); unsubscribeSettings(); unsubscribeResources(); };
  }, []);

  function invalidate(keepResult = false) {
    revision.current++;
    activeRequest.current = 0;
    setBusy(false);
    setPartial('');
    if (!keepResult) { setTranslation(null); setAutoTranslated(false); }
    nextOptions.current = {};
    setNotice('');
    setCopied(false);
    setError('');
    void api?.cancelTranslation().catch(() => {});
  }

  function changeQuery(value: string) {
    invalidate();
    selectAfterTranslation.current = false;
    if (mini) { setLookup(emptyLookup); setBusy(!!value.trim()); }
    immediateRun.current = false;
    lastTranslated.current = null;
    setForcedQuery(null);
    setZhExpanded(false);
    setResolving(!!value.trim());
    if (!value.trim()) { setView('idle'); setLookup(emptyLookup); }
    setQuery(value);
    setSelected(0);
    setExpanded(false);
  }

  function translateNow(options: AIOptions = {}) {
    if (!query.trim()) return;
    if (mini) { immediateRun.current = true; setRunNonce(n => n + 1); return; }
    const previousText = options.polishPrompt ? translation?.text : undefined;
    invalidate(!!translation);
    nextOptions.current = { ...options, previousText };
    immediateRun.current = true;
    setResolving(false);
    setForcedQuery(query);
    setRunNonce(n => n + 1);
  }

  useEffect(() => {
    if (!api || composing || !settings) return;
    const text = query.trim();
    const id = ++revision.current;
    let active = true;
    const immediate = immediateRun.current;
    immediateRun.current = false;
    const forceTranslation = forcedQuery === query;
    const delay = immediate ? 0 : 280;
    const timer = setTimeout(async () => {
      if (!text) { setLookup(emptyLookup); setTranslation(null); setAutoTranslated(false); setView('idle'); setResolving(false); setBusy(false); return; }
      setError('');
      try {
        // 1. Offline evidence first: dictionary hits decide most queries with no waiting.
        let result = emptyLookup;
        const canLookup = mini || (!forceTranslation && text.length <= 100 && !text.includes('\n'));
        if (canLookup) result = await api.lookup(text);
        if (!active || id !== revision.current) return;
        setLookup(result);
        setSelected(0);
        if (mini) { setResolving(false); setView('dictionary'); setBusy(false); return; }
        const definiteHit = result.exact || result.corrected;
        const hanHit = result.dictionaryId === HAN_DICTIONARY && result.exact && CN.test(text);
        // 2. Hybrid routing: deterministic shape rules, then the local model when
        //    configured, then a safe fallback. Dictionary evidence always wins for words.
        let intent: 'word' | 'sentence' | null = forceTranslation ? 'sentence' : definiteHit ? 'word' : classifyQuick(text);
        if (intent === null && !forceTranslation && useHy && catalog?.hy.ready) {
          // A slow classifier must never stall the panel: race a short budget
          // and fall through to the conservative fallback when it loses.
          const answer = api.classify(text).catch(() => null);
          const budget = new Promise<null>(resolve => setTimeout(() => resolve(null), 2500));
          intent = await Promise.race([answer, budget]);
          if (!active || id !== revision.current) return;
        }
        // Conservative fallback: without a model answer only unmistakable
        // sentences translate; unknown short phrases stay a dictionary query.
        // A Chinese phrase no dictionary knows is better translated than answered
        // with an empty panel, even when the classifier labelled it a word.
        const missingPhrase = !result.entries.length && !result.corrected && CN.test(text) && isPhraseLike(text);
        const wantsSentence = forceTranslation || hanHit
          || intent === 'sentence'
          || missingPhrase
          || (intent === null && isSentence(text));
        setResolving(false);
        if (!wantsSentence) { setView('dictionary'); setBusy(false); return; }
        setView('translate');
        if (settings.translationEngine === 'none') { setBusy(false); return; }
        setBusy(true);
        // Chinese word entries translate immediately: the card already has its glosses.
        if (!immediate && !hanHit) await new Promise(resolve => setTimeout(resolve, 120));
        if (!active || id !== revision.current) return;
        const options = nextOptions.current; nextOptions.current = {};
        activeRequest.current = id;
        setPartial('');
        const translated = await api.translate(text, direction, id, options);
        if (!active || id !== revision.current) return;
        setPartial('');
        if (translated.notice) setNotice(translated.notice);
        else if (options.forceRefresh && lastTranslated.current?.text === translated.text && lastTranslated.current.id !== id) setNotice('已重新生成，模型返回了相同译文。可尝试更具体的用词或句式要求。');
        lastTranslated.current = { id, text: translated.text };
        setTranslation({ ...translated, styleName: useHy ? translated.styleApplied === false ? '基本' : activeStyle?.name : undefined, polished: !!options.polishPrompt && translated.styleApplied !== false });
        setAutoTranslated(!forceTranslation && !definiteHit && intent !== 'sentence');
        if (selectAfterTranslation.current) {
          selectAfterTranslation.current = false;
          input.current?.focus();
          input.current?.select();
        }
      } catch (e) {
        if (active && id === revision.current) setError(errorText(e));
      } finally {
        if (active && id === revision.current) { setResolving(false); setBusy(false); }
      }
    }, delay);
    return () => { active = false; clearTimeout(timer); void api.cancelTranslation().catch(() => {}); };
  }, [query, mini, forcedQuery, direction, composing, runNonce, settings?.dictionaryId, settings?.autoDictionary, settings?.translationEngine, activeStyle?.id, activeStyle?.prompt, catalog?.hy.ready]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.isComposing || composing || (event.target as HTMLElement)?.matches?.('[data-shortcut-recorder]')) return;
      if (mini && event.target === input.current && event.key === 'Enter') { event.preventDefault(); translateNow(); return; }
      if (event.key === 'Escape') {
        event.preventDefault();
        if (settingsOpen) { setSettingsOpen(false); input.current?.focus(); }
        else { invalidate(); api?.hide(); }
      }
      if (event.key === 'Enter' && !event.shiftKey && !settingsOpen) {
        const shortcut = mac ? event.metaKey : event.ctrlKey;
        if (shortcut || (event.target === input.current && sentenceEnabled)) {
          event.preventDefault();
          if (busy) cancelTranslation();
          else if (query.trim()) { translateNow(); selectAfterTranslation.current = true; }
          return;
        }
      }
      if (event.target === input.current && view === 'dictionary' && lookup.entries.length) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setSelected(index => (index + (event.key === 'ArrowDown' ? 1 : -1) + lookup.entries.length) % lookup.entries.length);
        }
        if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          // Confirming a candidate must not rewrite the user's query: a Chinese
          // lookup can resolve to an English headword, which would silently
          // replace what the user typed. Arrow keys and clicks already select
          // the entry shown on the right, so keep the input text untouched.
          event.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [query, mini, composing, busy, settingsOpen, view, lookup, selected, mac, sentenceEnabled]);

  useEffect(() => {
    document.getElementById(`candidate-${selected}`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  async function copyResult(what: 'translation' | 'entry' | 'han') {
    const entry = currentEntry;
    const text = what === 'translation' ? translation?.text
      : what === 'han' && entry ? `${entry.word}\n${entry.translation}${entry.definition ? '\n' + entry.definition : ''}`
      : entry ? `${entry.word}\n${entry.translation}` : '';
    if (!text) return;
    try { await api.copy(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch (e) { setError(errorText(e)); }
  }

  function setQueryAndFocus(text: string) { changeQuery(text); input.current?.focus(); }

  function exploreRecommendation(word: string) {
    setQueryAndFocus(word);
  }

  function openSettings(tab = 'general') { refreshResources(); setSettingsTab(tab); setSettingsOpen(true); }
  function refreshResources() { void api.getResources().then(setCatalog).catch(e => setError(errorText(e))); }
  function refreshStatus() {
    const id = ++statusRevision.current;
    void api.status().then(value => { if (id === statusRevision.current) setStatus(value); }).catch(e => { if (id === statusRevision.current) setError(errorText(e)); });
  }
  function savedSettings(next: Settings) {
    if (next.dictionaryId !== settings?.dictionaryId || next.autoDictionary !== settings?.autoDictionary || next.translationEngine !== settings?.translationEngine) {
      invalidate();
      setLookup(emptyLookup);
    }
    setSettings(next);
    refreshStatus();
    refreshResources();
  }

  async function quickSettings(changes: Partial<Settings>) {
    invalidate();
    try { savedSettings(await api.setSettings(changes)); }
    catch (e) { setError(errorText(e)); }
  }

  function cancelTranslation() {
    revision.current++; activeRequest.current = 0; setBusy(false); setPartial(''); setAutoTranslated(false); setNotice('已取消，可点击重新翻译。');
    selectAfterTranslation.current = false;
    void api.cancelTranslation().catch(() => {});
  }

  async function chooseEngine(value: string) {
    if (value === 'downloads' || (value === 'argos' && !catalog?.argos.ready) || (value === 'hy' && !catalog?.hy.ready)) { openSettings('resources'); return; }
    if (!useHy || value !== 'hy') setDirection('auto');
    await quickSettings({ translationEngine: value as Settings['translationEngine'] });
  }

  async function dismissTranslationNotice() {
    try { setSettings(await api.setSettings({ translationNoticeDismissed: true })); }
    catch (e) { setError(errorText(e)); }
  }

  if (mini) return <MiniDictionary query={query} entry={currentEntry} corrected={lookup.corrected} busy={busy} pinned={windowMode.pinned}
    copied={copied} error={error || speech.error || settings?.miniShortcutError || ''} input={input} t={t}
    onQuery={changeQuery} onSearch={translateNow} onCopy={() => void copyResult('entry')} onComposition={setComposing}
    onExpand={() => switchMini(false)} onPin={() => void api.pinMini(!windowMode.pinned).catch(e => setError(errorText(e)))}
    speech={<SpeechButton active={speech.active === 'word'} loading={speech.loading} t={t} onClick={() => { if (currentEntry) void speech.toggle('word', {
      text: currentEntry.word, direction: resultDictionary?.id === 'ecdict' || !resultDictionary ? (CN.test(currentEntry.word) ? 'zh' : 'en') : resultDictionary.languageCode,
    }); }} />} />;

  const translating = view === 'translate';
  const eyebrow = hanTranslate ? t('英文释义') : autoTranslated ? t('词典未收录 · 自动翻译') : translation?.direction === 'zh-en' ? t("英文译文") : t("整句翻译");
  const wordSpeech = (entry: Entry) => void speech.toggle('word', { text: entry.word, direction: CN.test(entry.word) ? 'zh' : 'en' });
  function hanDetail(entry: Entry, detailed: boolean) {
    const sections = hanDefinition(entry);
    return <>
      {sections.zhuyin && <div className="phonetic entry-zhuyin">{sections.zhuyin}</div>}
      {detailed && sections.english && <p className="han-english" data-testid="han-english"><span>{t('英文对应')}</span>{sections.english}</p>}
      <div className="definition-list han-definitions">{definitionLines(entry)}</div>
      {detailed && sections.examples.length > 0 && <div className="han-examples"><div className="section-caption">{t('例句')}</div>{sections.examples.map((example, index) => <p key={index}>{example}</p>)}</div>}
    </>;
  }

  return <div className="app-shell">
    <aside className="rail">
      <div className="brand-icon" title="BestDict"><img src={appIcon} alt="BestDict" /></div>
      <button className="rail-button active" title={t("词典")} aria-label={t("词典")} onClick={() => { setSettingsOpen(false); input.current?.focus(); }}><BookOpen size={21} /></button>
      <div className="rail-bottom"><span className="offline-dot" title={t("本地运行")} />
        <button className="rail-button" title={t("设置")} aria-label={t("设置")} onClick={() => openSettings()}><Settings2 size={20} /></button>
      </div>
    </aside>
    <main className="main-shell">
      <header className="titlebar">
        <div className="wordmark">Best<span>Dict</span></div>
        <div className="titlebar-actions"><span className="shortcut-pill"><Keyboard size={13} />{prettyShortcut(settings?.shortcut || 'Control+Shift+D')}</span>
          <button className="chrome-button" aria-label={t('迷你模式')} title={t('迷你模式') + ' · ' + prettyShortcut(settings?.miniShortcut || 'Alt+Shift+D')} onClick={() => switchMini(true)}><PanelTop size={18} /></button>
          {settings?.captureAvailable && <button className="chrome-button" aria-label={t('截图翻译')} title={t('截图翻译') + ' · ' + prettyShortcut(settings?.captureShortcut || 'Alt+Shift+S')} onClick={() => void api.startCapture().catch(e => setError(errorText(e)))}><ScanLine size={18} /></button>}
          <button className="chrome-button github-link" title={t("打开 GitHub 项目")} aria-label={t("打开 GitHub 项目")} onClick={() => void api.openSource('github').catch(e => setError(errorText(e)))}><Github size={19} aria-hidden="true" /><ArrowUpRight size={10} className="external-arrow" aria-hidden="true" /></button>
          <button className="chrome-button" aria-label={t("最小化")} onClick={() => { invalidate(); api?.minimize(); }}><Minus size={17} /></button>
          <button className="chrome-button close" aria-label={t("隐藏窗口")} onClick={() => { invalidate(); api?.hide(); }}><X size={17} /></button>
        </div>
      </header>
      <section className="workspace">
        <div className="search-row">
        <div className={`search-box ${translating || query.includes('\n') || query.length > 60 ? 'multiline' : ''}`}>
          <Search size={21} className="search-leading-icon" aria-hidden="true" />
          <textarea ref={input} aria-label={t("输入单词或句子")} placeholder={sentenceEnabled ? t("输入单词、词组，或粘贴一整句话…") : t("输入单词或词组，即时查词…")} value={query} maxLength={5000} rows={1}
            onChange={e => changeQuery(e.target.value)}
            onCompositionStart={() => { invalidate(); setComposing(true); }}
            onCompositionEnd={() => setComposing(false)} spellCheck={false} />
          <div className="search-actions">
            {query && <button className="icon-button clear-button" title={t("清空")} aria-label={t("清空")} onClick={() => setQueryAndFocus('')}><X size={16} /></button>}
          </div>
        </div>
        <div className="ai-button-group sentence-button-group"><button className="ai-trigger" aria-label={t(busy ? '取消翻译' : '翻译')} aria-keyshortcuts={mac ? 'Meta+Enter' : 'Control+Enter'} title={translateShortcut} disabled={!query.trim() || composing} onClick={() => busy ? cancelTranslation() : translateNow({ forceRefresh: true })}>
          {busy ? <LoaderCircle size={24} className="spin" /> : useHy ? <Sparkles size={24} /> : <ArrowLeftRight size={24} />}<span className="translate-button-label">{t(busy ? '取消翻译' : '翻译')}{!busy && <small className="translate-key-hint">{translateShortcut}</small>}</span>
        </button><ChoiceMenu className="sentence-engine-picker" label={t('句子翻译方案')} value={settings?.translationEngine || 'none'}
          disabled={!settings} align="end" onChange={value => void chooseEngine(value)} choices={[
            { value: 'none', label: t('选择翻译方案') },
            { value: 'argos', label: t('基础翻译') + (!catalog?.argos.ready ? ' · ' + t('下载') : '') },
            { value: 'hy', label: t('混元 AI') + (!catalog?.hy.ready ? ' · ' + t('下载') : '') },
            { value: 'downloads', label: t('管理模型…'), action: true },
          ]} /></div>
        </div>
        <div className="search-toolbar">
          <ChoiceMenu className="active-dictionary" icon={<BookOpen size={12} aria-hidden="true" />} label={t('选择当前词库')}
            value={settings?.dictionaryId || 'ecdict'} disabled={!settings || !catalog} onChange={value => void quickSettings({ dictionaryId: value })}
            choices={(catalog?.dictionaries || []).filter(item => item.installed).map(item => ({ value: item.id, label: t('{language}词库', { language: t(item.languageName) }) }))} />
          <label className="auto-dictionary" title={t("在已安装词库中自动匹配；关闭后只查当前词库。")}>{t("自动匹配词库")}<input type="checkbox" aria-label={t("自动匹配词库")} checked={settings?.autoDictionary ?? true} onChange={e => { void quickSettings({ autoDictionary: e.target.checked }); }} /></label>
          {translating && <div className="direction-picker"><ArrowLeftRight size={13} /><select aria-label={t("翻译方向")} value={direction} onChange={e => { invalidate(); setDirection(e.target.value as Direction); }}>
            {(['auto', 'en-zh', 'zh-en', ...(useHy ? ['es-zh', 'zh-es', 'ja-zh', 'zh-ja', 'ko-zh', 'zh-ko', 'fr-zh', 'zh-fr'] : [])]).map((value, index) => <option key={value} value={value}>{t(['自动识别语言', '英文 → 中文', '中文 → 英文', '西班牙语 → 中文', '中文 → 西班牙语', '日语 → 中文', '中文 → 日语', '韩语 → 中文', '中文 → 韩语', '法语 → 中文', '中文 → 法语'][index])}</option>)}
            </select><ChevronDown size={12} /></div>}
          {useHy && <div className="sentence-style"><span className="style-caption">{t('翻译风格')}</span><AIStylePicker settings={settings} onSaved={next => {
            const style = next.aiStyles.find(item => item.id === next.aiStyleId);
            if (style?.id !== activeStyle?.id || style?.prompt !== activeStyle?.prompt) { invalidate(true); nextOptions.current = { forceRefresh: true }; }
            savedSettings(next);
          }} /></div>}
        </div>
        {settings && !settings.translationNoticeDismissed && <div className="translation-engine-notice" data-testid="translation-engine-notice">
          <button className={`translation-engine-status ${sentenceEnabled ? 'enabled' : ''}`} data-testid="translation-engine-status" onClick={() => openSettings('engines')}><ArrowLeftRight size={13} /><span>{t('句子翻译方案')}：{sentenceEnabled ? t(engineName) : t('未开启')}</span><span>{sentenceEnabled ? t('已启用') : t('设置')}<ChevronDown size={12} /></span></button>
          <button className="translation-notice-close" aria-label={t('关闭翻译状态提示')} title={t('关闭翻译状态提示')} onClick={() => void dismissTranslationNotice()}><X size={14} /></button>
        </div>}
        {(error || status?.error || status?.shortcutError) && <div className="error-banner" role="alert">{t(error || status?.error || status?.shortcutError || '')}</div>}
        {speech.error && <div className="error-banner" role="alert">{t(speech.error)}</div>}
        <div className="results-stack">
        <section className={`result-area ${!query.trim() ? 'empty-area' : ''}`} aria-live="polite" aria-busy={busy}>
          {!query.trim() ? <div className="welcome">
            <div className="welcome-art"><img src={appIcon} alt="" /></div>
            <p>{t("输入单词或词组开始查询。")}<br />{!sentenceEnabled && t("整句翻译可在设置中开启。")}</p>
            <div className="example-words" data-testid="home-recommendations">{recommendations.map((word, index) => <button key={word} lang={index < 2 ? 'en' : 'zh-CN'} onClick={() => exploreRecommendation(word)}>{word}<ArrowRight size={12} /></button>)}</div>
            <button className="sentence-example" onClick={() => { if (!sentenceEnabled) { openSettings('engines'); return; } setQueryAndFocus('The best way to predict the future is to create it.'); }}>{sentenceEnabled ? t("试试整句翻译") : t("按需开启整句翻译")}<ArrowRight size={13} /></button>
          </div> : translating ? <div className="translation-panel">
            <div className="panel-heading"><span className="eyebrow" data-testid="translation-eyebrow">{eyebrow}</span><span className="source-label"><Globe2 size={12} />{!sentenceEnabled ? t("按需启用") : engineName}</span></div>
            {!sentenceEnabled ? <div className="no-results" data-testid="translation-disabled"><ArrowLeftRight size={25} /><h3>{t('句子翻译尚未开启')}</h3><button className="secondary-button" onClick={() => openSettings('resources')}>{t('选择或下载翻译模型')}<ArrowRight size={14} /></button></div> : <>
              <div className="translation-source"><span className="translation-caption">{t('原文')}</span><p data-testid="translation-source">{query}</p></div>
              {busy && !partial && !translation && <div className="loading-state"><LoaderCircle size={23} className="spin" /><span>{t('正在翻译…')}</span></div>}
              {busy && !partial && translation && <div className="ai-loading"><LoaderCircle size={23} className="spin" /><span>{t('正在翻译…')}</span></div>}
              {partial && !translation && <p className="translation-text streaming" data-testid="translation-stream" aria-live="polite">{partial}<span className="stream-caret" aria-hidden="true" /></p>}
              {translation && <>
                <p className="translation-text" data-testid="translation-result">{translation.text}</p>
                <div className="translation-meta"><span>{translation.engine}{useHy ? ' · ' + t(translation.styleName || '基本') : ''}{translation.polished ? ' · ' + t('已润色') : ''}{translation.cached ? t(' · 已缓存') : ''}</span><div className="result-actions"><SpeechButton active={speech.active === 'translation'} loading={speech.loading} t={t} onClick={() => void speech.toggle('translation', translation)} /><button className="copy-button" onClick={() => void copyResult('translation')}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? t('已复制') : t('复制译文')}</button><button className="secondary-button" disabled={busy} onClick={() => translateNow({ forceRefresh: true })}>{t('重新翻译')}</button></div></div>
                {useHy && <details className="translation-more"><summary>{t('润色译文')}</summary><div className="ai-polish"><label htmlFor="polish-prompt">{t('自定义润色提示词')}</label><input type="text" id="polish-prompt" value={polishPrompt} maxLength={1000} placeholder={t('例如：更像日常聊天，简短一点，保留关键细节。')} onChange={e => setPolishPrompt(e.target.value)} /><button className="secondary-button" disabled={busy || !polishPrompt.trim()} onClick={() => translateNow({ polishPrompt: polishPrompt.trim(), forceRefresh: true })}>{t('润色并刷新')}</button></div></details>}
              </>}
              {notice && <p className="quality-note" role="status">{t(notice)}</p>}
              {!translation && !busy && !resolving && !notice && !error && <div className="no-results"><ArrowLeftRight size={25} /><h3>{t('准备翻译')}</h3><p>{t('继续输入，或按 {shortcut} 立即翻译。', { shortcut: translateShortcut })}</p></div>}
            </>}
            {hanTranslate && currentEntry && <section className="han-card" data-testid="han-dictionary">
              <div className="han-card-heading"><span className="eyebrow">{t('中文词典')}</span>
                <button className="han-toggle" data-testid="han-expand" aria-expanded={zhExpanded} onClick={() => setZhExpanded(value => !value)}>{t(zhExpanded ? '收起详情' : '展开详情')}<ChevronDown size={14} className={zhExpanded ? 'rotated' : ''} /></button></div>
              <div className="entry-word-row"><h3 className="han-word">{currentEntry.word}</h3><SpeechButton active={speech.active === 'word'} loading={speech.loading} t={t} onClick={() => wordSpeech(currentEntry)} /></div>
              {hanDetail(currentEntry, zhExpanded)}
              {zhExpanded && <button className="entry-source source-link" onClick={() => void api.openSource(HAN_DICTIONARY).catch(e => setError(errorText(e)))}>{t("词库来源 ·")} {t(resultDictionary?.source || 'Wiktionary · 中文版 / Kaikki')}</button>}
            </section>}

          </div> : <>
            <aside className="candidates"><div className="candidate-heading">{lookup.corrected ? t("相近拼写") : t("推荐词条")}<span>{lookup.entries.length ? t('{count} 条', { count: lookup.entries.length }) : ''}</span></div>
              <div className="candidate-list" role="listbox" aria-label={t("推荐词条")}>{lookup.entries.map((entry, index) => <button id={`candidate-${index}`} key={`${entry.dictionaryId}-${entry.id}`} role="option" aria-selected={index === selected} className={`candidate ${index === selected ? 'chosen' : ''}`} onClick={() => { setSelected(index); setExpanded(false); setZhExpanded(false); input.current?.focus(); }}>
                <strong>{entry.word}{settings?.autoDictionary && <small className="candidate-language">{t(catalog?.dictionaries.find(item => item.id === entry.dictionaryId)?.languageName || '英语')}</small>}</strong><span>{entry.translation.split('\n')[0]}</span>{index === selected && <ArrowRight size={13} className="candidate-arrow" />}</button>)}</div>
              <div className="candidate-hint"><ArrowDown size={12} />{t("上下选择")}</div>
            </aside>
            <article className="entry-panel" key={`${currentEntry?.dictionaryId}-${currentEntry?.id}`}>
              {currentEntry && isHanEntry ? <>
                <div className="panel-heading"><span className="eyebrow">{t('汉语词典')}</span><button className="icon-button" title={t("复制释义")} aria-label={t("复制释义")} onClick={() => void copyResult('han')}>{copied ? <Check size={16} /> : <Copy size={16} />}</button></div>
                <div className="entry-word-row"><h2 className="entry-word" data-testid="entry-word">{currentEntry.word}</h2><SpeechButton active={speech.active === 'word'} loading={speech.loading} t={t} onClick={() => wordSpeech(currentEntry)} /></div>
                {currentEntry.phonetic && <div className="phonetic">{currentEntry.phonetic}</div>}
                {hanDetail(currentEntry, true)}
                <button className="entry-source source-link" onClick={() => void api.openSource(HAN_DICTIONARY).catch(e => setError(errorText(e)))}>{t("词库来源 ·")} {t(resultDictionary?.source || 'Wiktionary · 中文版 / Kaikki')}</button>
              </> : currentEntry ? <>
                <div className="panel-heading"><span className="eyebrow">{resultDictionary?.id !== 'ecdict' ? t(resultDictionary?.name || '中文释义') : CN.test(query) ? t("汉英词条") : t("英汉词条")}</span><button className="icon-button" title={t("复制释义")} aria-label={t("复制释义")} onClick={() => void copyResult('entry')}>{copied ? <Check size={16} /> : <Copy size={16} />}</button></div>
                <div className="entry-word-row"><h2 className="entry-word" data-testid="entry-word">{currentEntry.word}</h2><SpeechButton active={speech.active === 'word'} loading={speech.loading} t={t} onClick={() => void speech.toggle('word', {
                  text: currentEntry.word,
                  direction: resultDictionary?.id === 'ecdict' || !resultDictionary ? (CN.test(currentEntry.word) ? 'zh' : 'en') : resultDictionary.languageCode,
                })} /></div>
                {currentEntry.phonetic && <div className="phonetic">/{currentEntry.phonetic.replace(/^\/+|\/+$/g, '')}/</div>}
                <div className="entry-tags">{currentEntry.tags.split(' ').filter(tag => tagNames[tag]).slice(0, 4).map(tag => <span key={tag}>{t(tagNames[tag])}</span>)}</div>
                <div className="definition-list">{definitionLines(currentEntry)}</div>
                {currentEntry.exchange && <div className="word-forms"><div className="section-caption">{t("词形变化")}</div><div className="forms-grid">{currentEntry.exchange.split('/').map(item => {
                  const [type, word] = item.split(':');
                  return exchangeNames[type] && word ? <button key={type} onClick={() => setQueryAndFocus(word)}><span>{t(exchangeNames[type])}</span>{word}</button> : null;
                })}</div></div>}
                {currentEntry.definition && <div className="english-definition"><button onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{t("英文释义")}<ChevronDown size={14} className={expanded ? 'rotated' : ''} /></button>{expanded && <p>{currentEntry.definition}</p>}</div>}
                <button className="entry-source source-link" onClick={() => void api.openSource(resultDictionary?.id || 'ecdict').catch(e => setError(errorText(e)))}>{t("词库来源 ·")} {t(resultDictionary?.source || 'ECDICT')}</button>
              </> : <div className="no-results"><Search size={26} /><h3>{t("暂未找到这个词条")}</h3><p>{sentenceEnabled ? t('试试其他拼写，或按 {shortcut} 翻译。', { shortcut: translateShortcut }) : t("试试其他拼写，或切换到翻译。")}</p><button className="secondary-button" onClick={() => translateNow()}>{t("翻译这段内容")}<ArrowRight size={14} /></button></div>}
            </article>
          </>}
        </section>

        </div>
      </section>
      <footer className="statusbar"><span><i className={status?.dictionaryCount && (!sentenceEnabled || status.modelReady) ? 'ready' : ''} />{status?.dictionaryCount && (!sentenceEnabled || status.modelReady) ? t("离线资源已就绪") : status ? t("本地资源尚未就绪") : t("正在检查本地资源")}<span className="footer-divider">·</span>{status?.dictionaryCount ? t('{count} 词条', { count: status.dictionaryCount.toLocaleString(settings?.locale) }) : 'ECDICT'}<span className="footer-divider">·</span>{!sentenceEnabled ? t("仅查词") : t(engineName)}</span><span>{t("Esc 隐藏")}</span></footer>
    </main>
    {settingsOpen && settings && <SettingsDialog settings={settings} status={status} catalog={catalog} initialTab={settingsTab} onClose={() => { setSettingsOpen(false); input.current?.focus(); }} onSaved={savedSettings} onRefresh={refreshResources} />}
  </div>;
}
