/**
 * Core type definitions for PBM
 */

// ============================================================================
// Git Types
// ============================================================================

export interface Worktree {
    path: string;
    branch: string;
    head: string;
    isMain: boolean;
}

export interface Hunk {
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
    content: string;
}

export interface FileDiff {
    file: string;
    hunks: Hunk[];
    additions: number;
    deletions: number;
}

export interface BranchDiff {
    branch: string;
    base: string;
    baseCommit: string;
    files: Map<string, FileDiff>;
    timestamp: number;
}

// ============================================================================
// Conflict Types
// ============================================================================

export interface LineConflict {
    type: 'line-overlap';
    file: string;
    branchA: string;
    branchB: string;
    linesA: [number, number];
    linesB: [number, number];
}

export interface FunctionConflict {
    type: 'function-overlap';
    file: string;
    branchA: string;
    branchB: string;
    functionName: string;
    kind: 'function' | 'arrow' | 'method' | 'type' | 'interface';
}

export type Conflict = LineConflict | FunctionConflict;

export interface ConflictEvent {
    id: string;
    timestamp: number;
    conflicts: Conflict[];
}

// ============================================================================
// Check API Types (for agents)
// ============================================================================

export interface CheckResult {
    file: string;
    safe: boolean;
    conflicts: CheckConflict[];
}

export interface CheckConflict {
    branch: string;
    functions: string[];
    lines: number[];
}

// ============================================================================
// WebSocket Event Types
// ============================================================================

export type WSEventType =
    | 'conflict'
    | 'resolved'
    | 'worktree-added'
    | 'worktree-removed'
    | 'status'
    | 'base-updated';

export interface WSEvent<T = unknown> {
    type: WSEventType;
    payload: T;
    timestamp: number;
}

export interface StatusPayload {
    watching: number;
    worktrees: string[];
    conflicts: number;
    baseBranch: string;
    baseCommit: string;
}

// ============================================================================
// Daemon Types
// ============================================================================

export interface DaemonConfig {
    repoPath: string;
    baseBranch: string;
    port: number;
    pollInterval: number;
}

export interface DaemonState {
    running: boolean;
    worktrees: Worktree[];
    conflicts: Conflict[];
    config: DaemonConfig;
}
