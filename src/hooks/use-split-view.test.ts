import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SPLIT_VIEW_QUERY } from './use-split-view';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const mediaOf = (variant: string): string | undefined => {
  const block = css.match(new RegExp(`@custom-variant ${variant} \\{\\s*@media ([^{]+?)\\s*\\{`));
  const inline = css.match(new RegExp(`@custom-variant ${variant} \\(@media ([^;]+)\\);`));
  return (block ?? inline)?.[1];
};

test('the hook and the split variant in globals.css agree', () => {
  assert.equal(mediaOf('split'), SPLIT_VIEW_QUERY);
});

test('split is exactly split-wide or split-stack', () => {
  assert.equal(`${mediaOf('split-wide')}, ${mediaOf('split-stack')}`, SPLIT_VIEW_QUERY);
});

test('split is written first, so the narrower variants win over it', () => {
  const at = (variant: string): number => css.indexOf(`@custom-variant ${variant} `);
  assert.ok(at('split') > -1 && at('split') < at('split-wide'));
  assert.ok(at('split-wide') < at('fold-wide') && at('split-stack') < at('fold-wide'));
});
