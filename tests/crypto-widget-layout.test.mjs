import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const css = await readFile(new URL('../crypto-widget.css', import.meta.url), 'utf8');
const source = await readFile(new URL('../crypto-widget.js', import.meta.url), 'utf8');

test('Crypto Markets uses width-responsive columns while leaving item ordering intact', () => {
  assert.match(css, /\.crypto-rows\s*\{[^}]*display\s*:\s*grid[^}]*grid-template-columns\s*:\s*repeat\(auto-fit\s*,\s*minmax\(min\(100%\s*,\s*155px\)\s*,\s*1fr\)\)/s);
  assert.match(source, /const visible = rows\.slice\(0, mode === 'market' \|\| mode === 'watchlist' \? 20 : 10\)/);
  assert.match(source, /for \(const asset of visible\)/);
});

test('Crypto source, filters, refresh, and inline status share one strip above market rows', () => {
  assert.match(source, /toolbar\.append\(source, tabs, refresh, status\)/);
  assert.match(source, /root\.append\(toolbar, list, chart\)/);
  assert.match(source, /status\.classList\.add\('crypto-status'\)/);
  assert.match(source, /status\.hidden = list\.hidden = true/);
  assert.match(source, /marketStatus\(market\)/);
  assert.match(source, /status\.title = message/);
  assert.match(source, /tabs\.hidden = refresh\.hidden = status\.hidden = list\.hidden = true/);
  assert.match(source, /tabs\.hidden = list\.hidden = false/);
  assert.match(css, /crypto-dashboard\s*\{[^}]*display:flex[^}]*flex-direction:column/s);
  assert.match(css, /crypto-rows\s*\{[^}]*flex:1[^}]*overflow-y:auto/s);
  assert.match(css, /crypto-toolbar\s*\{[^}]*flex-wrap:nowrap[^}]*overflow-x:auto/s);
  assert.match(css, /crypto-status\s*\{[^}]*text-overflow:ellipsis[^}]*white-space:nowrap/s);
  assert.match(css, /crypto-tabs\s*\{[^}]*flex-wrap:nowrap/s);
  assert.match(source, /Price history range/);
});
