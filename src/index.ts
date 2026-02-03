/**
 * PBM - Parallel Branch Monitor
 * 
 * Main export for programmatic usage
 */

export { PBMDaemon, createDaemon, getDaemon, destroyDaemon } from './daemon/index.js';
export { DiffCache } from './engine/diff-cache.js';
export { ConflictDetector } from './engine/conflict-detector.js';
export { createGitOps, GitOps } from './git/operations.js';
export * from './engine/types.js';
