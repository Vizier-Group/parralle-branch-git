/**
 * Validation pipeline - runs lint, typecheck, tests after patching
 */

import { spawn } from 'child_process';
import { readFile } from 'fs/promises';
import { join } from 'path';
import type { ValidationResult, PBMConfig } from './types.js';

const DEFAULT_CONFIG: PBMConfig = {
    validate: {
        typecheck: 'npx tsc --noEmit',
        lint: 'npx eslint {file}',
    },
    autofix: false,
    maxRetries: 3,
};

/**
 * Load config from .pbmrc
 */
export async function loadConfig(repoPath: string): Promise<PBMConfig> {
    const configPaths = [
        join(repoPath, '.pbmrc'),
        join(repoPath, '.pbmrc.json'),
        join(repoPath, 'pbm.config.json'),
    ];

    for (const configPath of configPaths) {
        try {
            const content = await readFile(configPath, 'utf-8');
            return { ...DEFAULT_CONFIG, ...JSON.parse(content) };
        } catch {
            // Config doesn't exist, try next
        }
    }

    return DEFAULT_CONFIG;
}

/**
 * Run a validation command
 */
async function runCommand(
    command: string,
    cwd: string,
    file?: string
): Promise<{ pass: boolean; output: string; duration: number }> {
    const start = Date.now();

    // Replace {file} placeholder
    const finalCommand = file ? command.replace('{file}', file) : command;

    return new Promise((resolve) => {
        const child = spawn('sh', ['-c', finalCommand], {
            cwd,
            timeout: 60000, // 60 second timeout
        });

        let output = '';

        child.stdout?.on('data', (data) => {
            output += data.toString();
        });

        child.stderr?.on('data', (data) => {
            output += data.toString();
        });

        child.on('close', (code) => {
            resolve({
                pass: code === 0,
                output: output.trim(),
                duration: Date.now() - start,
            });
        });

        child.on('error', (err) => {
            resolve({
                pass: false,
                output: err.message,
                duration: Date.now() - start,
            });
        });
    });
}

/**
 * Run the full validation pipeline
 */
export async function runValidation(
    repoPath: string,
    file: string,
    config?: PBMConfig
): Promise<ValidationResult[]> {
    const cfg = config || await loadConfig(repoPath);
    const results: ValidationResult[] = [];

    // Typecheck
    if (cfg.validate?.typecheck) {
        const { pass, output, duration } = await runCommand(
            cfg.validate.typecheck,
            repoPath,
            file
        );
        results.push({
            step: 'typecheck',
            pass,
            errors: pass ? undefined : parseErrors(output),
            duration,
        });

        // If typecheck fails, skip remaining steps
        if (!pass) return results;
    }

    // Lint
    if (cfg.validate?.lint) {
        const { pass, output, duration } = await runCommand(
            cfg.validate.lint,
            repoPath,
            file
        );
        results.push({
            step: 'lint',
            pass,
            errors: pass ? undefined : parseErrors(output),
            duration,
        });
    }

    // Tests (if configured)
    if (cfg.validate?.test) {
        const { pass, output, duration } = await runCommand(
            cfg.validate.test,
            repoPath,
            file
        );
        results.push({
            step: 'test',
            pass,
            errors: pass ? undefined : parseErrors(output),
            duration,
        });
    }

    return results;
}

/**
 * Check if all validation steps passed
 */
export function validationPassed(results: ValidationResult[]): boolean {
    return results.every(r => r.pass);
}

/**
 * Parse error output into individual messages
 */
function parseErrors(output: string): string[] {
    return output
        .split('\n')
        .filter(line => line.trim().length > 0)
        .slice(0, 10); // Limit to first 10 errors
}
