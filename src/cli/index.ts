#!/usr/bin/env node
/**
 * PBM CLI - Main entry point
 */

import { Command } from 'commander';
import { startCommand } from './commands/start.js';
import { stopCommand } from './commands/stop.js';
import { statusCommand } from './commands/status.js';
import { conflictsCommand } from './commands/conflicts.js';
import { checkCommand } from './commands/check.js';
import { resolveCommand } from './commands/resolve.js';
import { worktreeAddCommand, worktreeRemoveCommand, worktreeListCommand } from './commands/worktree.js';

const program = new Command();

program
    .name('pbm')
    .description('Parallel Branch Monitor - Real-time multi-branch conflict detection')
    .version('0.1.0');

program
    .command('start')
    .description('Start the PBM daemon')
    .option('-r, --repo <path>', 'Repository path', process.cwd())
    .option('-p, --port <number>', 'WebSocket port', '9876')
    .option('--poll <ms>', 'Poll interval in milliseconds', '5000')
    .action(startCommand);

program
    .command('stop')
    .description('Stop the PBM daemon')
    .action(stopCommand);

program
    .command('status')
    .description('Show daemon status')
    .option('--json', 'Output as JSON')
    .action(statusCommand);

program
    .command('conflicts')
    .description('List all active conflicts')
    .option('--json', 'Output as JSON')
    .action(conflictsCommand);

program
    .command('check <file>')
    .description('Check a file for conflicts (for agents)')
    .option('--json', 'Output as JSON')
    .option('-b, --branch <name>', 'Current branch name')
    .action(checkCommand);

program
    .command('resolve <file>')
    .description('Show and apply conflict resolutions')
    .option('--json', 'Output as JSON')
    .option('--accept <choice>', 'Accept ours or theirs')
    .option('--apply <code>', 'Apply custom merged code')
    .option('--function <name>', 'Target function name')
    .option('--validate', 'Run validation after applying')
    .action(resolveCommand);

// Worktree subcommands
const worktree = program
    .command('worktree')
    .description('Manage git worktrees');

worktree
    .command('add <branch>')
    .description('Create a worktree for a branch')
    .option('-p, --path <dir>', 'Custom path for worktree')
    .action(worktreeAddCommand);

worktree
    .command('remove <branch>')
    .description('Remove a worktree by branch name')
    .action(worktreeRemoveCommand);

worktree
    .command('list')
    .description('List all worktrees')
    .action(worktreeListCommand);

program.parse();

