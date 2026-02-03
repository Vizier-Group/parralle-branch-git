/**
 * Worktree Lifecycle Manager
 * 
 * Prevents watcher leaks by polling git worktree list
 * and reconciling watchers when worktrees are added/removed.
 */

import { watch, type FSWatcher } from 'fs';
import { EventEmitter } from 'events';
import { createGitOps, type GitOps } from '../git/operations.js';
import type { Worktree, WSEvent } from '../engine/types.js';

export interface LifecycleEvents {
    'worktree-added': (worktree: Worktree) => void;
    'worktree-removed': (path: string) => void;
    'file-change': (worktree: Worktree, file: string) => void;
}

export class WorktreeLifecycle extends EventEmitter {
    private git: GitOps;
    private watchers: Map<string, FSWatcher> = new Map();
    private worktrees: Map<string, Worktree> = new Map();
    private pollInterval: NodeJS.Timeout | null = null;
    private pollMs: number;

    constructor(repoPath: string, pollMs: number = 5000) {
        super();
        this.git = createGitOps(repoPath);
        this.pollMs = pollMs;
    }

    /**
     * Start the lifecycle manager
     */
    async start(): Promise<void> {
        // Initial discovery
        await this.reconcile();

        // Start polling
        this.pollInterval = setInterval(() => {
            this.reconcile().catch(console.error);
        }, this.pollMs);
    }

    /**
     * Stop the lifecycle manager
     */
    stop(): void {
        if (this.pollInterval) {
            clearInterval(this.pollInterval);
            this.pollInterval = null;
        }

        // Close all watchers
        for (const [path, watcher] of this.watchers) {
            watcher.close();
        }
        this.watchers.clear();
        this.worktrees.clear();
    }

    /**
     * Reconcile worktrees - add new watchers, remove stale ones
     */
    private async reconcile(): Promise<void> {
        const current = await this.git.getWorktrees();
        const currentPaths = new Set(current.map(w => w.path));

        // Remove stale watchers
        for (const [path, watcher] of this.watchers) {
            if (!currentPaths.has(path)) {
                watcher.close();
                this.watchers.delete(path);
                this.worktrees.delete(path);
                this.emit('worktree-removed', path);
            }
        }

        // Add new watchers
        for (const worktree of current) {
            if (!this.watchers.has(worktree.path)) {
                this.addWatcher(worktree);
                this.worktrees.set(worktree.path, worktree);
                this.emit('worktree-added', worktree);
            }
        }
    }

    /**
     * Create a watcher for a worktree
     */
    private addWatcher(worktree: Worktree): void {
        try {
            const watcher = watch(
                worktree.path,
                { recursive: true },
                (eventType, filename) => {
                    if (!filename) return;

                    // Ignore .git directory and common noise
                    if (
                        filename.startsWith('.git') ||
                        filename.includes('node_modules') ||
                        filename.endsWith('.swp') ||
                        filename.endsWith('~')
                    ) {
                        return;
                    }

                    this.emit('file-change', worktree, filename);
                }
            );

            this.watchers.set(worktree.path, watcher);
        } catch (error) {
            console.error(`Failed to watch ${worktree.path}:`, error);
        }
    }

    /**
     * Force a reconcile (useful for manual worktree operations)
     */
    async forceReconcile(): Promise<void> {
        await this.reconcile();
    }

    /**
     * Get all currently tracked worktrees
     */
    getWorktrees(): Worktree[] {
        return Array.from(this.worktrees.values());
    }

    /**
     * Get worktree by branch name
     */
    getWorktreeByBranch(branch: string): Worktree | undefined {
        for (const wt of this.worktrees.values()) {
            if (wt.branch === branch) {
                return wt;
            }
        }
        return undefined;
    }

    /**
     * Get stats
     */
    getStats(): { watching: number; branches: string[] } {
        return {
            watching: this.worktrees.size,
            branches: Array.from(this.worktrees.values()).map(w => w.branch),
        };
    }
}
