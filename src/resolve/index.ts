/**
 * Resolution orchestrator - main entry point for pbm resolve
 */

import { readFile } from 'fs/promises';
import { join } from 'path';
import { createGitOps } from '../git/operations.js';
import { extractTouchedFunctions } from '../engine/ast-detector.js';
import { patchFile, rollbackPatch } from './patcher.js';
import { runValidation, validationPassed, loadConfig } from './validator.js';
import { Ledger } from './ledger.js';
import type {
    ConflictResolution,
    ResolveResult,
    ResolveApplyResult,
    FunctionVersion,
    ResolutionChoice,
} from './types.js';

export class Resolver {
    private repoPath: string;
    private baseBranch: string;
    private ledger: Ledger;

    constructor(repoPath: string, baseBranch: string) {
        this.repoPath = repoPath;
        this.baseBranch = baseBranch;
        this.ledger = new Ledger(repoPath);
    }

    /**
     * Get conflicting versions of functions in a file
     */
    async getConflicts(
        file: string,
        currentBranch: string
    ): Promise<ResolveResult> {
        const git = createGitOps(this.repoPath);
        const worktrees = await git.getWorktrees();
        const conflicts: ConflictResolution[] = [];

        // Get current branch worktree path
        const currentWorktree = worktrees.find(w => w.branch === currentBranch);
        if (!currentWorktree) {
            return { file, conflicts: [] };
        }

        // Get base version of file
        const baseContent = await this.getFileAtCommit(file, this.baseBranch);

        // Get current branch's version
        const oursPath = join(currentWorktree.path, file);
        const oursContent = await readFile(oursPath, 'utf-8').catch(() => '');

        // Get our diff hunks
        const oursDiff = await git.getDiff(this.baseBranch, currentBranch, file);
        const oursTouched = oursDiff.length > 0
            ? await extractTouchedFunctions(oursContent, oursDiff[0].hunks)
            : [];

        // Compare with other worktrees
        for (const wt of worktrees) {
            if (wt.branch === currentBranch || wt.branch === this.baseBranch) continue;
            if (wt.isMain) continue;

            // Get their version
            const theirsPath = join(wt.path, file);
            const theirsContent = await readFile(theirsPath, 'utf-8').catch(() => '');

            // Get their diff hunks
            const theirsDiff = await git.getDiff(this.baseBranch, wt.branch, file);
            const theirsTouched = theirsDiff.length > 0
                ? await extractTouchedFunctions(theirsContent, theirsDiff[0].hunks)
                : [];

            // Find overlapping functions
            for (const ours of oursTouched) {
                const theirs = theirsTouched.find(t => t.name === ours.name);
                if (!theirs) continue;

                // Check if already resolved
                await this.ledger.load();
                if (this.ledger.isResolved(file, ours.name, [currentBranch, wt.branch])) {
                    continue;
                }

                // Extract the actual code for each version
                const baseFunc = this.extractFunction(baseContent, ours.name);
                const oursFunc = this.extractFunctionByRange(oursContent, ours.startLine, ours.endLine);
                const theirsFunc = this.extractFunctionByRange(theirsContent, theirs.startLine, theirs.endLine);

                conflicts.push({
                    file,
                    function: ours.name,
                    ours: {
                        branch: currentBranch,
                        code: oursFunc,
                        startLine: ours.startLine,
                        endLine: ours.endLine,
                    },
                    theirs: {
                        branch: wt.branch,
                        code: theirsFunc,
                        startLine: theirs.startLine,
                        endLine: theirs.endLine,
                    },
                    base: {
                        branch: this.baseBranch,
                        code: baseFunc,
                        startLine: 0,
                        endLine: 0,
                    },
                });
            }
        }

        return { file, conflicts };
    }

