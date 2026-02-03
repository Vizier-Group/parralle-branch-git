/**
 * pbm worktree - Manage worktrees with auto-watch
 */

import { createGitOps } from '../../git/operations.js';
import { resolve, basename, dirname } from 'path';

interface WorktreeAddOptions {
    path?: string;
}

export async function worktreeAddCommand(branch: string, options: WorktreeAddOptions): Promise<void> {
    const repoPath = process.cwd();
    const git = createGitOps(repoPath);

    // Default path: ../repo-name-branch
    const repoName = basename(repoPath);
    const parentDir = dirname(repoPath);
    const worktreePath = options.path || resolve(parentDir, `${repoName}-${branch}`);

    try {
        // Check if branch exists
        const exists = await git.branchExists(branch);

        console.log(`Creating worktree for branch "${branch}" at ${worktreePath}...`);

        // Use git directly for worktree operations
        const simpleGit = (await import('simple-git')).simpleGit(repoPath);

        if (exists) {
            await simpleGit.raw(['worktree', 'add', worktreePath, branch]);
        } else {
            // Create new branch
            await simpleGit.raw(['worktree', 'add', '-b', branch, worktreePath]);
        }

        console.log(`✓ Worktree created: ${worktreePath}`);
        console.log(`  Branch: ${branch}`);
        console.log('');
        console.log('To open in VS Code:');
        console.log(`  code ${worktreePath}`);
        console.log('');
        console.log('The PBM daemon will auto-detect this worktree if running.');

    } catch (error) {
        console.error('Failed to create worktree:', error);
        process.exit(1);
    }
}

export async function worktreeRemoveCommand(branch: string): Promise<void> {
    const repoPath = process.cwd();
    const git = createGitOps(repoPath);

    try {
        // Find the worktree path for this branch
        const worktrees = await git.getWorktrees();
        const worktree = worktrees.find(wt => wt.branch === branch);

        if (!worktree) {
            console.error(`No worktree found for branch "${branch}"`);
            process.exit(1);
        }

        console.log(`Removing worktree for branch "${branch}" at ${worktree.path}...`);

        const simpleGit = (await import('simple-git')).simpleGit(repoPath);
        await simpleGit.raw(['worktree', 'remove', worktree.path]);

        console.log(`✓ Worktree removed: ${worktree.path}`);
        console.log('');
        console.log('The PBM daemon will auto-detect this removal if running.');

    } catch (error) {
        console.error('Failed to remove worktree:', error);
        process.exit(1);
    }
}

export async function worktreeListCommand(): Promise<void> {
    const repoPath = process.cwd();
    const git = createGitOps(repoPath);

    try {
        const worktrees = await git.getWorktrees();

        if (worktrees.length === 0) {
            console.log('No worktrees found.');
            return;
        }

        console.log('Worktrees:');
        console.log('──────────');
        for (const wt of worktrees) {
            const marker = wt.isMain ? ' (main)' : '';
            console.log(`  ${wt.branch}${marker}`);
            console.log(`    Path: ${wt.path}`);
            console.log(`    HEAD: ${wt.head.slice(0, 7)}`);
            console.log('');
        }

    } catch (error) {
        console.error('Failed to list worktrees:', error);
        process.exit(1);
    }
}
