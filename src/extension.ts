import * as vscode from 'vscode';
import { LanguageClient, TransportKind, CloseAction, ErrorAction } from 'vscode-languageclient/node';
import { resolveExecutable } from './executable';

let client: LanguageClient | undefined;
let output: vscode.OutputChannel | undefined;
let queue: Promise<void> = Promise.resolve();
let disposed = false;

function serial(operation: () => Promise<void>): Promise<void> {
    const next = queue.then(operation);
    queue = next.catch(error => { output?.appendLine(String(error)); });
    return next;
}

async function stop(): Promise<void> {
    const previous = client;
    client = undefined;
    if (previous) {
        try { await previous.stop(); }
        catch (error) { output?.appendLine('Stopping server: ' + String(error)); }
        finally { await previous.dispose(); }
    }
}

function report(error: unknown): void {
    const message = 'LBX language server: ' + (error instanceof Error ? error.message : String(error));
    output?.appendLine(message);
    if (!disposed) void vscode.window.showErrorMessage(message, 'Show LBX Output').then(choice => {
        if (choice) output?.show();
    });
}

async function start(context: vscode.ExtensionContext): Promise<void> {
    if (disposed || client || !vscode.workspace.isTrusted) return;
    try {
        // Never consult workspace/folder or language-specific configuration. The
        // machine-scoped setting is intentionally host-user-only (including remote hosts).
        const configured = vscode.workspace.getConfiguration('lbx.server').inspect<string>('path')?.globalValue ?? '';
        const command = await resolveExecutable(context.extensionPath, configured);
        if (disposed) return;
        const channel = output!;
        channel.appendLine('Starting ' + command);
        let failureReported = false;
        const instance = new LanguageClient('lbx', 'LBX Language Server',
            { command, args: [], transport: TransportKind.stdio, options: { shell: false } },
            {
                documentSelector: [{ language: 'lbx', scheme: 'file' }, { language: 'lbx', scheme: 'untitled' }, { language: 'lbx', scheme: 'vscode-remote' }],
                outputChannel: channel,
                errorHandler: {
                    error: (error) => {
                        channel.appendLine(String(error));
                        if (!disposed && client === instance && !failureReported) {
                            failureReported = true;
                            report('The server connection failed. Check the LBX output and run LBX: Restart Language Server.');
                        }
                        return { action: ErrorAction.Shutdown, handled: true };
                    },
                    closed: () => {
                        if (!disposed && client === instance && !failureReported) {
                            failureReported = true;
                            report('The server exited unexpectedly. Check the LBX output and run LBX: Restart Language Server.');
                        }
                        return { action: CloseAction.DoNotRestart, handled: true };
                    }
                }
            });
        client = instance;
        try {
            await instance.start();
        } catch (error) {
            client = undefined;
            await instance.dispose().catch(() => undefined);
            if (!failureReported) report(error);
        }
    } catch (error) {
        report(error);
    }
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    disposed = false;
    output = vscode.window.createOutputChannel('LBX Language Server');
    context.subscriptions.push(output, vscode.commands.registerCommand('lbx.restartServer', () =>
        serial(async () => { await stop(); await start(context); }).catch(report)));
    await serial(() => start(context));
}

export async function deactivate(): Promise<void> {
    disposed = true;
    await serial(stop);
}
