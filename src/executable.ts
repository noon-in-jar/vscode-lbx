import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import * as path from 'node:path';

export const targets = ['win32-x64', 'linux-x64', 'darwin-x64', 'darwin-arm64'] as const;
export type Target = typeof targets[number];

export function hostTarget(platform: string, arch: string): Target | undefined {
    return targets.find(target => target === platform + '-' + arch);
}

export function executableName(target: Target): string {
    return target.startsWith('win32-') ? 'lbx-lsp.exe' : 'lbx-lsp';
}

export async function resolveExecutable(root: string, override: string, platform = process.platform as string,
                                        arch = process.arch as string): Promise<string> {
    let candidate: string;
    if (override !== '') {
        const pathApi = platform === 'win32' ? path.win32 : path.posix;
        if (!pathApi.isAbsolute(override)) {
            throw new Error('lbx.server.path must be an absolute path on the extension host.');
        }
        if (platform === 'win32' && !override.toLowerCase().endsWith('.exe')) {
            throw new Error('lbx.server.path must point to a native .exe on Windows.');
        }
        candidate = override;
    } else {
        const target = hostTarget(platform, arch);
        if (!target) throw new Error('No bundled LBX server for ' + platform + '-' + arch +
            '. Build lbx-lsp and set lbx.server.path in User settings.');
        const directory = path.join(root, 'server');
        let manifest: unknown;
        try {
            manifest = JSON.parse(await fs.readFile(path.join(directory, 'artifact.json'), 'utf8'));
        } catch {
            throw new Error('No valid bundled LBX server metadata. Install the matching targeted VSIX or set lbx.server.path in User settings.');
        }
        if (typeof manifest !== 'object' || manifest === null || !('target' in manifest) ||
            manifest.target !== target) {
            throw new Error('Bundled LBX server target does not match the extension host (' + target +
                '). Install the matching VSIX or set lbx.server.path.');
        }
        candidate = path.join(directory, executableName(target));
    }
    try {
        if (!(await fs.stat(candidate)).isFile()) throw new Error('not a file');
        await fs.access(candidate, platform === 'win32' ? constants.F_OK : constants.X_OK);
    } catch (error) {
        throw new Error('LBX server is missing, not a regular file, or not executable: ' + candidate +
            '. Check installation/permissions and lbx.server.path. (' + String(error) + ')');
    }
    return candidate;
}