    /**
     * Apply a resolution
     */
    async applyResolution(
        file: string,
        functionName: string,
        choice: ResolutionChoice,
        conflicts: ConflictResolution[],
        appliedCode?: string
    ): Promise<ResolveApplyResult> {
        const conflict = conflicts.find(c => c.function === functionName);
        if (!conflict) {
            return {
                status: 'error',
                function: functionName,
                file,
                error: `No conflict found for function "${functionName}"`,
            };
        }

        // Determine which code to apply
        let newCode: string;
        if (choice === 'ours') {
            // Keep current, no patch needed, just record
            await this.ledger.load();
            await this.ledger.record(
                file,
                functionName,
                [conflict.ours.branch, conflict.theirs.branch],
                'ours',
                await this.getBaseCommit()
            );
            return {
                status: 'applied',
                function: functionName,
                file,
            };
        } else if (choice === 'theirs') {
            newCode = conflict.theirs.code;
        } else if (choice === 'apply' && appliedCode) {
            newCode = appliedCode;
        } else {
            return {
                status: 'error',
                function: functionName,
                file,
                error: 'No code provided for apply resolution',
            };
        }

        // Get the file path in current worktree
        const git = createGitOps(this.repoPath);
        const worktrees = await git.getWorktrees();
        const currentWorktree = worktrees.find(w => w.branch === conflict.ours.branch);
        if (!currentWorktree) {
            return {
                status: 'error',
                function: functionName,
                file,
                error: 'Current worktree not found',
            };
        }

        const filePath = join(currentWorktree.path, file);

        // Patch the file
        const patchResult = await patchFile(filePath, {
            functionName,
            startLine: conflict.ours.startLine,
            endLine: conflict.ours.endLine,
        }, newCode);

        if (!patchResult.success) {
            return {
                status: 'error',
                function: functionName,
                file,
                error: patchResult.error,
            };
        }

        // Run validation
        const config = await loadConfig(this.repoPath);
        const validation = await runValidation(currentWorktree.path, file, config);

        if (!validationPassed(validation)) {
            // Rollback
            await rollbackPatch(filePath, patchResult.originalContent);
            return {
                status: 'rolled_back',
                function: functionName,
                file,
                validation,
            };
        }

        // Record the resolution
        await this.ledger.load();
        await this.ledger.record(
            file,
            functionName,
            [conflict.ours.branch, conflict.theirs.branch],
            choice,
            await this.getBaseCommit(),
            appliedCode
        );

        return {
            status: 'applied',
            function: functionName,
            file,
            validation,
        };
    }

    /**
     * Get file content at a specific commit/branch
     */
    private async getFileAtCommit(file: string, ref: string): Promise<string> {
        try {
            const git = createGitOps(this.repoPath);
            return await git.getFileAtRef(file, ref);
        } catch {
            return '';
        }
    }

    /**
     * Get current base commit hash
     */
    private async getBaseCommit(): Promise<string> {
        const git = createGitOps(this.repoPath);
        return git.getCommitHash(this.baseBranch);
    }

    /**
     * Extract function by line range
     */
    private extractFunctionByRange(content: string, start: number, end: number): string {
        const lines = content.split('\n');
        return lines.slice(start - 1, end).join('\n');
    }

    /**
     * Extract function by name (simple regex approach)
     */
    private extractFunction(content: string, name: string): string {
        // Match function name() { ... } or const name = () => { ... }
        const patterns = [
            new RegExp(`function\\s+${name}\\s*\\([^)]*\\)\\s*(?::\\s*[^{]+)?\\s*\\{[^}]*(?:\\{[^}]*\\}[^}]*)*\\}`, 's'),
            new RegExp(`(?:const|let|var)\\s+${name}\\s*=\\s*(?:async\\s*)?\\([^)]*\\)\\s*(?::\\s*[^=]+)?=>\\s*\\{[^}]*(?:\\{[^}]*\\}[^}]*)*\\}`, 's'),
        ];

        for (const pattern of patterns) {
            const match = content.match(pattern);
            if (match) return match[0];
        }

        return `// Function "${name}" not found in base`;
    }
}

export function createResolver(repoPath: string, baseBranch: string): Resolver {
    return new Resolver(repoPath, baseBranch);
}
