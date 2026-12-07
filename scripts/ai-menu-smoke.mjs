import { _electron as electron } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { menuChoice } from './menu-choice.mjs';
const env = { ...process.env, BESTDICT_TEST: '1', BESTDICT_TEST_SHORTCUT: 'Control+Alt+Shift+F10' };
delete env.ELECTRON_RUN_AS_NODE;
delete env.BESTDICT_LIBRARY;
const executablePath = process.env.BESTDICT_TEST_EXE;
const desktop = await electron.launch({ executablePath, args: [...(executablePath ? [] : ['.']), '--force-device-scale-factor=1.5'], env });
try {
  const page = await desktop.firstWindow();
  await page.getByText('离线资源已就绪').waitFor();
  const fixtureDirectory = await desktop.evaluate(({ app }) => {
    const { resources } = globalThis.__bestdictNative.getServices();
    return { library: resources.library, userData: app.getPath('userData') };
  });
  const relative = path.relative(fixtureDirectory.userData, fixtureDirectory.library);
  assert.ok(!relative.startsWith('..') && !path.isAbsolute(relative));
  await mkdir(fixtureDirectory.library, { recursive: true });
  const fixture = path.join(fixtureDirectory.library, 'menu-fixture.jsonl');
  await writeFile(fixture, JSON.stringify({ word: 'hola', lang_code: 'es', senses: [{ glosses: ['你好'] }] }));
  try { await desktop.evaluate(async (_electron, file) => globalThis.__bestdictNative.getServices().resources.install('wiktionary-es-zh', file), fixture); }
  finally { await unlink(fixture); }
  await desktop.evaluate(() => { const { resources } = globalThis.__bestdictNative.getServices(); resources.hyStatus = () => ({ ready: true }); resources.argosStatus = () => ({ ready: true }); });
  await page.evaluate(() => window.bestdict.setSettings({ translationEngine: 'hy' }));
  await page.reload();
  async function checkChoice(label, screenshot) {
    const button = page.getByRole('button', { name: label, exact: true });
    const popup = page.getByRole('menu', { name: label, exact: true });
    const arrow = await button.locator('svg').last().boundingBox();
    await page.mouse.click(arrow.x + arrow.width / 2, arrow.y + arrow.height / 2);
    await popup.waitFor();
    assert.equal(await button.getAttribute('aria-expanded'), 'true');
    const bounds = await popup.boundingBox(), viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= viewport.width + 1 && bounds.y + bounds.height <= viewport.height + 1, label + ' fits the viewport');
    assert.equal(await popup.locator('[aria-checked="true"]').getAttribute('data-value'), await button.getAttribute('data-value'));
    if (screenshot) {
      await mkdir('test-results', { recursive: true });
      const png = await desktop.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'));
      await writeFile(screenshot, Buffer.from(png, 'base64'));
    }
    await page.keyboard.press('Escape');
    await popup.waitFor({ state: 'hidden' });
    assert.equal(await button.evaluate(element => element === document.activeElement), true,
      JSON.stringify(await page.evaluate(() => ({ active: document.activeElement?.outerHTML.slice(0, 250), visibility: document.visibilityState }))));
    assert.equal(await page.evaluate(() => document.visibilityState), 'visible');
    // Click the padding, rather than the text, to cover the full trigger surface.
    await button.click({ position: { x: 3, y: 3 } });
    await popup.waitFor();
    await page.getByRole('textbox').first().click();
    await popup.waitFor({ state: 'hidden' });
    await button.focus();
    await page.keyboard.press('ArrowDown');
    await popup.waitFor();
    await page.keyboard.press('Tab');
    await popup.waitFor({ state: 'hidden' });
  }
  await checkChoice('选择当前词库', 'test-results/dictionary-menu-light.png');
  const dictionary = page.getByRole('button', { name: '选择当前词库', exact: true });
  await dictionary.focus(); await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.active-dictionary .choice-trigger')?.dataset.value === 'wiktionary-es-zh');
  assert.equal(await desktop.evaluate(() => globalThis.__bestdictNative.readSettings().dictionaryId), 'wiktionary-es-zh');
  await page.getByRole('textbox').first().fill('hola');
  await page.getByTestId('entry-word').filter({ hasText: 'hola' }).waitFor();
  assert.match(await page.locator('.definition-list').innerText(), /你好/);
  await menuChoice(page, '选择当前词库').selectOption('ecdict');
  await page.waitForFunction(() => document.querySelector('.active-dictionary .choice-trigger')?.dataset.value === 'ecdict');
  await page.getByRole('textbox').first().fill('');
  await checkChoice('句子翻译方案', 'test-results/engine-menu-light.png');
  const engine = page.getByRole('button', { name: '句子翻译方案', exact: true });
  await engine.focus(); await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.sentence-engine-picker .choice-trigger')?.dataset.value === 'argos');
  assert.equal(await desktop.evaluate(() => globalThis.__bestdictNative.readSettings().translationEngine), 'argos');
  await engine.click();
  await page.getByRole('menuitemradio', { name: '混元 AI', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.sentence-engine-picker .choice-trigger')?.dataset.value === 'hy');
  const trigger = page.getByRole('button', { name: '翻译风格', exact: true });
  const menu = page.getByRole('menu', { name: '翻译风格', exact: true });
  async function checkPosition() {
    await menu.waitFor();
    const bounds = await page.evaluate(() => {
      const box = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
      return { menu: box('.ai-style-menu'), picker: box('.ai-style-picker'), width: innerWidth, height: innerHeight };
    });
    assert.ok(Math.abs(bounds.menu.right - bounds.picker.right) < 2, 'Menu follows the button horizontally.');
    assert.ok(Math.abs(bounds.menu.top - bounds.picker.bottom) < 2, 'Menu opens immediately below the button.');
    assert.ok(bounds.menu.left >= 0 && bounds.menu.right <= bounds.width && bounds.menu.bottom <= bounds.height, 'Menu remains inside the app.');
  }
  await trigger.click();
  await checkPosition();
  await desktop.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; const b = w.getBounds(); w.setPosition(b.x + 90, b.y + 40); });
  await checkPosition();
  await page.keyboard.press('End');
  assert.equal(await page.getByRole('menuitem', { name: '管理翻译风格…' }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await menu.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.querySelector('.ai-style-select').textContent.includes('专业'));
  await trigger.click();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.visibilityState), 'visible', 'Escape closes only the menu.');
  await trigger.click();
  await page.getByRole('textbox', { name: '输入单词或句子' }).click();
  await menu.waitFor({ state: 'hidden' });
  await page.evaluate(() => window.bestdict.setSettings({ theme: 'dark' }));
  await page.reload();
  await page.locator('html[data-theme="dark"]').waitFor();
  await desktop.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(820, 620); w.webContents.setZoomFactor(1.25); });
  await page.waitForTimeout(400);
  await trigger.click();
  await checkPosition();
  await page.waitForTimeout(200);
  await mkdir('test-results', { recursive: true });
  const capture = await desktop.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'));
  await writeFile('test-results/ai-menu-dark-scaled.png', Buffer.from(capture, 'base64'));
  await page.keyboard.press('Escape');
  for (const locale of ['zh-CN', 'en']) {
    await page.evaluate(locale => window.bestdict.setSettings({ locale, dictionaryId: locale === 'en' ? 'wiktionary-es-zh' : 'ecdict' }), locale);
    await desktop.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(780, 580); w.webContents.setZoomFactor(1.5); });
    await page.reload();
    await checkChoice(locale === 'en' ? 'Choose dictionary' : '选择当前词库', `test-results/dictionary-menu-${locale}-dark-scaled.png`);
    await checkChoice(locale === 'en' ? 'Sentence translation' : '句子翻译方案', `test-results/engine-menu-${locale}-dark-scaled.png`);
  }
  console.log('Menus passed: arrow and full-trigger clicks, selected markers, keyboard switching and persistence, Escape/Tab/outside dismissal, light/dark, Chinese/English, compact bounds and 150% zoom.');
} finally { await desktop.close(); }
