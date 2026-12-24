const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { HyTranslator, translationDirection } = require('../electron/hy.cjs');

test('HY translation directions respect explicit targets and distinguish Japanese, Korean and Chinese', () => {
  assert.equal(translationDirection('你好', 'auto').direction, 'zh-en');
  assert.equal(translationDirection('こんにちは', 'auto').direction, 'ja-zh');
  assert.equal(translationDirection('사랑', 'auto').direction, 'ko-zh');
  assert.equal(translationDirection('猫', 'auto', 'ja').direction, 'ja-zh');
  assert.equal(translationDirection('Bonjour', 'fr-zh').targetName, '中文');
  assert.equal(translationDirection('你好', 'zh-es').targetName, '西班牙语');
  assert.throws(() => translationDirection('hi', 'invalid-language'), /不支持/);
});

test('uninstalled HY model gives an actionable error without starting a process', async () => {
  const hy = new HyTranslator({ executable: '', modelFile: () => '', isReady: () => false });
  await assert.rejects(hy.translate('Hello', 'en-zh', 'en'), /下载或导入/);
  assert.equal(hy.process, null);
  hy.stop();
});

const model = path.resolve(process.env.BESTDICT_TEST_HY_MODEL || '.cache/validation-library/hy-mt3/Hy-MT3-1.8B-Q4_K_M.gguf');
test('real MT2 styles and polishing preserve the report deadline', { skip: process.env.BESTDICT_REAL_ASSETS !== '1' || !fs.existsSync(model), timeout: 120000 }, async () => {
  const { defaultStyles } = require('../electron/ai-options.cjs');
  const hy = new HyTranslator({ executable: path.resolve('runtime/llama/llama-server.exe'), modelFile: () => model, isReady: () => true });
  const text = 'Please send me the report before Friday. We need it for the meeting.';
  try {
    let previous;
    const outputs = [];
    for (const style of defaultStyles) {
      previous = await hy.translate(text, 'en-zh', 'en', { styleName: style.name, stylePrompt: style.prompt });
      outputs.push(previous.text);
      assert.match(previous.text, /报告/);
      assert.match(previous.text, /周五|星期五/);
      assert.match(previous.text, /会议|开会/);
      console.log(JSON.stringify({ style: style.name, result: previous.text }));
    }
    assert.notEqual(outputs[1], outputs[2], 'Professional and conversational styles should differ on this sample.');
    const polished = await hy.translate(text, 'en-zh', 'en', { polishPrompt: '像同事聊天一样简洁自然，保留截止时间和用途。', previousText: previous.text });
    assert.match(polished.text, /周五|星期五/);
    assert.match(polished.text, /报告/);
    console.log(JSON.stringify({ polished: polished.text }));
  } finally { hy.stop(); }
});
test('real HY CPU inference, multilingual translation and caching', { skip: process.env.BESTDICT_REAL_ASSETS !== '1' || !fs.existsSync(model), timeout: 120000 }, async () => {
  const hy = new HyTranslator({ executable: path.resolve('runtime/llama/llama-server.exe'), modelFile: () => model, isReady: () => true });
  try {
    const english = await hy.translate('Please send me the report before Friday.', 'en-zh', 'en');
    assert.match(english.text, /报告/);
    assert.match(english.text, /周五|星期五/);
    for (const [text, direction] of [['Hola, ¿cómo estás?', 'es-zh'], ['こんにちは。今日はいい天気ですね。', 'ja-zh'], ['안녕하세요. 오늘 날씨가 좋네요.', 'ko-zh'], ['Bonjour, comment allez-vous ?', 'fr-zh']]) {
      const output = await hy.translate(text, direction, 'en');
      assert.match(output.text, /[\u3400-\u9fff]/);
      assert.ok(!output.text.includes('▁'));
      console.log(JSON.stringify({ direction, text: output.text }));
    }
    const backward = await hy.translate('我想做一个简单好用的词典软件。', 'zh-en', 'zh');
    assert.match(backward.text.toLowerCase(), /dictionary/);
    const cached = await hy.translate('我想做一个简单好用的词典软件。', 'zh-en', 'zh');
    assert.equal(cached.cached, true);
  } finally { hy.stop(); }
});


test('real MT2 keeps the requested language for every preset, auto/explicit routing and Chinese polish instructions', { skip: process.env.BESTDICT_REAL_TRANSLATION !== '1' || !fs.existsSync(model), timeout: 120000 }, async () => {
  const { defaultStyles } = require('../electron/ai-options.cjs');
  const hy = new HyTranslator({ executable: path.resolve('runtime/llama/llama-server.exe'), modelFile: () => model, isReady: () => true });
  try {
    const chinese = '没有什么能够阻挡，我对自由的向往';
    for (const style of defaultStyles) {
      const options = { styleName: style.name, stylePrompt: style.prompt };
      const translated = await hy.translate(chinese, 'auto', 'en', options);
      assert.match(translated.text, /freedom/i); assert.doesNotMatch(translated.text, /[\u3400-\u9fff]/);
      const explicit = await hy.translate(chinese, 'zh-en', 'en', options); assert.equal(explicit.text, translated.text); assert.equal(explicit.cached, true);
      const polished = await hy.translate(chinese, 'zh-en', 'en', { ...options, polishPrompt: '正式一些，保留原意，保持简洁。', previousText: translated.text });
      assert.match(polished.text, /freedom/i); assert.doesNotMatch(polished.text, /[\u3400-\u9fff]/);
      const reversed = await hy.translate('Please send me the report before Friday.', 'en-zh', 'en', options);
      assert.match(reversed.text, /报告/); assert.match(reversed.text, /周五|星期五/);
      console.log(JSON.stringify({ style: style.name, english: translated.text, polished: polished.text, chinese: reversed.text, notice: translated.notice }));
    }
  } finally { hy.stop(); }
});

test('intent classification parses a single-letter reply and aborts stale requests', async () => {
  const hy = new HyTranslator({ executable: 'unused', modelFile: () => 'unused', isReady: () => true });
  const seen = [];
  let mode = 'W';
  hy.start = async () => { hy.url = 'http://127.0.0.1:1'; hy.key = 'k'; };
  global.fetch = async (_url, options) => {
    const prompt = JSON.parse(options.body).messages[0].content;
    seen.push(prompt);
    if (prompt.includes('慢请求')) {
      await new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('请求已取消')), { once: true }));
    }
    return { ok: true, json: async () => ({ choices: [{ message: { content: prompt.includes('新请求') ? 'W' : mode } }] }) };
  };
  try {
    assert.equal(await hy.classify('天然'), 'word');
    mode = 'S';
    assert.equal(await hy.classify('今天天气很好，我们一起去公园散步吧。'), 'sentence');
    mode = 'maybe';
    assert.equal(await hy.classify('??'), null, 'Unexpected replies fall back to null.');
    assert.match(seen[0], /输入：天然/);
    const first = hy.classify('慢请求');
    const second = hy.classify('新请求');
    assert.equal(await first, null, 'A superseded classification is aborted.');
    assert.equal(await second, 'word');
    hy.stop();
    assert.equal(await hy.classify('天然'), null, 'Stopped model reports no answer instead of throwing.');
  } finally { delete global.fetch; }
});
