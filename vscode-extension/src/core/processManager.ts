import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { spawn, ChildProcess } from 'child_process';
import { detectJava } from './javaDetector';
import { EventEmitter } from 'events';

export type CoreStatus = 'stopped' | 'starting' | 'running' | 'stopping';

export class CoreProcessManager extends EventEmitter {
    private process: ChildProcess | null = null;
    private _status: CoreStatus = 'stopped';
    private outputChannel: vscode.OutputChannel;
    private restartCount = 0;
    private maxRestarts = 5;

    constructor() {
        super();
        this.outputChannel = vscode.window.createOutputChannel('Failure Lab Core');
    }

    get status(): CoreStatus { return this._status; }

    private setStatus(status: CoreStatus) {
        this._status = status;
        this.emit('statusChanged', status);
    }

    async start(): Promise<void> {
        if (this._status === 'running' || this._status === 'starting') {
            return;
        }

        this.setStatus('starting');
        this.outputChannel.appendLine('[Failure Lab] Starting core...');

        try {
            const javaInfo = await detectJava();
            this.outputChannel.appendLine(`[Failure Lab] Found Java ${javaInfo.version} at: ${javaInfo.path}`);

            const jarPath = await this.findJar();
            this.outputChannel.appendLine(`[Failure Lab] Using JAR: ${jarPath}`);

            const args = ['-jar', jarPath];

            // Add user-configured extra args
            const extraArgs = vscode.workspace.getConfiguration('failureLab').get<string[]>('coreArgs', []);
            args.push(...extraArgs);

            this.process = spawn(javaInfo.path, args, {
                stdio: ['ignore', 'pipe', 'pipe'],
                detached: false,
            });

            this.process.stdout?.on('data', (data: Buffer) => {
                const text = data.toString();
                this.outputChannel.append(text);
                if (text.includes('Failure Lab is ready!')) {
                    this.setStatus('running');
                    this.restartCount = 0;
                    this.outputChannel.appendLine('[Failure Lab] Core is ready!');
                    vscode.window.showInformationMessage('Failure Lab core started successfully.');
                }
            });

            this.process.stderr?.on('data', (data: Buffer) => {
                this.outputChannel.append(data.toString());
            });

            this.process.on('error', (err) => {
                this.outputChannel.appendLine(`[Failure Lab] Process error: ${err.message}`);
                this.setStatus('stopped');
                this.process = null;
                vscode.window.showErrorMessage(`Failure Lab core failed to start: ${err.message}`);
            });

            this.process.on('exit', (code, signal) => {
                this.outputChannel.appendLine(`[Failure Lab] Core exited (code=${code}, signal=${signal})`);
                const wasRunning = this._status === 'running';
                this.setStatus('stopped');
                this.process = null;

                if (wasRunning && code !== 0) {
                    this.handleCrash();
                }
            });

            // Timeout: if not "running" after 15s, consider it failed
            setTimeout(() => {
                if (this._status === 'starting') {
                    this.outputChannel.appendLine('[Failure Lab] Startup timeout (15s). Check logs.');
                    this.setStatus('running'); // Assume running, health check will confirm
                }
            }, 15000);

        } catch (err: any) {
            this.outputChannel.appendLine(`[Failure Lab] Error: ${err.message}`);
            this.setStatus('stopped');
            vscode.window.showErrorMessage(err.message);
        }
    }

    async stop(): Promise<void> {
        if (!this.process || this._status === 'stopped') { return; }

        this.setStatus('stopping');
        this.outputChannel.appendLine('[Failure Lab] Stopping core...');

        return new Promise((resolve) => {
            if (!this.process) { resolve(); return; }

            const timeout = setTimeout(() => {
                this.process?.kill('SIGKILL');
                resolve();
            }, 5000);

            this.process.once('exit', () => {
                clearTimeout(timeout);
                this.setStatus('stopped');
                this.process = null;
                this.outputChannel.appendLine('[Failure Lab] Core stopped.');
                resolve();
            });

            // On Windows, SIGTERM doesn't work well. Use tree-kill approach.
            if (process.platform === 'win32') {
                spawn('taskkill', ['/pid', String(this.process.pid), '/f', '/t'], { stdio: 'ignore' });
            } else {
                this.process.kill('SIGTERM');
            }
        });
    }

    async restart(): Promise<void> {
        await this.stop();
        await this.start();
    }

    showLogs(): void {
        this.outputChannel.show();
    }

    dispose(): void {
        if (this.process) {
            if (process.platform === 'win32' && this.process.pid) {
                spawn('taskkill', ['/pid', String(this.process.pid), '/f', '/t'], { stdio: 'ignore' });
            } else {
                this.process.kill('SIGTERM');
            }
            this.process = null;
        }
        this.outputChannel.dispose();
    }

    private async findJar(): Promise<string> {
        const config = vscode.workspace.getConfiguration('failureLab');
        let corePath = config.get<string>('corePath', '');

        // If user set a specific path, use it
        if (corePath && fs.existsSync(corePath)) {
            return corePath;
        }

        // Auto-detect: search workspace folders
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (workspaceFolders) {
            for (const folder of workspaceFolders) {
                const candidates = [
                    path.join(folder.uri.fsPath, 'core', 'build', 'libs', 'failure-lab-core-0.1.0-all.jar'),
                    path.join(folder.uri.fsPath, 'build', 'libs', 'failure-lab-core-0.1.0-all.jar'),
                ];
                for (const candidate of candidates) {
                    if (fs.existsSync(candidate)) { return candidate; }
                }

                // Glob for any shadow jar
                const libsDir = path.join(folder.uri.fsPath, 'core', 'build', 'libs');
                if (fs.existsSync(libsDir)) {
                    const files = fs.readdirSync(libsDir).filter(f => f.endsWith('-all.jar'));
                    if (files.length > 0) {
                        return path.join(libsDir, files[0]);
                    }
                }
            }
        }

        // Check home directory
        const home = process.env.HOME || process.env.USERPROFILE || '';
        const homePath = path.join(home, '.failure-lab', 'bin', 'failure-lab-core.jar');
        if (fs.existsSync(homePath)) { return homePath; }

        throw new Error(
            'Core JAR not found. Build with "gradlew shadowJar" or set "failureLab.corePath" in settings.'
        );
    }

    private handleCrash(): void {
        const autoRestart = vscode.workspace.getConfiguration('failureLab').get<boolean>('autoRestart', true);
        if (!autoRestart || this.restartCount >= this.maxRestarts) {
            vscode.window.showErrorMessage(
                `Failure Lab core crashed. ${this.restartCount >= this.maxRestarts ? 'Max restarts reached.' : 'Auto-restart disabled.'}`,
                'Show Logs', 'Restart'
            ).then(action => {
                if (action === 'Show Logs') { this.showLogs(); }
                if (action === 'Restart') { this.restartCount = 0; this.start(); }
            });
            return;
        }

        this.restartCount++;
        const delay = Math.min(1000 * this.restartCount, 5000);
        this.outputChannel.appendLine(`[Failure Lab] Auto-restarting in ${delay}ms (attempt ${this.restartCount}/${this.maxRestarts})...`);

        setTimeout(() => {
            if (this._status === 'stopped') {
                this.start();
            }
        }, delay);
    }
}
