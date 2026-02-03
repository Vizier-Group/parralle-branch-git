/**
 * AST-Aware Conflict Detection for TypeScript
 * 
 * Detects function-level conflicts by extracting which functions
 * were touched by each branch's diff.
 * 
 * Covers:
 * - Function declarations
 * - Arrow functions (assigned to variables)
 * - Class methods
 * - Type/interface definitions
 */

import type { Hunk, FunctionConflict } from './types.js';

// Types for AST nodes (simplified, using @typescript-eslint/parser structure)
interface Position {
    line: number;
    column: number;
}

interface SourceLocation {
    start: Position;
    end: Position;
}

interface BaseNode {
    type: string;
    loc: SourceLocation;
}

interface Identifier {
    name: string;
}

interface FunctionDeclaration extends BaseNode {
    type: 'FunctionDeclaration';
    id: Identifier;
}

interface VariableDeclarator extends BaseNode {
    type: 'VariableDeclarator';
    id: Identifier;
    init: BaseNode | null;
}

interface MethodDefinition extends BaseNode {
    type: 'MethodDefinition';
    key: Identifier;
}

interface TSTypeAliasDeclaration extends BaseNode {
    type: 'TSTypeAliasDeclaration';
    id: Identifier;
}

interface TSInterfaceDeclaration extends BaseNode {
    type: 'TSInterfaceDeclaration';
    id: Identifier;
}

export interface FunctionTouch {
    name: string;
    kind: 'function' | 'arrow' | 'method' | 'type' | 'interface';
    startLine: number;
    endLine: number;
}

/**
 * Extract touched functions from file content based on diff hunks
 * 
 * @param fileContent - Full file content (to parse AST)
 * @param hunks - Diff hunks showing what changed
 * @returns List of functions that were modified
 */
export async function extractTouchedFunctions(
    fileContent: string,
    hunks: Hunk[]
): Promise<FunctionTouch[]> {
    // Dynamic import to avoid requiring the parser when not needed
    let parser: typeof import('@typescript-eslint/parser');
    try {
        parser = await import('@typescript-eslint/parser');
    } catch {
        // Parser not available, skip AST analysis
        return [];
    }

    // Get all changed lines
    const changedLines = new Set<number>();
    for (const hunk of hunks) {
        for (let i = 0; i < hunk.newLines; i++) {
            changedLines.add(hunk.newStart + i);
        }
    }

    // Parse the file
    let ast: { body: BaseNode[] };
    try {
        ast = parser.parse(fileContent, {
            sourceType: 'module',
            ecmaFeatures: { jsx: true },
        }) as unknown as { body: BaseNode[] };
    } catch {
        // Parse error, skip AST analysis
        return [];
    }

    const touched: FunctionTouch[] = [];

    // Walk the AST and find touched functions
    function visit(node: BaseNode) {
        if (!node || !node.loc) return;

        const nodeLines = range(node.loc.start.line, node.loc.end.line);
        const isTouched = nodeLines.some(l => changedLines.has(l));

        if (!isTouched) return;

        switch (node.type) {
            case 'FunctionDeclaration': {
                const fn = node as FunctionDeclaration;
                if (fn.id) {
                    touched.push({
                        name: fn.id.name,
                        kind: 'function',
                        startLine: fn.loc.start.line,
                        endLine: fn.loc.end.line,
                    });
                }
                break;
            }

            case 'VariableDeclarator': {
                const vd = node as VariableDeclarator;
                if (vd.init && (vd.init.type === 'ArrowFunctionExpression' || vd.init.type === 'FunctionExpression')) {
                    touched.push({
                        name: vd.id.name,
                        kind: 'arrow',
                        startLine: node.loc.start.line,
                        endLine: node.loc.end.line,
                    });
                }
                break;
            }

            case 'MethodDefinition': {
                const md = node as MethodDefinition;
                if (md.key) {
                    touched.push({
                        name: md.key.name,
                        kind: 'method',
                        startLine: md.loc.start.line,
                        endLine: md.loc.end.line,
                    });
                }
                break;
            }

            case 'TSTypeAliasDeclaration': {
                const ta = node as TSTypeAliasDeclaration;
                touched.push({
                    name: ta.id.name,
                    kind: 'type',
                    startLine: ta.loc.start.line,
                    endLine: ta.loc.end.line,
                });
                break;
            }

            case 'TSInterfaceDeclaration': {
                const id = node as TSInterfaceDeclaration;
                touched.push({
                    name: id.id.name,
                    kind: 'interface',
                    startLine: id.loc.start.line,
                    endLine: id.loc.end.line,
                });
                break;
            }
        }

        // Recurse into child nodes
        for (const key of Object.keys(node)) {
            const child = (node as unknown as Record<string, unknown>)[key];
            if (Array.isArray(child)) {
                for (const c of child) {
                    if (c && typeof c === 'object' && 'type' in c) {
                        visit(c as BaseNode);
                    }
                }
            } else if (child && typeof child === 'object' && 'type' in child) {
                visit(child as BaseNode);
            }
        }
    }

    for (const node of ast.body) {
        visit(node);
    }

    return touched;
}

/**
 * Detect function-level conflicts between two branches
 */
export function detectFunctionConflicts(
    file: string,
    branchA: string,
    touchedA: FunctionTouch[],
    branchB: string,
    touchedB: FunctionTouch[]
): FunctionConflict[] {
    const conflicts: FunctionConflict[] = [];

    for (const a of touchedA) {
        const matching = touchedB.find(b => b.name === a.name);
        if (matching) {
            conflicts.push({
                type: 'function-overlap',
                file,
                branchA,
                branchB,
                functionName: a.name,
                kind: a.kind,
            });
        }
    }

    return conflicts;
}

/**
 * Helper to create a range of numbers
 */
function range(start: number, end: number): number[] {
    const result: number[] = [];
    for (let i = start; i <= end; i++) {
        result.push(i);
    }
    return result;
}
