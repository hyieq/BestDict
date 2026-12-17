const { test } = require('node:test');
const assert = require('node:assert/strict');
const { defaultStyles, validateStyles, buildPrompt, translationOptions } = require('../electron/ai-options.cjs');
const { HyTranslator } = require('../electron/hy.cjs');

test('style presets reject malformed, duplicate and oversized settings', () => {
  assert.deepEqual(validateStyles(defaultStyles), defaultStyles);
  for (const value of [[], [defaultStyles[0], defaultStyles[0]], [{ id: 'x', name: '', prompt: 'hi' }], [{ id: 'x', name: 'x', prompt: 'x'.repeat(1001) }]]) {
    assert.throws(() => validateStyles(value));
  }
  assert.throws(() => translationOptions({ polishPrompt: 42 }));
  assert.throws(() => translationOptions({ previousText: 'x'.repeat(20001) }));
});

test('polishing includes original, previous translation and user instruction', () => {
  const prompt = buildPrompt('source', '英语', { stylePrompt: 'formal', polishPrompt: 'shorter', previousText: 'previous' });
  for (const text of ['英语', 'source', 'formal', 'shorter', 'previous', '不得改变原意']) assert.ok(prompt.includes(text));
  assert.ok(!buildPrompt('source', '英语', { previousText: 'stale-result' }).includes('stale-result'));
});

test('AI cache separates styles, edited prompts, polishing and previous results', async () => {
  const hy = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => true });
  hy.start = async () => {};
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: `译文-${++calls}` } }] }) });
  try {
    const translate = options => hy.translate('source', 'en-zh', 'en', options);
    const first = await translate({ stylePrompt: 'formal' });
    assert.equal((await translate({ stylePrompt: 'formal' })).cached, true);
    assert.notEqual((await translate({ stylePrompt: 'casual' })).text, first.text);
    await translate({ stylePrompt: 'formal', polishPrompt: 'shorter', previousText: 'a' });
    await translate({ stylePrompt: 'formal', polishPrompt: 'shorter', previousText: 'b' });
    assert.equal(calls, 6);
    assert.equal((await translate({ stylePrompt: 'formal', forceRefresh: true })).cached, false);
    assert.equal(calls, 8);
  } finally { global.fetch = originalFetch; hy.stop(); }
});


test('a rewrite cannot replace an English translation with Chinese or cache a failed rewrite', async () => {
  const hy = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => true });
  hy.start = async () => {};
  const original = global.fetch, outputs = ['Nothing can stop my longing for freedom.', '没有任何因素能够阻碍我对自由的渴望', 'Nothing can stop my longing for freedom.', 'My yearning for freedom is unstoppable.'];
  let calls = 0;
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: outputs[calls++] } }] }) });
  try {
    const options = { stylePrompt: defaultStyles[1].prompt };
    const result = await hy.translate('没有什么能够阻挡，我对自由的向往', 'auto', 'en', options);
    assert.match(result.text, /freedom/); assert.equal(result.styleApplied, false); assert.match(result.notice, /已保留/);
    assert.equal(hy.cache.size, 0);
    const retry = await hy.translate('没有什么能够阻挡，我对自由的向往', 'zh-en', 'en', options);
    assert.equal(retry.styleApplied, true); assert.equal(retry.cached, false); assert.match(retry.text, /yearning/);
    assert.equal((await hy.translate('没有什么能够阻挡，我对自由的向往', 'auto', 'en', options)).cached, true);
    assert.equal(calls, 4);
  } finally { global.fetch = original; hy.stop(); }
});

test('wrong-language initial output retries once and never enters cache if it remains wrong', async () => {
  const hy = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => true }); hy.start = async () => {};
  const original = global.fetch; let calls = 0;
  global.fetch = async () => ({ ok: true, json: async () => { calls++; return { choices: [{ message: { content: '这仍然是中文。' } }] }; } });
  try {
    await assert.rejects(hy.translate('我对自由的向往', 'zh-en', 'en'), /目标语言/);
    assert.equal(calls, 2); assert.equal(hy.cache.size, 0);
  } finally { global.fetch = original; hy.stop(); }
});

test('polish fallback preserves a valid target-language reference and rejects a wrong-language reference', async () => {
  const hy = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => true }); hy.start = async () => {};
  const original = global.fetch; const outputs = ['这是错误语言。', 'I long for freedom.', 'My longing is for freedom.']; let calls = 0;
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: outputs[calls++] } }] }) });
  try {
    const result = await hy.translate('我对自由的向往', 'zh-en', 'en', { polishPrompt: '正式一些', previousText: 'I long for freedom.' });
    assert.equal(result.text, 'I long for freedom.'); assert.equal(result.styleApplied, false);
    const repaired = await hy.translate('我对自由的向往', 'zh-en', 'en', { polishPrompt: '正式一些', previousText: '这不是英文。' });
    assert.match(repaired.text, /freedom/); assert.equal(calls, 3);
  } finally { global.fetch = original; hy.stop(); }
});

