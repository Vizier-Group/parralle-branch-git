/**
 * Resolution types for Phase 2
 */

export interface FunctionVersion {
    branch: string;
    code: string;
    startLine: number;
    endLine: number;
}

export interface ConflictResolution {
    file: string;
    function: string;
    ours: FunctionVersion;
    theirs: FunctionVersion;
    base: FunctionVersion;
}

export interface ResolveResult {
    file: string;
    conflicts: ConflictResolution[];
}

export type ResolutionChoice = 'ours' | 'theirs' | 'apply';

export interface ResolutionRecord {
    file: string;
    function: string;
    resolvedAt: string;
    branches: [string, string];
    resolution: ResolutionChoice;
    baseCommit: string;
    appliedCode?: string;
}

export interface ResolutionLedger {
    version: 1;
    resolutions: ResolutionRecord[];
}

export interface ValidationStep {
    name: string;
    command: string;
    scope: 'file' | 'related' | 'project';
}

export interface ValidationResult {
    step: string;
    pass: boolean;
    errors?: string[];
    duration: number;
}

export interface ResolveApplyResult {
    status: 'applied' | 'validation_failed' | 'rolled_back' | 'error';
    function: string;
    file: string;
    validation?: ValidationResult[];
    error?: string;
}

export interface PBMConfig {
    validate?: {
        typecheck?: string;
        lint?: string;
        test?: string;
    };
    autofix?: boolean;
    maxRetries?: number;
}
