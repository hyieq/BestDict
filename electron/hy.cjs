const { buildPrompt, buildRewritePrompt, translationOptions, defaultStyles, matchesTargetLanguage } = require('./ai-options.cjs');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { randomBytes } = require('node:crypto');

const targetNames = { zh: '中文', en: '英语', es: '西班牙语', ja: '日语', ko: '韩语', fr: '法语' };
function translationDirection(text, direction, sourceHint = 'en') {
  if (direction !== 'auto') {
    const [source, target] = direction.split('-');
    if (!targetNames[source] || !targetNames[target]) throw new Error('不支持的翻译方向。');
    return { direction, target, targetName: targetNames[target] };
  }
  const hasKana = /[\u3040-\u30ff]/.test(text);
  const hasHangul = /[\uac00-\ud7af]/.test(text);
  const hasHan = /[\u3400-\u9fff]/.test(text);
  const source = hasHangul ? 'ko' : hasKana ? 'ja' : sourceHint === 'ja' && hasHan ? 'ja' : hasHan ? 'zh' : sourceHint;
  const target = source === 'zh' ? 'en' : 'zh';
  return { direction: `${source}-${target}`, target, targetName: targetNames[target] };
}

class HyTranslator {
  constructor({ executable, modelFile, isReady, idleTimeout = 180_000 }) {
    this.executable = executable;
    this.modelFile = modelFile;
    this.isReady = isReady;
    this.idleTimeout = idleTimeout;
    this.process = null;
    this.starting = null;
    this.controller = null;
    this.generation = 0;
    this.idleTimer = null;
    this.cache = new Map();
    this.classifying = null;
    this.classifyController = new AbortController();
  }

  async start() {
    if (this.starting) return this.starting;
    if (this.process) return;
    if (!this.isReady()) throw new Error('请先在设置 → 模型与词库中下载或导入 Hy-MT3。');
    const generation = ++this.generation;
    this.starting = this.boot(generation).finally(() => { if (generation === this.generation) this.starting = null; });
    return this.starting;
  }

