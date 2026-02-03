/**
 * pbm status - Show daemon status
 */

import WebSocket from 'ws';

interface StatusOptions {
    json?: boolean;
}

export async function statusCommand(options: StatusOptions): Promise<void> {
    try {
        const ws = new WebSocket('ws://localhost:9876');

        const timeout = setTimeout(() => {
            if (options.json) {
                console.log(JSON.stringify({ running: false, error: 'Connection timeout' }));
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

            if (event.type === 'status') {
                if (options.json) {
                    console.log(JSON.stringify(event.payload, null, 2));
                } else {
                    const status = event.payload;
                    console.log('PBM Daemon Status');
                    console.log('─────────────────');
                    console.log(`Running:      ✓`);
                    console.log(`Base Branch:  ${status.baseBranch}`);
                    console.log(`Base Commit:  ${status.baseCommit?.slice(0, 7) || 'unknown'}`);
                    console.log(`Worktrees:    ${status.watching}`);
                    if (status.worktrees?.length > 0) {
                        for (const branch of status.worktrees) {
                            console.log(`  - ${branch}`);
                        }
                    }
                    console.log(`Conflicts:    ${status.conflicts}`);
                }
                ws.close();
                process.exit(0);
            }
        });

        ws.on('error', () => {
            clearTimeout(timeout);
            if (options.json) {
                console.log(JSON.stringify({ running: false }));
            } else {
                console.log('PBM daemon is not running');
            }
            process.exit(1);
        });

    } catch {
        if (options.json) {
            console.log(JSON.stringify({ running: false }));
        } else {
            console.log('PBM daemon is not running');
        }
        process.exit(1);
    }
}
