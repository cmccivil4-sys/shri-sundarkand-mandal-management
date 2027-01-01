import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Dashboard financial cache privacy', () => {
  const source = fs.readFileSync(path.resolve('src/pages/Dashboard.tsx'), 'utf8');

  it('does not persist or restore role-sensitive dashboard snapshots from shared browser storage', () => {
    assert.doesNotMatch(source, /DASHBOARD_OVERVIEW_CACHE_KEY|dashboard_overview_cache/);
    assert.doesNotMatch(source, /localStorage/);
    assert.doesNotMatch(source, /writeCachedDashboardOverview|readCachedDashboardOverview/);
  });

  it('fails closed while offline instead of displaying a previous role dashboard', () => {
    const offlineStart = source.indexOf('if (isBrowserOffline())');
    assert.notEqual(offlineStart, -1);
    const offlineEnd = source.indexOf('\n    }', offlineStart);
    assert.notEqual(offlineEnd, -1);
    const offlineBranch = source.slice(offlineStart, offlineEnd);
    assert.match(offlineBranch, /setOverview\(null\)/);
    assert.match(offlineBranch, /डॅशबोर्डची सुरक्षित माहिती/);
  });

  it('continues to render financial summaries only behind the manager permission gate', () => {
    assert.match(source, /const canManageDashboard = getRolePermissions\(overview\.role\)\.canManageDashboard/);
    assert.match(source, /\{canManageDashboard && \(/);
    assert.match(source, /id="dashboard-finance"/);
  });
});
