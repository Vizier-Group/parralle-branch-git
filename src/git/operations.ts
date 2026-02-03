/**
 * Git operations wrapper using simple-git
 */

import { simpleGit, type SimpleGit } from 'simple-git';
import type { Worktree, FileDiff, Hunk } from '../engine/types.js';

export class GitOps {
    private git: SimpleGit;
    private repoPath: string;

    constructor(repoPath: string) {
        this.repoPath = repoPath;
        this.git = simpleGit(repoPath);
    }

    /**
     * Get all worktrees for this repository
     */
    async getWorktrees(): Promise<Worktree[]> {
        const result = await this.git.raw(['worktree', 'list', '--porcelain']);
        const worktrees: Worktree[] = [];

        let current: Partial<Worktree> = {};

        for (const line of result.split('\n')) {
            if (line.startsWith('worktree ')) {
                if (current.path) {
                    worktrees.push(current as Worktree);
                }
                current = { path: line.slice(9) };
            } else if (line.startsWith('HEAD ')) {
                current.head = line.slice(5);
            } else if (line.startsWith('branch ')) {
                const branch = line.slice(7);
                current.branch = branch.replace('refs/heads/', '');
                current.isMain = current.branch === 'main' || current.branch === 'master';
            }
        }

        if (current.path) {
            worktrees.push(current as Worktree);
        }

        return worktrees;
    }

    /**
     * Get the current base branch (main or master)
     */
    async getBaseBranch(): Promise<string> {
        try {
            await this.git.raw(['rev-parse', '--verify', 'main']);
            return 'main';
        } catch {
            try {
                await this.git.raw(['rev-parse', '--verify', 'master']);
                return 'master';
            } catch {
                throw new Error('No main or master branch found');
            }
        }
    }

    /**
     * Get the current commit hash for a branch
     */
    async getCommitHash(branch: string): Promise<string> {
        const result = await this.git.raw(['rev-parse', branch]);
        return result.trim();
    }

    /**
     * Get diff between base and branch for a specific file
     */
    async getDiff(base: string, branch: string, file?: string): Promise<FileDiff[]> {
        const args = ['diff', `${base}...${branch}`, '--unified=0'];
        if (file) {
            args.push('--', file);
        }

        const rawDiff = await this.git.raw(args);
        return this.parseDiff(rawDiff);
    }

    /**
     * Parse raw git diff output into structured format
     */
    private parseDiff(rawDiff: string): FileDiff[] {
        const files: FileDiff[] = [];
        let currentFile: FileDiff | null = null;
        let currentHunk: Hunk | null = null;

        for (const line of rawDiff.split('\n')) {
            // New file
            if (line.startsWith('diff --git')) {
                if (currentFile) {
                    files.push(currentFile);
                }
                const match = line.match(/diff --git a\/(.*) b\/(.*)/);
                currentFile = {
                    file: match ? match[2] : '',
                    hunks: [],
                    additions: 0,
                    deletions: 0,
                };
                currentHunk = null;
            }

            // Hunk header: @@ -start,lines +start,lines @@
            else if (line.startsWith('@@') && currentFile) {
                const match = line.match(/@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
                if (match) {
                    currentHunk = {
                        oldStart: parseInt(match[1], 10),
                        oldLines: parseInt(match[2] || '1', 10),
                        newStart: parseInt(match[3], 10),
                        newLines: parseInt(match[4] || '1', 10),
                        content: '',
                    };
                    currentFile.hunks.push(currentHunk);
                }
            }

            // Additions/deletions
            else if (currentHunk) {
                if (line.startsWith('+') && !line.startsWith('+++')) {
                    currentFile!.additions++;
                    currentHunk.content += line + '\n';
                } else if (line.startsWith('-') && !line.startsWith('---')) {
                    currentFile!.deletions++;
                    currentHunk.content += line + '\n';
                }
            }
        }

        if (currentFile) {
            files.push(currentFile);
        }

        return files;
    }

    /**
     * Check if a branch exists
     */
    async branchExists(branch: string): Promise<boolean> {
        try {
            await this.git.raw(['rev-parse', '--verify', branch]);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Get current branch name
     */
    async getCurrentBranch(): Promise<string> {
        const result = await this.git.raw(['rev-parse', '--abbrev-ref', 'HEAD']);
        return result.trim();
    }

    /**
     * Get file content at a specific ref (branch/commit)
     */
    async getFileAtRef(file: string, ref: string): Promise<string> {
        const result = await this.git.raw(['show', `${ref}:${file}`]);
        return result;
    }
}

/**
 * Create GitOps instance for a worktree path
 */
export function createGitOps(repoPath: string): GitOps {
    return new GitOps(repoPath);
}
