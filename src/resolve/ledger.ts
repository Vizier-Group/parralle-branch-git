/**
 * Resolution ledger - tracks resolved conflicts
 */

import { readFile, writeFile, mkdir } from 'fs/promises';
import { join, dirname } from 'path';
import type { ResolutionLedger, ResolutionRecord, ResolutionChoice } from './types.js';

const LEDGER_DIR = '.pbm';
const LEDGER_FILE = 'resolutions.json';

export class Ledger {
    private repoPath: string;
    private ledgerPath: string;
    private data: ResolutionLedger;

    constructor(repoPath: string) {
        this.repoPath = repoPath;
        this.ledgerPath = join(repoPath, LEDGER_DIR, LEDGER_FILE);
        this.data = { version: 1, resolutions: [] };
    }

    /**
     * Load ledger from disk
     */
    async load(): Promise<void> {
        try {
            const content = await readFile(this.ledgerPath, 'utf-8');
            this.data = JSON.parse(content);
        } catch {
            // File doesn't exist or is invalid, use empty ledger
            this.data = { version: 1, resolutions: [] };
        }
    }

    /**
     * Save ledger to disk
     */
    async save(): Promise<void> {
        await mkdir(dirname(this.ledgerPath), { recursive: true });
        await writeFile(this.ledgerPath, JSON.stringify(this.data, null, 2), 'utf-8');
    }

    /**
     * Record a resolution
     */
    async record(
        file: string,
        functionName: string,
        branches: [string, string],
        resolution: ResolutionChoice,
        baseCommit: string,
        appliedCode?: string
    ): Promise<void> {
        // Remove existing resolution for this file/function
        this.data.resolutions = this.data.resolutions.filter(
            r => !(r.file === file && r.function === functionName)
        );

        // Add new resolution
        const record: ResolutionRecord = {
            file,
            function: functionName,
            resolvedAt: new Date().toISOString(),
            branches,
            resolution,
            baseCommit,
            ...(appliedCode && { appliedCode }),
        };

        this.data.resolutions.push(record);
        await this.save();
    }

    /**
     * Check if a conflict was already resolved
     */
    isResolved(file: string, functionName: string, branches: [string, string]): boolean {
        return this.data.resolutions.some(
            r =>
                r.file === file &&
                r.function === functionName &&
                r.branches.includes(branches[0]) &&
                r.branches.includes(branches[1])
        );
    }

    /**
     * Get resolution for a file/function
     */
    getResolution(file: string, functionName: string): ResolutionRecord | undefined {
        return this.data.resolutions.find(
            r => r.file === file && r.function === functionName
        );
    }

    /**
     * Clear resolution when code changes after resolution
     */
    async clearResolution(file: string, functionName: string): Promise<void> {
        this.data.resolutions = this.data.resolutions.filter(
            r => !(r.file === file && r.function === functionName)
        );
        await this.save();
    }

    /**
     * Get all resolutions
     */
    getAll(): ResolutionRecord[] {
        return this.data.resolutions;
    }
}
