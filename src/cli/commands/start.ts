/**
 * pbm start - Start the daemon
 */

import { createDaemon, getDaemon } from '../../daemon/index.js';

interface StartOptions {
    repo: string;
    port: string;
    poll: string;
}

export async function startCommand(options: StartOptions): Promise<void> {
    const existing = getDaemon();
    if (existing?.isRunning()) {
        console.error('PBM daemon is already running');
        process.exit(1);
    }

    const daemon = createDaemon({
        repoPath: options.repo,
        port: parseInt(options.port, 10),
        pollInterval: parseInt(options.poll, 10),
    });

    try {
        await daemon.start();

        // Keep the process running
        console.log('\nPress Ctrl+C to stop\n');

        process.on('SIGINT', async () => {
            console.log('\nShutting down...');
            await daemon.stop();
            process.exit(0);
        });

        process.on('SIGTERM', async () => {
            await daemon.stop();
            process.exit(0);
        });

        // Keep alive
        setInterval(() => { }, 1000);
    } catch (error) {
        console.error('Failed to start daemon:', error);
        process.exit(1);
    }
}