  async boot(generation) {
    const port = await new Promise((resolve, reject) => {
      const socket = createServer();
      socket.on('error', reject);
      socket.listen(0, '127.0.0.1', () => { const port = socket.address().port; socket.close(() => resolve(port)); });
    });
    if (generation !== this.generation) throw new Error('请求已取消');
    this.url = `http://127.0.0.1:${port}`;
    this.key = randomBytes(24).toString('hex');
    let diagnostics = '';
    let failed = null;
    const child = spawn(this.executable, ['--model', this.modelFile(), '--host', '127.0.0.1', '--port', String(port),
      '--api-key', this.key, '--ctx-size', '8192', '--threads', '6', '--threads-batch', '8', '--parallel', '1',
      '--n-gpu-layers', '0', '--no-webui', '--log-disable'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    this.process = child;
    child.stderr.on('data', data => { diagnostics = (diagnostics + data).slice(-1500); });
    child.on('error', error => { failed = error; });
    child.on('exit', code => { failed = new Error(`本地模型服务退出 (${code})。${diagnostics}`); if (this.process === child) this.process = null; });
    const started = Date.now();
    try {
      while (Date.now() - started < 120_000) {
        if (failed) throw failed;
        if (generation !== this.generation) throw new Error('请求已取消');
        try {
          const health = await fetch(this.url + '/health', { headers: { Authorization: `Bearer ${this.key}` }, signal: AbortSignal.timeout(1500) });
          if (health.ok) return;
        } catch {}
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      throw new Error('Hy-MT3 加载超时，请检查模型和可用内存。');
    } catch (error) { if (this.process === child) this.stop(); throw error; }
  }

  async translate(text, direction, hint, options = {}) {
    this.cancel();
    clearTimeout(this.idleTimer);
    const controller = new AbortController();
    this.controller = controller;
    const route = translationDirection(text, direction, hint);
    const { forceRefresh, ...normalized } = translationOptions(options);
    // Streamed previews are a UI affordance only and never enter the cache key.
    const onPartial = typeof options?.onPartial === 'function' ? options.onPartial : null;
    const key = JSON.stringify([text, route.direction, normalized]);
    try {
      if (!forceRefresh && this.cache.has(key)) return { ...this.cache.get(key), direction: route.direction, targetLanguage: route.targetName, cached: true, engine: 'Hy-MT3' };
      await this.start();
      if (controller.signal.aborted) throw new Error('请求已取消');
      // Partial output is a preview only. Callers must not treat it as the final
      // translation until this promise resolves with the validated text.
      const generate = async (content, onPartial) => {
      const response = await fetch(this.url + '/v1/chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}` },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(180_000)]),
        body: JSON.stringify({ model: 'hy-mt3', messages: [{ role: 'user',
          content }],
          temperature: 0.7, top_p: 0.6, top_k: 20, repeat_penalty: 1.05, max_tokens: 4096, stream: !!onPartial, seed: 42 }),
      });
      if (!response.ok) throw new Error(`本地翻译服务返回 ${response.status}，请缩短文本后重试。`);
      if (!onPartial) {
        const data = await response.json();
        const choice = data.choices?.[0];
        if (choice?.finish_reason === 'length') throw new Error('译文超出模型输出长度，请分段翻译。');
        const translated = choice?.message?.content?.trim();
        if (!translated) throw new Error('模型未返回译文，请重试。');
        if (controller.signal.aborted) throw new Error('请求已取消');
        return translated;
      }
      if (!response.body) throw new Error('本地翻译服务未返回流式响应。');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '', collected = '', truncated = false;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let boundary;
          // Server-sent events are separated by a blank line; keep any partial tail.
          while ((boundary = buffer.indexOf('\n\n')) !== -1) {
            const event = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            for (const line of event.split('\n')) {
              if (!line.startsWith('data:')) continue;
              const payload = line.slice(5).trim();
              if (!payload || payload === '[DONE]') continue;
              let chunk;
              try { chunk = JSON.parse(payload); } catch { continue; }
              const choice = chunk.choices?.[0];
              if (choice?.finish_reason === 'length') truncated = true;
              const piece = choice?.delta?.content;
              if (typeof piece === 'string' && piece) {
                collected += piece;
                if (controller.signal.aborted) throw new Error('请求已取消');
                onPartial(collected);
              }
            }
          }
        }
      } finally { reader.cancel().catch(() => {}); }
      if (controller.signal.aborted) throw new Error('请求已取消');
      if (truncated) throw new Error('译文超出模型输出长度，请分段翻译。');
      const translated = collected.trim();
      if (!translated) throw new Error('模型未返回译文，请重试。');
      return translated;
      };
      const valid = output => matchesTargetLanguage(output, route.target);
      const basicTranslation = async () => {
        let output = await generate(buildPrompt(text, route.targetName, {}), onPartial);
        if (!valid(output)) {
          // The preview was rejected, so drop it before the corrective retry.
          onPartial?.('');
          output = await generate(`Translate the following text into ${targetNames[route.target]} only. Do not copy or paraphrase it in its original language. Output only the translation.\n${text}\nOutput language: ${targetNames[route.target]}`, onPartial);
        }
        if (!valid(output)) throw new Error('模型未返回目标语言的译文，请重新翻译。');
        return output;
      };
      let translated, notice = '', styleApplied = true;
      const rewrite = normalized.polishPrompt || (normalized.stylePrompt && normalized.stylePrompt !== defaultStyles[0].prompt);
      const base = normalized.polishPrompt && normalized.previousText && valid(normalized.previousText) ? normalized.previousText : await basicTranslation();
      translated = base;
      if (rewrite) {
        const rewritten = await generate(buildRewritePrompt(text, route.targetName, base, normalized));
        if (valid(rewritten)) translated = rewritten;
        else { notice = '风格或润色结果语言有误，已保留原目标语言译文。'; styleApplied = false; }
      }
      // Failed rewrites are not cached, so retrying can recover rather than replaying a bad result.
      if (styleApplied) {
        this.cache.set(key, { text: translated, styleApplied });
        if (this.cache.size > 128) this.cache.delete(this.cache.keys().next().value);
      }
      return { text: translated, direction: route.direction, targetLanguage: route.targetName, cached: false, engine: 'Hy-MT3', styleApplied, notice };

    } finally {
      if (this.controller === controller) {
        this.controller = null;
        this.scheduleIdle();
      }
    }
  }

