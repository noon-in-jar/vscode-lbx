# LBX for Visual Studio Code

A thin desktop/workspace client for the native [LBX language server](https://github.com/noon-in-jar/lbx-tools).
It recognizes `.lbx` and `.lbxh`, forwards document changes, displays parsing
diagnostics and markup semantic tokens, and provides basic C++-region delimiter
matching and comment commands. Markup comments are context-dependent; the
comment command uses C++ delimiters, not an LBX parser. There is deliberately no
TextMate grammar yet. Opaque native C++ regions are not semantically highlighted by this server.

## Install

Requires VS Code **1.82 or later** (the minimum declared by the pinned
`vscode-languageclient@9.0.1`); desktop/workspace Node extension hosts only.
Install the matching verified VSIX using Extensions → **Install from VSIX…**.
Open an LBX file in a trusted workspace. No separate installation, download,
or Node server is required for a bundled package.

The packaging script recognizes Linux x64, Windows x64, macOS x64 and macOS
arm64. This is a target list, **not** a promise of availability or compatibility.
For remote development use the package matching the remote extension host, not
your local UI. Web/virtual/untrusted workspaces are not supported.

## Custom native executable

Build the LBX Tools server using its documented CMake instructions. The easiest
setup is **LBX: Select Language Server Executable** in the Command Palette
(Ctrl+Shift+P). Choose the trusted native executable; this writes the active
User setting and restarts the server. In a remote window, enter the absolute
path on the remote extension host; no local executable is copied or launched.

Alternatively open **Preferences: Open User Settings (JSON)** in the Command
Palette, and set `lbx.server.path` at the top level of the active profile
(Remote Settings for a remote host). Do not use `.vscode/settings.json`,
Workspace Settings, or a language-specific settings block. Example:

```json
{"lbx.server.path": "/home/me/build/lbx-lsp"}
```

For Windows, for example:

```json
{"lbx.server.path": "C:/Users/me/build/Debug/lbx-lsp.exe"}
```

On Windows use an absolute path ending in `.exe`; forward slashes or properly
escaped double backslashes are accepted in JSON. Paths containing spaces work
without extra shell quotes. Only the machine user setting is read, never
workspace/folder values. The configured path takes precedence; invalid overrides
are errors, not an invitation to silently pick a different binary. The launch
uses stdio without a shell; only the validated parser profile is passed as
`--profile core` or `--profile ladybyte`. The client deliberately leaves the
language client's optional transport field unset: explicit stdio would append
an unsupported `--stdio` argument.
Less common architectures, including RISC-V, may use this route if VS Code and
the native server can run there; compatibility is not promised.

Run **LBX: Restart Language Server** after manually changing the setting or
after a crash. If the output says `Server source: bundled (no User override)`,
the extension did not read a nonempty User setting. Use the selection command,
or check you saved the correct active profile/User or Remote Settings JSON. Check **LBX Language Server** in the Output panel for startup failures.
Make sure a POSIX custom executable has execute permission and that its runtime
libraries are available on the host. There is no automatic download or restart
loop.

## Choose the parser profile (Core or Ladybyte)

Core is the default. For Ladybyte syntax such as `@style`, open Settings
(Ctrl+,), search for **LBX: Server Profile**, and choose **ladybyte**. Or add:

```json
{"lbx.server.profile": "ladybyte"}
```

This setting may be placed in User settings or a project's Workspace settings
(`.vscode/settings.json` for a single folder). Workspace settings take
precedence. Unlike the native executable path, a project may choose this
fixed parser profile; arbitrary command-line options are not accepted.
The extension automatically restarts the server after an effective profile
change. **LBX: Restart Language Server** is also available for manual recovery.
The Output panel reports which profile is running.

There is one language-server process and profile per VS Code window, so
multi-root workspaces use the same profile for all LBX documents. To edit Core
and Ladybyte projects with different profiles, open them in separate windows.

## Development and local packaging

Use Node.js 22+ and npm. Install exactly the committed dependencies:
```sh
npm ci --ignore-scripts
npm test
```

An unbundled extension can be tested using the custom path above:
```sh
npm run package:unbundled
npm run test:integration -- --override "/absolute/path/to/lbx-lsp"
```

For a targeted package, build and test the native server from a specific
LBX Tools commit on a suitable host and install it to a staging directory using
CMake's install target. Verify its native architecture, runtime dependencies
(e.g. `file` and `ldd` on Linux, `otool -L` on macOS, `dumpbin /dependents`
on Windows), protocol tests, and executable SHA256 independently. Supply the
installed executable, installed complete native license directory,
full source commit, and verified SHA256:

```sh
npm run package:target -- linux-x64 /path/install/bin/lbx-lsp /path/install/share/lbx-tools/licenses FULL_COMMIT SHA256
```

On Windows, from PowerShell in the extension checkout (adjust the install
directory and native repository paths to match your local build):

```powershell
$native = "C:/path/to/lbx-tools"
$install = "$native/install"
# After building the Debug configuration:
cmake --install "$native/build" --config Debug --prefix "$install"
$exe = "$install/bin/lbx-lsp.exe"
$revision = (git -C "$native" rev-parse HEAD).Trim()
$sha = (Get-FileHash "$exe" -Algorithm SHA256).Hash
npm run package:target -- win32-x64 "$exe" "$install/share/lbx-tools/licenses" "$revision" "$sha"
```

If the CMake install fails due to an unrelated stale dependency build, you can
also supply the real, successfully built and tested `lbx-lsp.exe` directly
(e.g. `build/Debug/lbx-lsp.exe`). Stage **only the matching native notices**
from the corresponding LBX Tools source revision in a separate directory,
named exactly `LICENSE`, `lbx.txt`, `lsp-framework.txt`, and
`lsp-framework-third-party.md`. Compute SHA256 of that actual executable and
pass its path and the staged license directory to the same packaging command.
Do not substitute placeholder licenses or package a failed/stale executable.

Install `dist/vscode-lbx-win32-x64.vsix` in VS Code. Clear any custom override
if you want to test the bundled server itself; an explicit override still wins.

Use a POSIX packaging host for POSIX targets, so executable permission bits are
preserved in the archive. The script verifies the executable header/CPU, compares SHA256, copies exactly
one binary, records the source revision/hash and all four native notices, and
invokes pinned `@vscode/vsce` with its target flag. The package goes under
`dist/`. Staging is cleaned up and never committed. Header checks do not prove
runtime compatibility: inspect the archive and install/test on the intended
target, especially OS baseline and dynamic runtime versions. On POSIX verify the
archived executable mode. Do not distribute or publish any target until its
artifact and installed VSIX were validated.

```sh
unzip -l dist/vscode-lbx-linux-x64.vsix
zipinfo -l dist/vscode-lbx-linux-x64.vsix
npm run test:integration -- --vsix dist/vscode-lbx-linux-x64.vsix
```

The integration runner downloads a pinned test instance of VS Code (explicit
developer action only), creates a clean disposable profile, verifies activation,
workspace-setting isolation, diagnostics appearing/clearing, semantic tokens,
file recognition, restart and deactivation against the real native server.
It can use an installed VSIX or the development checkout with an override.
Linux needs a graphical display or Xvfb; override the explicit test version via
`LBX_TEST_VSCODE_VERSION` when needed. See [official client guide](https://code.visualstudio.com/api/language-extensions/language-server-extension-guide)
and [VSIX packaging guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension).
No Marketplace publishing is part of this repository task.

## Initial verification

On Linux x64, Node 24, VS Code 1.82.3 CLI: TypeScript compile and all five
unit tests passed; the targeted and unbundled VSIX packages were produced.
The targeted archive had exactly one native executable, mode 0755, matching
SHA256, correct target manifest and all four native notices. The extracted
server passed the three LBX Tools stdio/lifecycle/document protocol tests.
VS Code CLI installed the targeted VSIX in a clean profile. Full graphical
extension-host tests could not run here: no display was available and Xvfb
could not establish a socket. Run the integration commands above on a
desktop before treating the platform as fully validated.
Windows, macOS, remote extension-host and other architecture/runtime
combinations have not been tested or packaged.

MIT licensed. The native server's licenses are included with each targeted VSIX.
