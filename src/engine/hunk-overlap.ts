/**
 * Hunk Overlap Detection - Line-based conflict detection
 * 
 * Compares diff hunks between branches to find overlapping line ranges.
 */

import type { Hunk, FileDiff, LineConflict } from './types.js';

/**
 * Check if two line ranges overlap
 */
function rangesOverlap(
    aStart: number, aEnd: number,
    bStart: number, bEnd: number
): boolean {
    return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Get the line range affected by a hunk
 */
function getHunkRange(hunk: Hunk): [number, number] {
    // Use newStart/newLines for the modified file's perspective
    const start = hunk.newStart;
    const end = hunk.newStart + Math.max(0, hunk.newLines - 1);
    return [start, end];
}

/**
 * Find overlapping hunks between two diffs
 */
export function findOverlappingHunks(
    file: string,
    branchA: string,
    diffA: FileDiff,
    branchB: string,
    diffB: FileDiff
): LineConflict[] {
    const conflicts: LineConflict[] = [];

    for (const hunkA of diffA.hunks) {
        const [aStart, aEnd] = getHunkRange(hunkA);

        for (const hunkB of diffB.hunks) {
            const [bStart, bEnd] = getHunkRange(hunkB);

            if (rangesOverlap(aStart, aEnd, bStart, bEnd)) {
                conflicts.push({
                    type: 'line-overlap',
                    file,
                    branchA,
                    branchB,
                    linesA: [aStart, aEnd],
                    linesB: [bStart, bEnd],
                });
            }
        }
    }

    return conflicts;
}

/**
 * Merge overlapping conflicts (for cleaner output)
 */
export function mergeConflicts(conflicts: LineConflict[]): LineConflict[] {
    if (conflicts.length === 0) return [];

    // Group by file + branch pair
    const grouped = new Map<string, LineConflict[]>();
    for (const c of conflicts) {
        const key = `${c.file}:${c.branchA}:${c.branchB}`;
        if (!grouped.has(key)) {
            grouped.set(key, []);
        }
        grouped.get(key)!.push(c);
    }

    // Merge line ranges within each group
    const merged: LineConflict[] = [];
    for (const [_, group] of grouped) {
        const first = group[0];
        const allLinesA = group.flatMap(c => [c.linesA[0], c.linesA[1]]);
        const allLinesB = group.flatMap(c => [c.linesB[0], c.linesB[1]]);

        merged.push({
            type: 'line-overlap',
            file: first.file,
            branchA: first.branchA,
            branchB: first.branchB,
            linesA: [Math.min(...allLinesA), Math.max(...allLinesA)],
            linesB: [Math.min(...allLinesB), Math.max(...allLinesB)],
        });
    }

    return merged;
}
