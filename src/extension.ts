import * as vscode from 'vscode';
import { LanguageClient, CloseAction, ErrorAction } from 'vscode-languageclient/node';
import { resolveExecutable } from './executable';
import { configureHint, inspectUserPath } from './configuration';
import * as os from 'node:os';
import { nativeServerOptions, parseServerProfile, ServerProfile } from './server-options';

let client: LanguageClient | undefined;
let runningProfile: ServerProfile | undefined;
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
    runningProfile = undefined;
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

function currentProfile(): ServerProfile {
    // One native server per window, so do not provide a document/folder scope.
    // Workspace configuration may choose only a fixed parser profile.
    return parseServerProfile(vscode.workspace.getConfiguration().get('lbx.server.profile'));
}

async function start(context: vscode.ExtensionContext): Promise<void> {
    if (disposed || client || !vscode.workspace.isTrusted) return;
    try {
        // Never consult workspace/folder or language-specific configuration. The
        // machine-scoped setting is intentionally host-user-only (including remote hosts).
        const profile = currentProfile();
        const configured = inspectUserPath(vscode.workspace.getConfiguration().inspect('lbx.server.path'));
        if (configured.ignored) output?.appendLine('Ignoring workspace/folder/language-specific lbx.server.path. Only User settings are accepted.');
        output?.appendLine('Server source: ' + (configured.path === '' ? 'bundled (no User override)' : 'User setting'));
        let command: string;
        try {
            command = await resolveExecutable(context.extensionPath, configured.path);
        } catch (error) {
            if (configured.path === '') throw new Error(String(error) + ' ' + configureHint);
            throw error;
        }
        if (disposed) return;
        const channel = output!;
        channel.appendLine('Starting ' + command + ' (profile: ' + profile + ')');
        let failureReported = false;
        const instance = new LanguageClient('lbx', 'LBX Language Server',
            nativeServerOptions(command, profile),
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
        runningProfile = profile;
        try {
            await instance.start();
        } catch (error) {
            client = undefined;
            runningProfile = undefined;
            await instance.dispose().catch(() => undefined);
            if (!failureReported) report(error);
        }
    } catch (error) {
        report(error);
    }
}

async function selectServer(context: vscode.ExtensionContext): Promise<void> {
    if (disposed || !vscode.workspace.isTrusted) return;
    let selectedPath: string | undefined;
    if (vscode.env.remoteName) {
        // A remote workspace's executable must exist on this extension host.
        // Do not open a client-local file picker or transfer any executable.
        selectedPath = await vscode.window.showInputBox({
            title: 'Select trusted LBX server on the remote extension host',
            prompt: 'Enter the absolute path to lbx-lsp on the remote machine, not your local computer.',
            ignoreFocusOut: true
        });
    } else {
        const picked = await vscode.window.showOpenDialog({
            title: 'Select trusted LBX language server executable',
            defaultUri: vscode.Uri.file(os.homedir()),
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: false,
            openLabel: 'Select and use executable',
            ...(process.platform === 'win32' ? { filters: { Executable: ['exe'] } } : {})
        });
        if (!picked?.length) return;
        if (picked[0].scheme !== 'file') throw new Error('Choose a file located on this extension host.');
        selectedPath = picked[0].fsPath;
    }
    if (selectedPath === undefined || selectedPath === '' || disposed) return;
    // Validate before writing the user's setting or stopping a running server.
    const validated = await resolveExecutable(context.extensionPath, selectedPath);
    // Global is User / Remote User for this machine-scoped setting. No scope or
    // value is read from the workspace. Do not execute based on command args.
    await vscode.workspace.getConfiguration().update('lbx.server.path', validated, vscode.ConfigurationTarget.Global);
    const saved = inspectUserPath(vscode.workspace.getConfiguration().inspect('lbx.server.path')).path;
    if (saved !== validated) {
        throw new Error('The executable selection was not visible in active User settings. Check the current profile or Remote Settings.');
    }
    await stop();
    await start(context);
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    disposed = false;
    output = vscode.window.createOutputChannel('LBX Language Server');
    context.subscriptions.push(output, vscode.commands.registerCommand('lbx.restartServer', () =>
        serial(async () => { await stop(); await start(context); }).catch(report)),
        vscode.commands.registerCommand('lbx.selectServerExecutable', () =>
            serial(() => selectServer(context)).catch(report)),
        vscode.workspace.onDidChangeConfiguration(event => {
            if (!event.affectsConfiguration('lbx.server.profile')) return;
            void serial(async () => {
                if (disposed || !vscode.workspace.isTrusted) return;
                // Validate before stopping a good server; serialize against
                // manual restart/picker and re-read the effective window value.
                const profile = currentProfile();
                if (client && runningProfile === profile) return;
                output?.appendLine('LBX profile changed to ' + profile + '; restarting.');
                await stop();
                await start(context);
            }).catch(report);
        }));
    await serial(() => start(context));
}

export async function deactivate(): Promise<void> {
    disposed = true;
    await serial(stop);
}
