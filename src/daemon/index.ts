/**
 * PBM Daemon - Main entry point
 * 
 * Orchestrates worktree watching, conflict detection, and WebSocket server.
 */

import { WorktreeLifecycle } from './lifecycle.js';
import { PBMServer } from './server.js';
import { DiffCache } from '../engine/diff-cache.js';
import { ConflictDetector } from '../engine/conflict-detector.js';
import { createGitOps } from '../git/operations.js';
import type { DaemonConfig, DaemonState, Worktree, StatusPayload } from '../engine/types.js';

export class PBMDaemon {
    private config: DaemonConfig;
    private lifecycle: WorktreeLifecycle | null = null;
    private server: PBMServer | null = null;
    private diffCache: DiffCache | null = null;
    private detector: ConflictDetector | null = null;
    private running: boolean = false;

    constructor(config: Partial<DaemonConfig>) {
        this.config = {
            repoPath: config.repoPath || process.cwd(),
            baseBranch: config.baseBranch || 'main',
            port: config.port || 9876,
            pollInterval: config.pollInterval || 5000,
        };
    }

    /**
     * Start the daemon
     */
    async start(): Promise<void> {
        if (this.running) {
            throw new Error('Daemon is already running');
        }

        console.log(`[PBM] Starting daemon for ${this.config.repoPath}`);

        // Detect base branch
        const git = createGitOps(this.config.repoPath);
        try {
            this.config.baseBranch = await git.getBaseBranch();
        } catch {
            console.warn('[PBM] Could not detect base branch, using "main"');
        }

        // Initialize components
        this.diffCache = new DiffCache(this.config.repoPath, this.config.baseBranch);
        this.detector = new ConflictDetector(this.diffCache);
        this.lifecycle = new WorktreeLifecycle(this.config.repoPath, this.config.pollInterval);
        this.server = new PBMServer(this.config.port);

        // Wire up event handlers
        this.setupEventHandlers();

        // Start everything
        await this.diffCache.startBasePolling(this.config.pollInterval);
        await this.lifecycle.start();
        await this.server.start();

        this.running = true;
        console.log('[PBM] Daemon started');

        // Emit initial status
        this.emitStatus();
    }

    /**
     * Stop the daemon
     */
    async stop(): Promise<void> {
        if (!this.running) {
            return;
        }

        console.log('[PBM] Stopping daemon...');

        this.diffCache?.stopBasePolling();
        this.lifecycle?.stop();
        await this.server?.stop();

        this.diffCache = null;
        this.detector = null;
        this.lifecycle = null;
        this.server = null;
        this.running = false;

        console.log('[PBM] Daemon stopped');
    }

    /**
     * Setup event handlers between components
     */
    private setupEventHandlers(): void {
        if (!this.lifecycle || !this.detector || !this.server) return;

        // Worktree added
        this.lifecycle.on('worktree-added', (worktree: Worktree) => {
            console.log(`[PBM] Worktree added: ${worktree.branch} at ${worktree.path}`);
            this.detector!.registerWorktree(worktree.branch, worktree.path);
            this.server!.emitWorktreeAdded(worktree.path, worktree.branch);
            this.emitStatus();
        });

        // Worktree removed
        this.lifecycle.on('worktree-removed', (path: string) => {
            console.log(`[PBM] Worktree removed: ${path}`);
            // Find which branch was at this path
            const worktrees = this.lifecycle!.getWorktrees();
            for (const wt of worktrees) {
                if (wt.path === path) {
                    this.detector!.unregisterWorktree(wt.branch);
                    break;
                }
            }
            this.server!.emitWorktreeRemoved(path);
            this.emitStatus();
        });

        // File changed
        this.lifecycle.on('file-change', async (worktree: Worktree, file: string) => {
            console.log(`[PBM] File change: ${file} in ${worktree.branch}`);

            try {
                const conflicts = await this.detector!.onFileChange(worktree.branch, file);

                if (conflicts.length > 0) {
                    console.log(`[PBM] ${conflicts.length} conflict(s) detected in ${file}`);
                    this.server!.emitConflict(conflicts);
                }

                this.emitStatus();
            } catch (error) {
                console.error(`[PBM] Error processing file change:`, error);
            }
        });
    }

    /**
     * Emit current status
     */
    private emitStatus(): void {
        if (!this.lifecycle || !this.detector || !this.server || !this.diffCache) return;

        const stats = this.lifecycle.getStats();
        const conflictStats = this.detector.getStats();

        const status: StatusPayload = {
            watching: stats.watching,
            worktrees: stats.branches,
            conflicts: conflictStats.totalConflicts,
            baseBranch: this.config.baseBranch,
            baseCommit: this.diffCache.getBaseCommit(),
        };

        this.server.emitStatus(status);
    }

    /**
     * Check a file for conflicts (used by CLI)
     */
    async checkFile(file: string, branch: string): Promise<ReturnType<ConflictDetector['checkFile']>> {
        if (!this.detector) {
            throw new Error('Daemon not running');
        }
        return this.detector.checkFile(file, branch);
    }

    /**
     * Get all current conflicts
     */
    getConflicts(): ReturnType<ConflictDetector['getAllConflicts']> {
        if (!this.detector) {
            return [];
        }
        return this.detector.getAllConflicts();
    }

    /**
     * Get current state
     */
    getState(): DaemonState {
        return {
            running: this.running,
            worktrees: this.lifecycle?.getWorktrees() || [],
            conflicts: this.detector?.getAllConflicts() || [],
            config: this.config,
        };
    }

    /**
     * Check if daemon is running
     */
    isRunning(): boolean {
        return this.running;
    }
}

// Singleton instance for CLI
let daemonInstance: PBMDaemon | null = null;

export function getDaemon(): PBMDaemon | null {
    return daemonInstance;
}

export function createDaemon(config: Partial<DaemonConfig>): PBMDaemon {
    if (daemonInstance) {
        throw new Error('Daemon already exists');
    }
    daemonInstance = new PBMDaemon(config);
    return daemonInstance;
}

export function destroyDaemon(): void {
    daemonInstance = null;
}
