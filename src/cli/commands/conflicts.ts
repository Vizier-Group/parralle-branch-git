/**
 * pbm conflicts - List all active conflicts
 */

import WebSocket from 'ws';
import type { Conflict, LineConflict, FunctionConflict } from '../../engine/types.js';

interface ConflictsOptions {
    json?: boolean;
}

export async function conflictsCommand(options: ConflictsOptions): Promise<void> {
    try {
        const ws = new WebSocket('ws://localhost:9876');
        let gotStatus = false;

        const timeout = setTimeout(() => {
            if (options.json) {
                console.log(JSON.stringify({ error: 'Connection timeout' }));
            } else {
                console.log('PBM daemon is not running');
            }
            ws.close();
            process.exit(1);
        }, 2000);

        ws.on('open', () => {
            clearTimeout(timeout);
        });

        ws.on('message', (data) => {
            const event = JSON.parse(data.toString());

            if (event.type === 'status' && !gotStatus) {
                gotStatus = true;
                // Wait a bit for conflict data
                setTimeout(() => {
                    if (options.json) {
                        console.log(JSON.stringify({ conflicts: [] }));
                    } else {
                        console.log('No active conflicts');
                    }
                    ws.close();
                    process.exit(0);
                }, 500);
            }

            if (event.type === 'conflict') {
                const conflicts: Conflict[] = event.payload.conflicts || [];

                if (options.json) {
                    console.log(JSON.stringify({ conflicts }, null, 2));
                } else {
                    if (conflicts.length === 0) {
                        console.log('No active conflicts');
                    } else {
                        console.log(`Found ${conflicts.length} conflict(s):\n`);
                        for (const conflict of conflicts) {
                            printConflict(conflict);
                        }
                    }
                }
                ws.close();
                process.exit(0);
            }
        });

        ws.on('error', () => {
            clearTimeout(timeout);
            if (options.json) {
                console.log(JSON.stringify({ error: 'Daemon not running' }));
            } else {
                console.log('PBM daemon is not running');
            }
            process.exit(1);
        });

    } catch {
        if (options.json) {
            console.log(JSON.stringify({ error: 'Connection failed' }));
        } else {
            console.log('Failed to connect to PBM daemon');
        }
        process.exit(1);
    }
}

function printConflict(conflict: Conflict): void {
    if (conflict.type === 'line-overlap') {
        const c = conflict as LineConflict;
        console.log(`📄 ${c.file}`);
        console.log(`   Branch "${c.branchA}" lines ${c.linesA[0]}-${c.linesA[1]}`);
        console.log(`   Branch "${c.branchB}" lines ${c.linesB[0]}-${c.linesB[1]}`);
        console.log('');
    } else if (conflict.type === 'function-overlap') {
        const c = conflict as FunctionConflict;
        console.log(`⚡ ${c.file}`);
        console.log(`   Function "${c.functionName}" (${c.kind})`);
        console.log(`   Modified in both "${c.branchA}" and "${c.branchB}"`);
        console.log('');
    }
}
