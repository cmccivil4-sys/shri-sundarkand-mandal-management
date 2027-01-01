import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Floating dialogs and modals slide-in / fade-out animations', () => {
  it('defines backdrop, dialog, and popover keyframes with reduced-motion safeguards', () => {
    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');

    assert.match(css, /\.mandal-dialog-backdrop\[data-state="open"\]/);
    assert.match(css, /\.mandal-dialog-backdrop\[data-state="closed"\]/);
    assert.match(css, /\.mandal-dialog-panel\[data-state="open"\]/);
    assert.match(css, /\.mandal-dialog-panel\[data-state="closed"\]/);
    assert.match(css, /\.mandal-popover-panel\[data-state="open"\]/);
    assert.match(css, /\.mandal-popover-panel\[data-state="closed"\]/);
    assert.match(css, /@keyframes mandal-dialog-in/);
    assert.match(css, /@keyframes mandal-dialog-out/);
    assert.match(css, /@keyframes mandal-backdrop-in/);
    assert.match(css, /@keyframes mandal-backdrop-out/);
    assert.match(css, /@keyframes mandal-popover-in/);
    assert.match(css, /@keyframes mandal-popover-out/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
  });

  it('wires useAnimatedPresence across Modal, PWAInstallButton, HeaderOfflineSyncBadge, and Sidebar backdrop', () => {
    const hookSrc = fs.readFileSync(path.resolve('src/hooks/useAnimatedPresence.ts'), 'utf8');
    const modalSrc = fs.readFileSync(path.resolve('src/components/common/Modal.tsx'), 'utf8');
    const pwaSrc = fs.readFileSync(
      path.resolve('src/components/common/PWAInstallButton.tsx'),
      'utf8'
    );
    const popoverSrc = fs.readFileSync(
      path.resolve('src/components/layout/HeaderOfflineSyncBadge.tsx'),
      'utf8'
    );
    const sidebarSrc = fs.readFileSync(
      path.resolve('src/components/layout/Sidebar.tsx'),
      'utf8'
    );

    assert.match(hookSrc, /prefers-reduced-motion:\s*reduce/);
    assert.match(hookSrc, /dataState:\s*isOpen \? 'open' : 'closed'/);

    assert.match(modalSrc, /useAnimatedPresence/);
    assert.match(modalSrc, /lastContentRef/);
    assert.match(modalSrc, /mandal-dialog-backdrop/);
    assert.match(modalSrc, /mandal-dialog-panel/);
    assert.match(modalSrc, /data-state=\{dataState\}/);

    assert.match(pwaSrc, /useAnimatedPresence/);
    assert.match(pwaSrc, /mandal-dialog-backdrop/);
    assert.match(pwaSrc, /mandal-dialog-panel/);

    assert.match(popoverSrc, /useAnimatedPresence/);
    assert.match(popoverSrc, /mandal-popover-panel/);

    assert.match(sidebarSrc, /useAnimatedPresence/);
    assert.match(sidebarSrc, /mandal-dialog-backdrop/);
  });
});
