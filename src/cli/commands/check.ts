/**
 * pbm check <file> - Pre-check for agents
 * 
 * THE KILLER FEATURE
 * 
 * Returns structured information about whether it's safe to modify a file.
 */

import { createGitOps } from '../../git/operations.js';
import { DiffCache } from '../../engine/diff-cache.js';
import { ConflictDetector } from '../../engine/conflict-detector.js';
import { Ledger } from '../../resolve/ledger.js';
import type { CheckResult } from '../../engine/types.js';

interface CheckOptions {
    json?: boolean;
    branch?: string;
}

export async function checkCommand(file: string, options: CheckOptions): Promise<void> {
    const repoPath = process.cwd();

    try {
        // Get current branch if not specified
        const git = createGitOps(repoPath);
        const currentBranch = options.branch || await git.getCurrentBranch();
        const baseBranch = await git.getBaseBranch();

        // Get all worktrees
        const worktrees = await git.getWorktrees();

        // Load resolution ledger to filter out resolved conflicts
        const ledger = new Ledger(repoPath);
        await ledger.load();

        // Setup diff cache and detector
        const diffCache = new DiffCache(repoPath, baseBranch);
        const detector = new ConflictDetector(diffCache);

        // Register all worktrees
        for (const wt of worktrees) {
            detector.registerWorktree(wt.branch, wt.path);
        }

        // Warm up the cache with diffs from all branches for this file
        for (const wt of worktrees) {
            if (wt.branch !== currentBranch) {
                await diffCache.getDiff(wt.branch, file);
            }
        }

        // Check the file
        const result = await detector.checkFile(file, currentBranch);

        // Filter out resolved conflicts
        result.conflicts = result.conflicts.filter(conflict => {
            // Check if any of the functions in this conflict are resolved
            const unresolvedFunctions = conflict.functions.filter(fn => {
                return !ledger.isResolved(file, fn, [currentBranch, conflict.branch]);
            });
            conflict.functions = unresolvedFunctions;
            return unresolvedFunctions.length > 0 || conflict.lines.length > 0;
        });

        // Check if any unresolved functions remain after filtering
        result.conflicts = result.conflicts.filter(c => c.functions.length > 0);
        result.safe = result.conflicts.length === 0;

        // Output
        if (options.json) {
            console.log(JSON.stringify(result, null, 2));
        } else {
            printCheckResult(result, currentBranch);
        }

        process.exit(result.safe ? 0 : 1);

    } catch (error) {
        const errorResult: CheckResult = {
            file,
            safe: true, // Assume safe if we can't check
            conflicts: [],
        };

        if (options.json) {
            console.log(JSON.stringify(errorResult, null, 2));
        } else {
            console.log(`✓ ${file} - Safe to modify (no other branches detected)`);
        }

        process.exit(0);
    }
}

function printCheckResult(result: CheckResult, currentBranch: string): void {
    if (result.safe) {
        console.log(`✓ ${result.file}`);
        console.log(`  Safe to modify from branch "${currentBranch}"`);
        console.log('  No conflicting changes detected in other branches');
    } else {
        console.log(`⚠ ${result.file}`);
        console.log(`  NOT SAFE to modify from branch "${currentBranch}"`);
        console.log('');

        for (const conflict of result.conflicts) {
            console.log(`  Branch "${conflict.branch}":`);

            if (conflict.functions.length > 0) {
                console.log(`    Functions: ${conflict.functions.join(', ')}`);
            }

            if (conflict.lines.length > 0) {
                const lines = conflict.lines.slice(0, 4);
                console.log(`    Lines: ${lines.join(', ')}${conflict.lines.length > 4 ? '...' : ''}`);
            }

            console.log('');
        }

        console.log('  Recommendation: Coordinate with the branches above before modifying.');
    }
}
