const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isSentence, isPhraseLike, basicDirection } = require('../electron/query-policy.mjs');

test('unknown words and short phrases remain dictionary queries', () => {
  for (const text of ['apple', 'machine learning', 'take care of', 'state of the art', 'U.S.', '恰到好处', 'こんにちは', '사랑']) assert.equal(isSentence(text), false, text);
  for (const text of ['Please send me the report before Friday.', 'I am happy', '今天天气很好，我们一起去公园散步吧。', 'Bonjour, comment allez-vous ?']) assert.equal(isSentence(text), true, text);
});

test('only unmistakable phrases qualify for automatic translation fallback', () => {
  for (const text of ['到达终点时', 'machine learning', 'Please send the report', '按约定的时间到达', '一行文本\n第二行']) assert.equal(isPhraseLike(text), true, text);
  for (const text of ['', 'apple', '苹果', 'helo', 'U.S.', 'こんにちは']) assert.equal(isPhraseLike(text), false, text);
});

test('basic translation is independent of the selected dictionary and rejects unsupported languages', () => {
  assert.equal(basicDirection('The weather is nice today.'), 'en-zh');
  assert.equal(basicDirection('今天天气很好。'), 'zh-en');
  assert.equal(basicDirection('报告', 'zh-en'), 'zh-en');
  for (const text of ['こんにちは。', '안녕하세요.', 'Здравствуйте.', 'Bonjour, comment allez-vous ?', 'Hola, ¿cómo estás?']) assert.throws(() => basicDirection(text), /AI 翻译/);
  assert.throws(() => basicDirection('Bonjour', 'fr-zh'), /仅支持中英/);
});

test('quick classification only commits on obvious word or sentence shapes', () => {
  const { classifyQuick } = require('../electron/query-policy.mjs');
  for (const text of ['天然', '学习', 'apple', 'perro', '猫', '사랑', 'qzx']) assert.equal(classifyQuick(text), 'word', text);
  for (const text of ['今天天气很好，我们一起去公园散步吧。', 'Please send me the report before Friday.', 'I am happy', '第一行\n第二行']) assert.equal(classifyQuick(text), 'sentence', text);
  for (const text of ['恰到好处', 'in fact', 'machine learning', '请周五前发我报告', 'hello world']) assert.equal(classifyQuick(text), null, text);
});
