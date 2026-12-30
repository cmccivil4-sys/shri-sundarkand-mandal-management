import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getAdjacentIndex,
  getFlipClassName,
  getFlipDirection,
  isHorizontalFlipSwipe,
} from '../src/utils/pageFlip.ts';

test('getFlipDirection classifies forward, backward, identical, and invalid indices', () => {
  assert.equal(getFlipDirection(0, 1), 'next');
  assert.equal(getFlipDirection(3, 1), 'prev');
  assert.equal(getFlipDirection(2, 2), 'none');
  assert.equal(getFlipDirection(Number.NaN, 1), 'none');
  assert.equal(getFlipDirection(1, Number.POSITIVE_INFINITY), 'none');
});

test('getFlipClassName maps book and calendar variants accurately', () => {
  assert.equal(getFlipClassName('none'), '');
  assert.equal(getFlipClassName('none', 'calendar'), '');
  assert.equal(getFlipClassName('next', 'book'), 'page-flip-next');
  assert.equal(getFlipClassName('prev', 'book'), 'page-flip-prev');
  assert.equal(getFlipClassName('next', 'calendar'), 'cal-flip-next');
  assert.equal(getFlipClassName('prev', 'calendar'), 'cal-flip-prev');
});

test('isHorizontalFlipSwipe detects deliberate left/right swipes and ignores scrolls/taps', () => {
  assert.equal(isHorizontalFlipSwipe(-80, 10), 'next');
  assert.equal(isHorizontalFlipSwipe(80, -12), 'prev');
  assert.equal(isHorizontalFlipSwipe(-30, 0), null);
  assert.equal(isHorizontalFlipSwipe(25, 0), null);
  assert.equal(isHorizontalFlipSwipe(-60, 60), null);
  assert.equal(isHorizontalFlipSwipe(55, 50), null);
  assert.equal(isHorizontalFlipSwipe(Number.NaN, 0), null);
  assert.equal(isHorizontalFlipSwipe(-40, 5, 35), 'next');
});

test('getAdjacentIndex clamps navigation cleanly and handles edge cases', () => {
  assert.equal(getAdjacentIndex(0, 5, 'prev'), 0);
  assert.equal(getAdjacentIndex(0, 5, 'next'), 1);
  assert.equal(getAdjacentIndex(4, 5, 'next'), 4);
  assert.equal(getAdjacentIndex(4, 5, 'prev'), 3);
  assert.equal(getAdjacentIndex(0, 0, 'next'), -1);
  assert.equal(getAdjacentIndex(0, Number.NaN, 'prev'), -1);
  assert.equal(getAdjacentIndex(9, 5, 'next'), 0);
  assert.equal(getAdjacentIndex(-2, 5, 'prev'), 0);
});

test('page-flip CSS and Bhajan/Calendar views are wired with reduced-motion and pull-refresh isolation', () => {
  const root = process.cwd();
  const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
  const bhajans = fs.readFileSync(path.join(root, 'src/pages/BhajanCollection.tsx'), 'utf8');
  const sundarkand = fs.readFileSync(path.join(root, 'src/components/bhajan/SundarkandReader.tsx'), 'utf8');
  const calendar = fs.readFileSync(path.join(root, 'src/components/programs/TraditionalPanchangCalendar.tsx'), 'utf8');

  assert.ok(css.includes('.page-flip-stage'));
  assert.ok(css.includes('.page-flip-next'));
  assert.ok(css.includes('.page-flip-prev'));
  assert.ok(css.includes('.cal-flip-next'));
  assert.ok(css.includes('.cal-flip-prev'));
  assert.ok(css.includes('prefers-reduced-motion'));

  for (const [label, src] of [
    ['BhajanCollection', bhajans],
    ['SundarkandReader', sundarkand],
    ['TraditionalPanchangCalendar', calendar],
  ] as const) {
    assert.ok(src.includes('page-flip-stage'), `${label} should use page-flip-stage`);
    assert.ok(src.includes('data-no-pull-refresh'), `${label} should isolate swipes from pull-to-refresh`);
    assert.ok(src.includes('getFlipClassName'), `${label} should use getFlipClassName`);
  }

  assert.ok(bhajans.includes('bhajan-flip-prev-btn'));
  assert.ok(bhajans.includes('bhajan-flip-next-btn'));
  assert.ok(calendar.includes('isHorizontalFlipSwipe'));
});
