import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Version 2.0 Instagram/Threads design adoption', () => {
  it('keeps Dashboard core widgets intact after removing StoriesStrip', () => {
    const dashboardSrc = fs.readFileSync(path.resolve('src/pages/Dashboard.tsx'), 'utf8');
    assert.doesNotMatch(dashboardSrc, /<StoriesStrip/);
    assert.match(dashboardSrc, /id="dashboard-box-events"/);
    assert.match(dashboardSrc, /id="dashboard-box-notifications"/);
    assert.match(dashboardSrc, /get_dashboard_overview/);
    assert.match(dashboardSrc, /canManageDashboard/);
  });

  it('wires persistent BackgroundMusicPlayer outside routes with no duplicate iframe in Music page', () => {
    const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    const layoutSrc = fs.readFileSync(path.resolve('src/components/layout/Layout.tsx'), 'utf8');
    const bgPlayerSrc = fs.readFileSync(
      path.resolve('src/components/music/BackgroundMusicPlayer.tsx'),
      'utf8',
    );
    const musicSrc = fs.readFileSync(path.resolve('src/pages/Music.tsx'), 'utf8');

    assert.match(appSrc, /<MusicPlayerProvider>/);
    assert.match(layoutSrc, /<BackgroundMusicPlayer/);
    assert.match(bgPlayerSrc, /data-testid="background-music-player"/);
    assert.match(bgPlayerSrc, /<iframe/);
    assert.match(musicSrc, /useMusicPlayer\(/);
    assert.doesNotMatch(musicSrc, /<iframe/);
  });

  it('wires Instagram-style deity stories strip, profile Shuffle Play CTA, and double-tap heart burst in Music', () => {
    const musicSrc = fs.readFileSync(path.resolve('src/pages/Music.tsx'), 'utf8');
    const songCardSrc = fs.readFileSync(
      path.resolve('src/components/music/SongGridCard.tsx'),
      'utf8',
    );
    assert.match(musicSrc, /deity-stories-strip/);
    assert.match(musicSrc, /profile-shuffle-play-btn/);
    assert.match(musicSrc, /ig-story-ring/);
    assert.match(songCardSrc, /onDoubleClick=\{handleDoubleTapFavorite\}/);
    assert.match(songCardSrc, /ig-heart-pop/);
  });

  it('keeps role permissions, contact tab, and clean sticky top/bottom chrome across layout shell', () => {
    const headerSrc = fs.readFileSync(path.resolve('src/components/layout/Header.tsx'), 'utf8');
    const sidebarSrc = fs.readFileSync(path.resolve('src/components/layout/Sidebar.tsx'), 'utf8');
    const bottomNavSrc = fs.readFileSync(
      path.resolve('src/components/layout/MobileBottomNavigation.tsx'),
      'utf8',
    );
    const cssSrc = fs.readFileSync(path.resolve('src/index.css'), 'utf8');

    assert.match(headerSrc, /sticky top-0/);
    assert.ok(!headerSrc.includes('HeaderOfflineSyncBadge'));
    assert.ok(!headerSrc.includes('openManagePinModal'));
    assert.ok(!headerSrc.includes('signOut'));
    assert.match(headerSrc, /LanguageSelector/);
    assert.match(sidebarSrc, /canAccessV2Tab/);
    assert.match(sidebarSrc, /item\.key === 'dashboard' && showPathBookingLink/);
    assert.match(sidebarSrc, /to="\/programs#path-booking"/);
    assert.match(sidebarSrc, /sidebar-path-booking-link/);
    assert.match(sidebarSrc, /Path Booking/);
    assert.match(sidebarSrc, /पाठ बुकिंग/);
    assert.match(sidebarSrc, /item\.key === 'programs' && isPathBookingActive/);
    assert.match(bottomNavSrc, /canAccessV2Tab/);
    assert.match(bottomNavSrc, /to:\s*'\/contact'/);
    assert.match(cssSrc, /\.ig-story-ring/);
    assert.match(cssSrc, /\.no-scrollbar/);
    assert.match(cssSrc, /\.ig-heart-pop/);
  });
});
