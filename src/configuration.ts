/** Only the public VS Code inspect() user value may select a process.
 * Do not use WorkspaceConfiguration.get(): it merges narrower scopes.
 */
export interface PathInspection {
    globalValue?: unknown;
    workspaceValue?: unknown;
    workspaceFolderValue?: unknown;
    globalLanguageValue?: unknown;
    defaultLanguageValue?: unknown;
    workspaceLanguageValue?: unknown;
    workspaceFolderLanguageValue?: unknown;
}

export function inspectUserPath(setting: PathInspection | undefined): { path: string; ignored: boolean } {
    const value = setting?.globalValue;
    if (value !== undefined && typeof value !== 'string') {
        throw new Error('lbx.server.path in User settings must be a string. Run LBX: Select Language Server Executable to correct it.');
    }
    const ignored = [setting?.workspaceValue, setting?.workspaceFolderValue,
        setting?.globalLanguageValue, setting?.defaultLanguageValue,
        setting?.workspaceLanguageValue, setting?.workspaceFolderLanguageValue]
        .some(value => value !== undefined && value !== '');
    return {path: value ?? '', ignored};
}

export const configureHint = 'No nonempty lbx.server.path User setting was found for this extension host. ' +
    'Run LBX: Select Language Server Executable, or set lbx.server.path at the top level of ' +
    'Preferences: Open User Settings (JSON) in the active profile (Remote Settings for a remote host). ' +
    'Workspace, folder, and language-specific settings cannot select an executable.';
