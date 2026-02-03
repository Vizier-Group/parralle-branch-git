/**
 * Unit tests for AST detector
 */

import { describe, it, expect } from 'vitest';
import { extractTouchedFunctions, detectFunctionConflicts } from '../src/engine/ast-detector.js';
import type { Hunk } from '../src/engine/types.js';

describe('extractTouchedFunctions', () => {
    it('extracts touched function declarations', async () => {
        const content = `
function foo() {
  return 1;
}

function bar() {
  return 2;
}
`;
        const hunks: Hunk[] = [{
            oldStart: 2,
            oldLines: 3,
            newStart: 2,
            newLines: 3,
            content: '',
        }];

        const touched = await extractTouchedFunctions(content, hunks);

        expect(touched.length).toBeGreaterThanOrEqual(1);
        expect(touched.some(t => t.name === 'foo')).toBe(true);
    });

    it('extracts arrow functions assigned to variables', async () => {
        const content = `
const handleClick = () => {
  console.log('clicked');
};

const handleSubmit = () => {
  console.log('submitted');
};
`;
        const hunks: Hunk[] = [{
            oldStart: 2,
            oldLines: 3,
            newStart: 2,
            newLines: 3,
            content: '',
        }];

        const touched = await extractTouchedFunctions(content, hunks);

        expect(touched.some(t => t.name === 'handleClick' && t.kind === 'arrow')).toBe(true);
    });

    it('handles TypeScript interfaces', async () => {
        const content = `
interface User {
  id: string;
  name: string;
}

interface Post {
  title: string;
}
`;
        const hunks: Hunk[] = [{
            oldStart: 2,
            oldLines: 4,
            newStart: 2,
            newLines: 4,
            content: '',
        }];

        const touched = await extractTouchedFunctions(content, hunks);

        expect(touched.some(t => t.name === 'User' && t.kind === 'interface')).toBe(true);
    });

    it('returns empty for non-function changes', async () => {
        const content = `
const x = 1;
const y = 2;

function foo() {
  return x + y;
}
`;
        const hunks: Hunk[] = [{
            oldStart: 2,
            oldLines: 2,
            newStart: 2,
            newLines: 2,
            content: '',
        }];

        const touched = await extractTouchedFunctions(content, hunks);

        // Should not include foo since changes are in variable declarations
        expect(touched.filter(t => t.kind === 'function')).toHaveLength(0);
    });
});

describe('detectFunctionConflicts', () => {
    it('detects overlapping function modifications', () => {
        const touchedA = [
            { name: 'validateUser', kind: 'function' as const, startLine: 10, endLine: 20 },
            { name: 'formatName', kind: 'function' as const, startLine: 25, endLine: 30 },
        ];

        const touchedB = [
            { name: 'validateUser', kind: 'function' as const, startLine: 10, endLine: 22 },
            { name: 'parseData', kind: 'function' as const, startLine: 40, endLine: 50 },
        ];

        const conflicts = detectFunctionConflicts('auth.ts', 'feature-a', touchedA, 'feature-b', touchedB);

        expect(conflicts).toHaveLength(1);
        expect(conflicts[0].functionName).toBe('validateUser');
    });

    it('returns empty for non-overlapping functions', () => {
        const touchedA = [
            { name: 'foo', kind: 'function' as const, startLine: 1, endLine: 10 },
        ];

        const touchedB = [
            { name: 'bar', kind: 'function' as const, startLine: 20, endLine: 30 },
        ];

        const conflicts = detectFunctionConflicts('utils.ts', 'a', touchedA, 'b', touchedB);

        expect(conflicts).toHaveLength(0);
    });
});
