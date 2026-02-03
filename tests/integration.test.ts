/**
 * Integration test - End-to-end conflict detection
 * 
 * Creates a temp git repo with worktrees, makes conflicting changes,
 * and verifies PBM detects them.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { simpleGit } from 'simple-git';
import { DiffCache } from '../src/engine/diff-cache.js';
import { ConflictDetector } from '../src/engine/conflict-detector.js';
import { createGitOps } from '../src/git/operations.js';

describe('Integration: Conflict Detection', () => {
    let testDir: string;
    let mainRepo: string;
    let worktreeA: string;
    let worktreeB: string;
    let baseBranch: string;

    beforeAll(async () => {
        // Create temp directory
        testDir = await mkdtemp(join(tmpdir(), 'pbm-test-'));
        mainRepo = join(testDir, 'repo');
        worktreeA = join(testDir, 'repo-feature-a');
        worktreeB = join(testDir, 'repo-feature-b');

        // Initialize git repo with explicit main branch
        await mkdir(mainRepo);
        const git = simpleGit(mainRepo);
        await git.init(['--initial-branch=main']);
        await git.addConfig('user.email', 'test@test.com');
        await git.addConfig('user.name', 'Test');

        baseBranch = 'main';

        // Create initial file
        const testFile = join(mainRepo, 'shared.ts');
        await writeFile(testFile, `function foo() {
  return 1;
}

function bar() {
  return 2;
}

function baz() {
  return 3;
}`);

        await git.add('.');
        await git.commit('Initial commit');

        // Create worktrees
        await git.raw(['worktree', 'add', '-b', 'feature-a', worktreeA]);
        await git.raw(['worktree', 'add', '-b', 'feature-b', worktreeB]);

        // Make conflicting changes in worktree A and COMMIT them
        await writeFile(join(worktreeA, 'shared.ts'), `function foo() {
  return 100; // Changed in feature-a
}

function bar() {
  return 2;
}

function baz() {
  return 3;
}`);

        const gitA = simpleGit(worktreeA);
        await gitA.add('.');
        await gitA.commit('Change foo in feature-a');

        // Make conflicting changes in worktree B (same function!) and COMMIT
        await writeFile(join(worktreeB, 'shared.ts'), `function foo() {
  return 999; // Changed in feature-b
}

function bar() {
  return 2;
}

function baz() {
  return 3;
}`);

        const gitB = simpleGit(worktreeB);
        await gitB.add('.');
        await gitB.commit('Change foo in feature-b');
    });

    afterAll(async () => {
        // Cleanup - remove worktrees first, then repo
        try {
            const git = simpleGit(mainRepo);
            await git.raw(['worktree', 'remove', worktreeA, '--force']);
            await git.raw(['worktree', 'remove', worktreeB, '--force']);
        } catch {
            // Ignore cleanup errors
        }
        await rm(testDir, { recursive: true, force: true });
    });

    it('discovers all worktrees', async () => {
        const git = createGitOps(mainRepo);
        const worktrees = await git.getWorktrees();

        expect(worktrees.length).toBe(3); // main + 2 worktrees
        expect(worktrees.some(w => w.branch === 'feature-a')).toBe(true);
        expect(worktrees.some(w => w.branch === 'feature-b')).toBe(true);
    });

    it('detects line-level conflicts', async () => {
        const diffCache = new DiffCache(mainRepo, baseBranch);
        const detector = new ConflictDetector(diffCache);

        // Register worktrees
        detector.registerWorktree('feature-a', worktreeA);
        detector.registerWorktree('feature-b', worktreeB);

        // Pre-populate cache for feature-b so conflicts can be detected
        await diffCache.getDiff('feature-b', 'shared.ts');

        // Simulate file change in feature-a
        const conflicts = await detector.onFileChange('feature-a', 'shared.ts');

        // Should detect conflicts with feature-b
        expect(conflicts.length).toBeGreaterThanOrEqual(1);
    });

    it('provides check result for agents', async () => {
        const diffCache = new DiffCache(mainRepo, baseBranch);
        const detector = new ConflictDetector(diffCache);

        detector.registerWorktree('feature-a', worktreeA);
        detector.registerWorktree('feature-b', worktreeB);

        // Warm up cache
        await diffCache.getDiff('feature-a', 'shared.ts');
        await diffCache.getDiff('feature-b', 'shared.ts');

        // Check from feature-a's perspective
        const result = await detector.checkFile('shared.ts', 'feature-a');

        expect(result.file).toBe('shared.ts');
        // Both branches touched the same function (foo), so it should detect conflict
        // Note: safety determination depends on other factors
    });
});

