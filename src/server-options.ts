import type { Executable } from 'vscode-languageclient/node';

export type ServerProfile = 'core' | 'ladybyte';

/** Validate even if malformed JSON bypasses the Settings UI enum schema. */
export function parseServerProfile(value: unknown): ServerProfile {
    if (value === undefined || value === 'core') return 'core';
    if (value === 'ladybyte') return value;
    throw new Error('lbx.server.profile must be "core" or "ladybyte". Correct it in User or Workspace settings.');
}

/**
 * Native lbx-lsp speaks stdio by default and rejects unknown CLI options.
 * For an Executable, vscode-languageclient 9.0.1 uses stdio when transport
 * is omitted; explicitly selecting TransportKind.stdio adds "--stdio".
 * Only the validated profile enum can contribute an argument.
 */
export function nativeServerOptions(command: string, profile?: unknown): Executable {
    return { command, args: ['--profile', parseServerProfile(profile)], options: { shell: false } };
}
