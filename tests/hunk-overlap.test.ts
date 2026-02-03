/**
 * Unit tests for hunk overlap detection
 */

import { describe, it, expect } from 'vitest';
import { findOverlappingHunks, mergeConflicts } from '../src/engine/hunk-overlap.js';
import type { FileDiff, Hunk } from '../src/engine/types.js';

function createDiff(hunks: Array<{ start: number; lines: number }>): FileDiff {
    return {
        file: 'test.ts',
        hunks: hunks.map(h => ({
            oldStart: h.start,
            oldLines: h.lines,
            newStart: h.start,
            newLines: h.lines,
            content: '',
        })),
        additions: 0,
        deletions: 0,
    };
}

describe('findOverlappingHunks', () => {
    it('detects overlapping line ranges', () => {
        const diffA = createDiff([{ start: 10, lines: 5 }]); // lines 10-14
        const diffB = createDiff([{ start: 12, lines: 5 }]); // lines 12-16

        const conflicts = findOverlappingHunks('test.ts', 'branchA', diffA, 'branchB', diffB);

        expect(conflicts).toHaveLength(1);
        expect(conflicts[0].type).toBe('line-overlap');
        expect(conflicts[0].branchA).toBe('branchA');
        expect(conflicts[0].branchB).toBe('branchB');
    });

    it('returns empty for non-overlapping ranges', () => {
        const diffA = createDiff([{ start: 10, lines: 5 }]); // lines 10-14
        const diffB = createDiff([{ start: 20, lines: 5 }]); // lines 20-24

        const conflicts = findOverlappingHunks('test.ts', 'branchA', diffA, 'branchB', diffB);

        expect(conflicts).toHaveLength(0);
    });

    it('detects adjacent but touching ranges', () => {
        const diffA = createDiff([{ start: 10, lines: 5 }]); // lines 10-14
        const diffB = createDiff([{ start: 14, lines: 5 }]); // lines 14-18

        const conflicts = findOverlappingHunks('test.ts', 'branchA', diffA, 'branchB', diffB);

        expect(conflicts).toHaveLength(1); // Line 14 overlaps
    });

    it('handles multiple hunks', () => {
        const diffA = createDiff([
            { start: 10, lines: 5 },
            { start: 50, lines: 5 },
        ]);
        const diffB = createDiff([
            { start: 12, lines: 3 },
            { start: 52, lines: 3 },
        ]);

        const conflicts = findOverlappingHunks('test.ts', 'branchA', diffA, 'branchB', diffB);

        expect(conflicts).toHaveLength(2);
    });
});

describe('mergeConflicts', () => {
    it('merges conflicts for same file and branches', () => {
        const diffA = createDiff([
            { start: 10, lines: 2 },
            { start: 15, lines: 2 },
        ]);
        const diffB = createDiff([
            { start: 11, lines: 2 },
            { start: 16, lines: 2 },
        ]);

        const conflicts = findOverlappingHunks('test.ts', 'branchA', diffA, 'branchB', diffB);
        const merged = mergeConflicts(conflicts);

        expect(merged).toHaveLength(1);
        expect(merged[0].linesA[0]).toBe(10);
        expect(merged[0].linesA[1]).toBe(16);
    });
});
