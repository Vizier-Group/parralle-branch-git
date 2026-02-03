/**
 * WebSocket Server for PBM
 * 
 * Broadcasts conflict events to connected clients.
 */

import { WebSocketServer, WebSocket } from 'ws';
import type { WSEvent, WSEventType, StatusPayload, Conflict } from '../engine/types.js';

export class PBMServer {
    private wss: WebSocketServer | null = null;
    private clients: Set<WebSocket> = new Set();
    private port: number;

    constructor(port: number = 9876) {
        this.port = port;
    }

    /**
     * Start the WebSocket server
     */
    start(): Promise<void> {
        return new Promise((resolve, reject) => {
            this.wss = new WebSocketServer({ port: this.port });

            this.wss.on('listening', () => {
                console.log(`[PBM] WebSocket server listening on port ${this.port}`);
                resolve();
            });

            this.wss.on('error', (error) => {
                console.error('[PBM] WebSocket server error:', error);
                reject(error);
            });

            this.wss.on('connection', (ws) => {
                this.clients.add(ws);
                console.log(`[PBM] Client connected (${this.clients.size} total)`);

                ws.on('close', () => {
                    this.clients.delete(ws);
                    console.log(`[PBM] Client disconnected (${this.clients.size} total)`);
                });

                ws.on('error', (error) => {
                    console.error('[PBM] Client error:', error);
                    this.clients.delete(ws);
                });

                // Handle incoming messages (for future queries)
                ws.on('message', (data) => {
                    try {
                        const message = JSON.parse(data.toString());
                        this.handleMessage(ws, message);
                    } catch {
                        // Ignore invalid JSON
                    }
                });
            });
        });
    }

    /**
     * Stop the server
     */
    stop(): Promise<void> {
        return new Promise((resolve) => {
            if (!this.wss) {
                resolve();
                return;
            }

            // Close all client connections
            for (const client of this.clients) {
                client.close();
            }
            this.clients.clear();

            // Close the server
            this.wss.close(() => {
                console.log('[PBM] WebSocket server closed');
                this.wss = null;
                resolve();
            });
        });
    }

    /**
     * Broadcast an event to all connected clients
     */
    broadcast<T>(type: WSEventType, payload: T): void {
        const event: WSEvent<T> = {
            type,
            payload,
            timestamp: Date.now(),
        };

        const message = JSON.stringify(event);

        for (const client of this.clients) {
            if (client.readyState === WebSocket.OPEN) {
                client.send(message);
            }
        }
    }

    /**
     * Send a conflict event
     */
    emitConflict(conflicts: Conflict[]): void {
        this.broadcast('conflict', { conflicts });
    }

    /**
     * Send a resolved event
     */
    emitResolved(file: string, branches: string[]): void {
        this.broadcast('resolved', { file, branches });
    }

    /**
     * Send a status update
     */
    emitStatus(status: StatusPayload): void {
        this.broadcast('status', status);
    }

    /**
     * Send worktree added event
     */
    emitWorktreeAdded(path: string, branch: string): void {
        this.broadcast('worktree-added', { path, branch });
    }

    /**
     * Send worktree removed event
     */
    emitWorktreeRemoved(path: string): void {
        this.broadcast('worktree-removed', { path });
    }

    /**
     * Handle incoming client messages
     */
    private handleMessage(ws: WebSocket, message: unknown): void {
        // For future: handle queries like { type: 'get-status' }
        // Currently, clients just receive broadcasts
    }

    /**
     * Get number of connected clients
     */
    getClientCount(): number {
        return this.clients.size;
    }

    /**
     * Check if server is running
     */
    isRunning(): boolean {
        return this.wss !== null;
    }
}
