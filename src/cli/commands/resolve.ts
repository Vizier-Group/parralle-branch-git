/**
 * pbm resolve - Show and apply conflict resolutions
 */

import { createGitOps } from '../../git/operations.js';
import { createResolver } from '../../resolve/index.js';
import type { ResolutionChoice } from '../../resolve/types.js';

interface ResolveOptions {
    json?: boolean;
    accept?: 'ours' | 'theirs';
    apply?: string;
    function?: string;
    validate?: boolean;
}

export async function resolveCommand(file: string, options: ResolveOptions): Promise<void> {
    const repoPath = process.cwd();
    const git = createGitOps(repoPath);

    try {
        const baseBranch = await git.getBaseBranch();
        const currentBranch = await git.getCurrentBranch();
        const resolver = createResolver(repoPath, baseBranch);

        // If no action specified, show conflicts
        if (!options.accept && !options.apply) {
            const result = await resolver.getConflicts(file, currentBranch);

            if (options.json) {
                console.log(JSON.stringify(result, null, 2));
            } else {
                if (result.conflicts.length === 0) {
                    console.log(`✓ ${file} — No conflicts found`);
                    return;
                }

                console.log(`Conflicts in ${file}:\n`);
                for (const conflict of result.conflicts) {
                    console.log(`Function: ${conflict.function}`);
                    console.log('─'.repeat(50));
                    console.log(`\n[OURS - ${conflict.ours.branch}]`);
                    console.log(conflict.ours.code);
                    console.log(`\n[THEIRS - ${conflict.theirs.branch}]`);
                    console.log(conflict.theirs.code);
                    console.log(`\n[BASE - ${conflict.base.branch}]`);
                    console.log(conflict.base.code);
                    console.log('\n');
                }

                console.log('To resolve:');
                console.log(`  pbm resolve ${file} --accept ours --function <name>`);
                console.log(`  pbm resolve ${file} --accept theirs --function <name>`);
                console.log(`  pbm resolve ${file} --apply "<merged-code>" --function <name>`);
            }
            return;
        }

        // Apply a resolution
        if (!options.function) {
            console.error('Error: --function <name> is required when applying a resolution');
            process.exit(1);
        }

        // Get conflicts first
        const result = await resolver.getConflicts(file, currentBranch);
        const conflict = result.conflicts.find(c => c.function === options.function);

        if (!conflict) {
            console.error(`Error: No conflict found for function "${options.function}"`);
            process.exit(1);
        }

        // Determine resolution type
        let choice: ResolutionChoice;
        let appliedCode: string | undefined;

        if (options.accept) {
            choice = options.accept;
        } else if (options.apply) {
            choice = 'apply';
            appliedCode = options.apply;
        } else {
            console.error('Error: Must specify --accept or --apply');
            process.exit(1);
        }

        // Apply the resolution
        const applyResult = await resolver.applyResolution(
            file,
            options.function,
            choice,
            result.conflicts,
            appliedCode
        );

        if (options.json) {
            console.log(JSON.stringify(applyResult, null, 2));
        } else {
            if (applyResult.status === 'applied') {
                console.log(`✓ Resolution applied to ${options.function} in ${file}`);
                if (applyResult.validation) {
                    for (const v of applyResult.validation) {
                        const icon = v.pass ? '✓' : '✗';
                        console.log(`  ${icon} ${v.step} (${v.duration}ms)`);
                    }
                }
            } else if (applyResult.status === 'rolled_back') {
                console.log(`✗ Resolution rolled back — validation failed`);
                if (applyResult.validation) {
                    for (const v of applyResult.validation) {
                        if (!v.pass && v.errors) {
                            console.log(`\n${v.step} errors:`);
                            for (const err of v.errors.slice(0, 5)) {
                                console.log(`  ${err}`);
                            }
                        }
                    }
                }
                process.exit(1);
            } else {
                console.log(`✗ Resolution failed: ${applyResult.error}`);
                process.exit(1);
            }
        }

        process.exit(applyResult.status === 'applied' ? 0 : 1);

    } catch (error) {
        if (options.json) {
            console.log(JSON.stringify({ error: String(error) }));
        } else {
            console.error('Error:', error);
        }
        process.exit(1);
    }
}
