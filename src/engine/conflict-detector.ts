/**
 * Main Conflict Detector - Orchestrates line-based and AST-aware detection
 */

import type { Conflict, FileDiff, LineConflict, FunctionConflict, CheckResult, CheckConflict } from './types.js';
import { DiffCache } from './diff-cache.js';
import { findOverlappingHunks, mergeConflicts } from './hunk-overlap.js';
import { extractTouchedFunctions, detectFunctionConflicts, type FunctionTouch } from './ast-detector.js';
import { readFile } from 'fs/promises';
import { join } from 'path';

export class ConflictDetector {
    private diffCache: DiffCache;
    private conflicts: Map<string, Conflict[]> = new Map();
    private worktreePaths: Map<string, string> = new Map(); // branch -> worktree path

    constructor(diffCache: DiffCache) {
        this.diffCache = diffCache;
    }

    /**
     * Register a worktree path for a branch
     */
    registerWorktree(branch: string, path: string): void {
        this.worktreePaths.set(branch, path);
    }

    /**
     * Unregister a worktree
     */
    unregisterWorktree(branch: string): void {
        this.worktreePaths.delete(branch);
    }

    /**
     * Handle a file change in a branch
     * Detects conflicts with all other tracked branches
     */
    async onFileChange(branch: string, file: string): Promise<Conflict[]> {
        const { newDiff, otherBranches } = await this.diffCache.onFileChange(branch, file);

        if (!newDiff) {
            // No diff for this file in this branch
            this.clearConflicts(file, branch);
            return [];
        }

        const newConflicts: Conflict[] = [];

        for (const [otherBranch, otherDiff] of otherBranches) {
            // Line-based detection
            const lineConflicts = findOverlappingHunks(file, branch, newDiff, otherBranch, otherDiff);
            newConflicts.push(...lineConflicts);

            // AST-aware detection for TypeScript files
            if (file.endsWith('.ts') || file.endsWith('.tsx')) {
                const funcConflicts = await this.detectFunctionConflicts(
                    file, branch, newDiff, otherBranch, otherDiff
                );
                newConflicts.push(...funcConflicts);
            }
        }

        // Store conflicts
        const key = this.conflictKey(file, branch);
        this.conflicts.set(key, newConflicts);

        return newConflicts;
    }

    /**
     * Detect function-level conflicts using AST
     */
    private async detectFunctionConflicts(
        file: string,
        branchA: string,
        diffA: FileDiff,
        branchB: string,
        diffB: FileDiff
    ): Promise<FunctionConflict[]> {
        const pathA = this.worktreePaths.get(branchA);
        const pathB = this.worktreePaths.get(branchB);

        if (!pathA || !pathB) {
            return [];
        }

        try {
            // Read file content from each worktree
            const contentA = await readFile(join(pathA, file), 'utf-8');
            const contentB = await readFile(join(pathB, file), 'utf-8');

            // Extract touched functions from each
            const touchedA = await extractTouchedFunctions(contentA, diffA.hunks);
            const touchedB = await extractTouchedFunctions(contentB, diffB.hunks);

            // Find overlapping functions
            return detectFunctionConflicts(file, branchA, touchedA, branchB, touchedB);
        } catch {
            // File read or parse error
            return [];
        }
    }

    /**
     * Check a specific file for conflicts (used by pbm check)
     */
    async checkFile(file: string, currentBranch: string): Promise<CheckResult> {
        const result: CheckResult = {
            file,
            safe: true,
            conflicts: [],
        };

        // Get all cached diffs for this file
        const allDiffs = this.diffCache.getCachedDiffsForFile(file);

        // Get current branch's diff
        const currentDiff = await this.diffCache.getDiff(currentBranch, file);

        for (const [otherBranch, otherDiff] of allDiffs) {
            if (otherBranch === currentBranch) continue;

            const conflict: CheckConflict = {
                branch: otherBranch,
                functions: [],
                lines: [],
            };

            // Line overlap
            if (currentDiff) {
                const lineConflicts = findOverlappingHunks(file, currentBranch, currentDiff, otherBranch, otherDiff);
                for (const lc of lineConflicts) {
                    conflict.lines.push(lc.linesB[0], lc.linesB[1]);
                }
            }

            // Function overlap
            const pathCurrent = this.worktreePaths.get(currentBranch);
            const pathOther = this.worktreePaths.get(otherBranch);

            if (pathCurrent && pathOther) {
                try {
                    const contentOther = await readFile(join(pathOther, file), 'utf-8');
                    const touchedOther = await extractTouchedFunctions(contentOther, otherDiff.hunks);
                    conflict.functions = touchedOther.map(f => f.name);
                } catch {
                    // Ignore read errors
                }
            }

            if (conflict.lines.length > 0 || conflict.functions.length > 0) {
                result.safe = false;
                result.conflicts.push(conflict);
            }
        }

        return result;
    }

    /**
     * Get all current conflicts
     */
    getAllConflicts(): Conflict[] {
        const all: Conflict[] = [];
        for (const conflicts of this.conflicts.values()) {
            all.push(...conflicts);
        }
        return all;
    }

    /**
     * Get conflicts for a specific file
     */
    getFileConflicts(file: string): Conflict[] {
        const all: Conflict[] = [];
        for (const [key, conflicts] of this.conflicts) {
            if (key.startsWith(`${file}:`)) {
                all.push(...conflicts);
            }
        }
        return all;
    }

    /**
     * Clear conflicts for a file/branch
     */
    private clearConflicts(file: string, branch: string): void {
        const key = this.conflictKey(file, branch);
        this.conflicts.delete(key);
    }

    /**
     * Generate conflict key
     */
    private conflictKey(file: string, branch: string): string {
        return `${file}:${branch}`;
    }

    /**
     * Get conflict stats
     */
    getStats(): { totalConflicts: number; filesAffected: number } {
        const files = new Set<string>();
        let total = 0;

        for (const [key, conflicts] of this.conflicts) {
            const file = key.split(':')[0];
            files.add(file);
            total += conflicts.length;
        }

        return { totalConflicts: total, filesAffected: files.size };
    }
}
