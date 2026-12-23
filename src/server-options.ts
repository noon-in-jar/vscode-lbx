import type { Executable } from 'vscode-languageclient/node';

/**
 * Native lbx-lsp speaks stdio by default and rejects unknown CLI options.
 * For an Executable, vscode-languageclient 9.0.1 uses stdio when transport
 * is omitted; explicitly selecting TransportKind.stdio adds "--stdio".
 */
export function nativeServerOptions(command: string): Executable {
    return { command, args: [], options: { shell: false } };
}
