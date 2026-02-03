/**
 * Surgical function patcher
 * 
 * Replaces a single function in a file while preserving everything else.
 * Uses regex-based approach for reliability (AST manipulation can break formatting).
 */

import { readFile, writeFile } from 'fs/promises';

export interface PatchTarget {
    functionName: string;
    startLine: number;
    endLine: number;
}

export interface PatchResult {
    success: boolean;
    originalContent: string;
    patchedContent?: string;
    error?: string;
}

/**
 * Extract a function from file content by line range
 */
export function extractFunctionByLines(
    content: string,
    startLine: number,
    endLine: number
): string {
    const lines = content.split('\n');
    return lines.slice(startLine - 1, endLine).join('\n');
}

/**
 * Replace lines in content
 */
export function replaceLines(
    content: string,
    startLine: number,
    endLine: number,
    replacement: string
): string {
    const lines = content.split('\n');
    const before = lines.slice(0, startLine - 1);
    const after = lines.slice(endLine);

    return [...before, replacement, ...after].join('\n');
}

/**
 * Patch a file by replacing a function
 */
export async function patchFile(
    filePath: string,
    target: PatchTarget,
    newCode: string
): Promise<PatchResult> {
    try {
        const originalContent = await readFile(filePath, 'utf-8');

        // Validate the target exists
        const existingCode = extractFunctionByLines(
            originalContent,
            target.startLine,
            target.endLine
        );

        if (!existingCode.includes(target.functionName)) {
            return {
                success: false,
                originalContent,
                error: `Function "${target.functionName}" not found at lines ${target.startLine}-${target.endLine}`,
            };
        }

        // Apply the patch
        const patchedContent = replaceLines(
            originalContent,
            target.startLine,
            target.endLine,
            newCode
        );

        // Write the patched content
        await writeFile(filePath, patchedContent, 'utf-8');

        return {
            success: true,
            originalContent,
            patchedContent,
        };
    } catch (error) {
        return {
            success: false,
            originalContent: '',
            error: error instanceof Error ? error.message : 'Unknown error',
        };
    }
}

/**
 * Rollback a patch by restoring original content
 */
export async function rollbackPatch(
    filePath: string,
    originalContent: string
): Promise<void> {
    await writeFile(filePath, originalContent, 'utf-8');
}