  // A warm model process costs far less than reloading the 1.3 GB weights, so a
  // follow-up query within a few minutes reuses it. Classification runs share
  // the same countdown and never abort an in-flight translation.
  scheduleIdle() {
    clearTimeout(this.idleTimer);
    if (this.classifying || this.controller) return;
    this.idleTimer = setTimeout(() => this.stop(), this.idleTimeout);
    this.idleTimer.unref();
  }

  // Hybrid intent routing: only called when deterministic rules and dictionary
  // hits are inconclusive. The answer is a single letter, so the request is
  // short and does not touch this.controller or the translation cache.
  async classify(text) {
    if (!this.isReady()) return null;
    // A newer query supersedes an unanswered older one, so the newest text
    // always gets a fresh answer instead of joining a stale request.
    clearTimeout(this.idleTimer);
    this.classifyController?.abort();
    const controller = new AbortController();
    this.classifyController = controller;
    const run = (async () => {
      // Classification may load the model; the renderer races it against a
      // short budget so a cold start never blocks the result panel.
      await this.start();
      if (controller.signal.aborted) throw new Error('请求已取消');
      // Few-shot examples keep the one-letter answer stable: idioms and fixed
      // phrases are words even when a dictionary lacks them; clauses, requests
      // and greetings to someone read as sentences.
      const prompt = '判断用户输入是「词语」还是「句子」。\n' +
        '词语（W）：单词、成语、专有名词、固定搭配、短语，即使词典可能未收录。\n' +
        '句子（S）：有主语和谓语的完整句子、问句、请求、呼唤或一段话。\n' +
        '只回答一个字母 W 或 S，不要解释。\n\n' +
        '输入：恰到好处\n回答：W\n\n' +
        '输入：随心所欲\n回答：W\n\n' +
        '输入：in fact\n回答：W\n\n' +
        '输入：take care of\n回答：W\n\n' +
        '输入：请周五前发我报告\n回答：S\n\n' +
        '输入：今天的会议改到下午三点\n回答：S\n\n' +
        '输入：' + text + '\n回答：';
      const response = await fetch(this.url + '/v1/chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}` },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
        body: JSON.stringify({ model: 'hy-mt3', messages: [{ role: 'user', content: prompt }],
          temperature: 0, top_p: 1, top_k: 1, max_tokens: 4, stream: false }),
      });
      if (!response.ok) throw new Error(`本地翻译服务返回 ${response.status}。`);
      const data = await response.json();
      const answer = String(data.choices?.[0]?.message?.content || '').trim().toUpperCase();
      const match = answer.match(/^[WS]/)?.[0] || answer.match(/\b([WS])\b/)?.[1];
      return match === 'W' ? 'word' : match === 'S' ? 'sentence' : null;
    })().catch(() => null).finally(() => {
      if (this.classifying === run) {
        this.classifying = null;
        this.scheduleIdle();
      }
    });
    this.classifying = run;
    return run;
  }

  cancelClassification() { this.classifyController?.abort(); }

  cancel() { this.controller?.abort(); }
  stop() {
    this.cancelClassification();
    this.cancel();
    clearTimeout(this.idleTimer);
    this.generation++;
    this.process?.kill();
    this.process = null;
    this.starting = null;
  }
}

module.exports = { HyTranslator, translationDirection };