test('target-language guard permits quotations, proper names, numbers and Japanese Han characters', () => {
  const { matchesTargetLanguage, buildRewritePrompt } = require('../electron/ai-options.cjs');
  assert.equal(matchesTargetLanguage('没有任何因素能够阻碍我对自由的渴望', 'en'), false);
  for (const value of ['2026-10-15', 'OpenAI', 'The word “自由” means freedom.', 'Beijing (北京) is the capital of China.']) assert.equal(matchesTargetLanguage(value, 'en'), true);
  assert.equal(matchesTargetLanguage('世界', 'ja'), true);
  assert.equal(matchesTargetLanguage('OpenAI', 'zh'), true);
  const prompt = buildRewritePrompt('我对自由的向往', '英语', 'My longing for freedom.', { stylePrompt: defaultStyles[1].prompt });
  assert.match(prompt, /output language MUST remain English/i); assert.match(prompt, /formal/);
});

// A stream response delivers the text once per chunk; the final value must equal
// the concatenated deltas regardless of how the network splits the SSE frames.
function streamResponse(events, { splitAt = [] } = {}) {
  const payload = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n';
  const pieces = [];
  let rest = payload;
  for (const size of splitAt) { pieces.push(rest.slice(0, size)); rest = rest.slice(size); }
  pieces.push(rest);
  let index = 0;
  return {
    ok: true,
    body: {
      getReader: () => ({
        read: async () => index < pieces.length
          ? { done: false, value: new TextEncoder().encode(pieces[index++]) }
          : { done: true, value: undefined },
        cancel: async () => {},
      }),
    },
  };
}

test('streamed deltas accumulate into the final translation and report growing previews', async () => {
  const hy = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => true });
  hy.start = async () => {};
  const original = global.fetch;
  const events = [
    { choices: [{ delta: { content: 'Nothing ' } }] },
    { choices: [{ delta: { content: 'can stop ' } }] },
    { choices: [{ delta: { content: 'my longing for freedom.' }, finish_reason: 'stop' }] },
  ];
  global.fetch = async () => streamResponse(events, { splitAt: [7, 19, 11] });
  try {
    const previews = [];
    const result = await hy.translate('我对自由的向往', 'zh-en', 'en', { onPartial: text => previews.push(text) });
    assert.equal(result.text, 'Nothing can stop my longing for freedom.');
    assert.deepEqual(previews, ['Nothing ', 'Nothing can stop ', 'Nothing can stop my longing for freedom.']);
    assert.equal(result.cached, false);
  } finally { global.fetch = original; hy.stop(); }
});

test('a rejected preview is cleared before the corrective retry and truncation still fails', async () => {
  const hy = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => true });
  hy.start = async () => {};
  const original = global.fetch;
  let calls = 0;
  global.fetch = async () => (++calls === 1
    ? streamResponse([{ choices: [{ delta: { content: '这仍然是中文。' }, finish_reason: 'stop' }] }])
    : streamResponse([{ choices: [{ delta: { content: 'I long for freedom.' }, finish_reason: 'stop' }] }]));
  try {
    const previews = [];
    const result = await hy.translate('我对自由的向往', 'zh-en', 'en', { onPartial: text => previews.push(text) });
    assert.equal(result.text, 'I long for freedom.');
    // The wrong-language preview must be explicitly dropped, not left on screen.
    assert.ok(previews.includes(''), 'a rejected preview must be cleared');
    assert.equal(previews.at(-1), 'I long for freedom.');
  } finally { global.fetch = original; hy.stop(); }

  const truncating = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => true });
  truncating.start = async () => {};
  global.fetch = async () => streamResponse([{ choices: [{ delta: { content: 'partial' }, finish_reason: 'length' }] }]);
  try {
    await assert.rejects(truncating.translate('hello', 'en-zh', 'en', { onPartial: () => {} }), /分段翻译/);
  } finally { global.fetch = original; truncating.stop(); }
});

test('a cancelled stream stops delivering previews and never caches the result', async () => {
  const hy = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => true });
  hy.start = async () => {};
  const original = global.fetch;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  global.fetch = async () => ({
    ok: true,
    body: {
      getReader: () => ({
        read: async () => {
          await gate;
          return { done: false, value: new TextEncoder().encode('data: {"choices":[{"delta":{"content":"继续输出"}}]}\n\n') };
        },
        cancel: async () => {},
      }),
    },
  });
  try {
    const pending = hy.translate('hello world', 'en-zh', 'en', { onPartial: () => {} });
    hy.cancel();
    release();
    await assert.rejects(pending, /取消/);
    assert.equal(hy.cache.size, 0);
  } finally { global.fetch = original; hy.stop(); }
});

test('streaming is opt-in: a cached or non-streaming call still resolves the same text', async () => {
  const hy = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => true });
  hy.start = async () => {};
  const original = global.fetch;
  let calls = 0;
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: `译文-${++calls}` } }] }) });
  try {
    const first = await hy.translate('source', 'en-zh', 'en', {});
    assert.equal(first.text, '译文-1');
    // onPartial must not participate in the cache key, so this is still a hit.
    const second = await hy.translate('source', 'en-zh', 'en', { onPartial: () => {} });
    assert.equal(second.cached, true);
    assert.equal(second.text, '译文-1');
    assert.equal(calls, 1);
  } finally { global.fetch = original; hy.stop(); }
});
