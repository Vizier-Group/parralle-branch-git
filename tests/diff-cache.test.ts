/**
 * Unit tests for diff cache
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DiffCache } from '../src/engine/diff-cache.js';

// Mock the git operations
vi.mock('../src/git/operations.js', () => ({
    createGitOps: () => ({
        getCommitHash: vi.fn().mockResolvedValue('abc1234'),
        getDiff: vi.fn().mockResolvedValue([{
            file: 'test.ts',
            hunks: [{ oldStart: 10, oldLines: 5, newStart: 10, newLines: 5, content: '' }],
            additions: 3,
            deletions: 2,
        }]),
    }),
}));

describe('DiffCache', () => {
    let cache: DiffCache;

    beforeEach(() => {
        cache = new DiffCache('/test/repo', 'main');
    });

    it('caches diffs for branch/file combinations', async () => {
        const diff1 = await cache.getDiff('feature-a', 'test.ts');
        const diff2 = await cache.getDiff('feature-a', 'test.ts');

        expect(diff1).toEqual(diff2);
    });

    it('tracks cache stats', async () => {
        await cache.getDiff('feature-a', 'test.ts');
        await cache.getDiff('feature-b', 'other.ts');

        const stats = cache.getStats();
        expect(stats.entries).toBe(2);
        expect(stats.branches.size).toBe(2);
    });

    it('invalidates all cache entries', async () => {
        await cache.getDiff('feature-a', 'test.ts');
        cache.invalidateAll();

        const stats = cache.getStats();
        expect(stats.entries).toBe(0);
    });

    it('invalidates cache for specific branch', async () => {
        await cache.getDiff('feature-a', 'test.ts');
        await cache.getDiff('feature-b', 'test.ts');

        cache.invalidateBranch('feature-a');

        const stats = cache.getStats();
        expect(stats.entries).toBe(1);
        expect(stats.branches.has('feature-b')).toBe(true);
    });

    it('returns cached diffs for a file across branches', async () => {
        await cache.getDiff('feature-a', 'shared.ts');
        await cache.getDiff('feature-b', 'shared.ts');
        await cache.getDiff('feature-c', 'other.ts');

        const cachedDiffs = cache.getCachedDiffsForFile('shared.ts');
        expect(cachedDiffs.size).toBe(2);
    });
});
