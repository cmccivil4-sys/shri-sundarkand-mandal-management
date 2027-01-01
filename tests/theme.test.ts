import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  getNextTheme,
  getThemeCopy,
  loadThemePreference,
  normalizeThemePreference,
  saveThemePreference,
} from '../src/utils/theme.ts';

describe('High-contrast dark theme preference utilities and wiring', () => {
  it('normalizes, toggles, persists, and loads theme preferences safely', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };

    assert.equal(normalizeThemePreference('dark'), 'dark');
    assert.equal(normalizeThemePreference('light'), 'light');
    assert.equal(normalizeThemePreference('invalid'), 'light');
    assert.equal(getNextTheme('light'), 'dark');
    assert.equal(getNextTheme('dark'), 'light');

    assert.equal(loadThemePreference(storage), 'light');
    saveThemePreference('dark', storage);
    assert.equal(map.get(THEME_STORAGE_KEY), 'dark');
    assert.equal(loadThemePreference(storage), 'dark');
  });

  it('applies dataset, dark class, colorScheme, and theme-color meta cleanly', () => {
    const classes = new Set<string>();
    const metaAttrs = new Map<string, string>();
    const fakeDoc = {
      documentElement: {
        dataset: {} as Record<string, string>,
        style: { colorScheme: '' },
        classList: {
          toggle: (name: string, force?: boolean) => {
            if (force) classes.add(name);
            else classes.delete(name);
            return force ?? false;
          },
        },
      },
      querySelector: () => ({
        setAttribute: (name: string, value: string) => {
          metaAttrs.set(name, value);
        },
      }),
    } as unknown as Document;

    applyThemeToDocument('dark', fakeDoc);
    assert.equal(fakeDoc.documentElement.dataset.theme, 'dark');
    assert.equal(classes.has('dark'), true);
    assert.equal(fakeDoc.documentElement.style.colorScheme, 'dark');
    assert.equal(metaAttrs.get('content'), DARK_THEME_COLOR);

    applyThemeToDocument('light', fakeDoc);
    assert.equal(fakeDoc.documentElement.dataset.theme, 'light');
    assert.equal(classes.has('dark'), false);
    assert.equal(metaAttrs.get('content'), LIGHT_THEME_COLOR);
  });

  it('provides localized copy in Marathi, Hindi, and English and wires toggle in Settings', () => {
    assert.ok(getThemeCopy('mr').rowLabel.includes('डार्क'));
    assert.ok(getThemeCopy('hi').rowLabel.includes('डार्क'));
    assert.ok(getThemeCopy('en').rowLabel.includes('Dark'));

    const settingsSrc = fs.readFileSync(path.resolve('src/pages/Settings.tsx'), 'utf8');
    const mainSrc = fs.readFileSync(path.resolve('src/main.tsx'), 'utf8');
    const cssSrc = fs.readFileSync(path.resolve('src/index.css'), 'utf8');

    assert.match(settingsSrc, /settings-dark-theme-toggle/);
    assert.match(settingsSrc, /ThemeSettingsSection/);
    assert.match(mainSrc, /ThemeProvider/);
    assert.match(mainSrc, /applyThemeToDocument/);
    assert.match(cssSrc, /html\[data-theme="dark"\]/);
    assert.match(cssSrc, /html\[data-theme="dark"\] \.devotional-parchment-bg/);
    assert.doesNotMatch(cssSrc, /\.text-forest[^{]*\{[^}]*#7ee2b8/i);
    assert.match(cssSrc, /\.text-forest[^{]*\{[^}]*#f0b870/i);
  });
});
