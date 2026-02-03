/**
 * pbm stop - Stop the daemon
 * 
 * Note: In this simple implementation, stop is handled via SIGINT.
 * A proper implementation would use IPC or a PID file.
 */

export async function stopCommand(): Promise<void> {
    console.log('To stop PBM, press Ctrl+C in the terminal running "pbm start"');
    console.log('Or kill the process: pkill -f "pbm start"');
}
