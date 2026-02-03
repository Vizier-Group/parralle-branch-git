/**
 * Diff Cache - Solves O(N²) problem by caching diffs per branch
 * 
 * When a file changes in one branch, we only recompute that branch's diff
 * and compare against all OTHER cached diffs (not re-fetching them).
 * 
 * Also handles base branch invalidation when main/master moves.
 */

import type { BranchDiff, FileDiff } from './types.js';
import { createGitOps, type GitOps } from '../git/operations.js';

export class DiffCache {
    private cache: Map<string, BranchDiff> = new Map();
    private git: GitOps;
    private baseBranch: string;
    private baseCommit: string = '';
    private pollInterval: NodeJS.Timeout | null = null;

    constructor(repoPath: string, baseBranch: string = 'main') {
        this.git = createGitOps(repoPath);
        this.baseBranch = baseBranch;
    }

    /**
     * Start polling for base branch changes
     */
    async startBasePolling(intervalMs: number = 5000): Promise<void> {
        // Get initial base commit
        this.baseCommit = await this.git.getCommitHash(this.baseBranch);

        this.pollInterval = setInterval(async () => {
            await this.checkBaseAdvanced();
        }, intervalMs);
    }

    /**
     * Stop polling
     */
    stopBasePolling(): void {
        if (this.pollInterval) {
            clearInterval(this.pollInterval);
            this.pollInterval = null;
        }
    }

    /**
     * Check if base branch has advanced, invalidate cache if so
     */
    private async checkBaseAdvanced(): Promise<boolean> {
        const currentCommit = await this.git.getCommitHash(this.baseBranch);

        if (currentCommit !== this.baseCommit) {
            console.log(`[DiffCache] Base branch advanced: ${this.baseCommit.slice(0, 7)} → ${currentCommit.slice(0, 7)}`);
            this.baseCommit = currentCommit;
            this.invalidateAll();
            return true;
        }

        return false;
    }

    /**
     * Invalidate all cached diffs
     */
    invalidateAll(): void {
        this.cache.clear();
    }

    /**
     * Invalidate diffs for a specific branch
     */
    invalidateBranch(branch: string): void {
        for (const key of this.cache.keys()) {
            if (key.startsWith(`${branch}:`)) {
                this.cache.delete(key);
            }
        }
    }

    /**
     * Get or compute diff for a branch/file combination
     */
    async getDiff(branch: string, file: string): Promise<FileDiff | null> {
        const key = `${branch}:${file}`;

        // Check cache first
        const cached = this.cache.get(key);
        if (cached) {
            const fileDiff = cached.files.get(file);
            if (fileDiff) {
                return fileDiff;
            }
        }

        // Compute and cache
        const diffs = await this.git.getDiff(this.baseBranch, branch, file);
        if (diffs.length === 0) {
            return null;
        }

        const fileDiff = diffs[0];

        // Update or create branch diff entry
        let branchDiff = this.cache.get(key);
        if (!branchDiff) {
            branchDiff = {
                branch,
                base: this.baseBranch,
                baseCommit: this.baseCommit,
                files: new Map(),
                timestamp: Date.now(),
            };
            this.cache.set(key, branchDiff);
        }

        branchDiff.files.set(file, fileDiff);
        branchDiff.timestamp = Date.now();

        return fileDiff;
    }

    /**
     * Get all cached diffs for a specific file across all branches
     */
    getCachedDiffsForFile(file: string): Map<string, FileDiff> {
        const result = new Map<string, FileDiff>();

        for (const [key, branchDiff] of this.cache) {
            if (key.endsWith(`:${file}`)) {
                const fileDiff = branchDiff.files.get(file);
                if (fileDiff) {
                    result.set(branchDiff.branch, fileDiff);
                }
            }
        }

        return result;
    }

    /**
     * Update diff for a file that changed in a specific branch
     * Returns the new diff and all other branches that have diffs for this file
     */
    async onFileChange(branch: string, file: string): Promise<{
        newDiff: FileDiff | null;
        otherBranches: Map<string, FileDiff>;
    }> {
        // Invalidate old cache for this branch/file
        const key = `${branch}:${file}`;
        this.cache.delete(key);

        // Compute new diff
        const newDiff = await this.getDiff(branch, file);

        // Get all other cached diffs for this file
        const otherBranches = new Map<string, FileDiff>();
        for (const [k, branchDiff] of this.cache) {
            if (k !== key && k.endsWith(`:${file}`)) {
                const fd = branchDiff.files.get(file);
                if (fd) {
                    otherBranches.set(branchDiff.branch, fd);
                }
            }
        }

        return { newDiff, otherBranches };
    }

    /**
     * Get current base commit
     */
    getBaseCommit(): string {
        return this.baseCommit;
    }

    /**
     * Get cache stats
     */
    getStats(): { entries: number; branches: Set<string> } {
        const branches = new Set<string>();
        for (const [_, branchDiff] of this.cache) {
            branches.add(branchDiff.branch);
        }
        return { entries: this.cache.size, branches };
    }
}
