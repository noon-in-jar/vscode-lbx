const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath, runTests} = require('@vscode/test-electron');

async function main() {
    const [mode, artifact] = process.argv.slice(2);
    if (!['--override','--vsix'].includes(mode) || !artifact) throw new Error(
        'Usage: npm run test:integration -- --override ABSOLUTE_SERVER_PATH | --vsix VSIX_PATH');
    const root = path.resolve(__dirname,'..');
    const temp = await fs.mkdtemp(path.join(os.tmpdir(),'vscode-lbx-integration-'));
    const user = path.join(temp,'user'), extensions = path.join(temp,'extensions'), workspace = path.join(temp,'workspace');
    try {
        await fs.mkdir(workspace);
        await fs.mkdir(extensions);
        await fs.mkdir(path.join(user,'User'),{recursive:true});
        await fs.writeFile(path.join(user,'User','settings.json'),JSON.stringify({
            'security.workspace.trust.enabled':false, 'editor.semanticHighlighting.enabled':true,
            ...(mode==='--override'?{'lbx.server.path':path.resolve(artifact)}:{})
        }));
        // A checkout cannot select its own executable, even in a trusted workspace.
        await fs.mkdir(path.join(workspace,'.vscode'));
        await fs.writeFile(path.join(workspace,'.vscode','settings.json'),JSON.stringify({
            'lbx.server.path':path.join(temp,'nonexistent-workspace-server')
        }));
        const code = await downloadAndUnzipVSCode({version:process.env.LBX_TEST_VSCODE_VERSION||'1.82.3'});
        const launchArgs = ['--user-data-dir',user,'--extensions-dir',extensions,
            '--disable-workspace-trust','--disable-gpu','--skip-welcome','--skip-release-notes'];
        const env = {...process.env,LBX_TEST_WORKSPACE:workspace};
        let extensionDevelopmentPath=root;
        if(mode==='--vsix') {
            const [cli,...args]=resolveCliArgsFromVSCodeExecutablePath(code,{reuseMachineInstall:true});
            const cliArgs=[...args,'--user-data-dir',user,'--extensions-dir',extensions,
                '--install-extension',path.resolve(artifact)];
            if(process.platform==='win32') {
                // code.cmd normally launches Electron with ELECTRON_RUN_AS_NODE.
                // Invoke its JS entry directly to avoid shell quoting paths.
                execFileSync(code,[path.join(path.dirname(code),'resources','app','out','cli.js'),...cliArgs],
                    {stdio:'inherit',env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}});
            } else execFileSync(cli,cliArgs,{stdio:'inherit'});
            const installed=await fs.readdir(extensions);
            const match=installed.find(name=>name.startsWith('noon-in-jar.vscode-lbx-'));
            if(!match) throw new Error('VSIX was not installed into the fresh extensions profile.');
            extensionDevelopmentPath=path.join(extensions,match);
        }
        await runTests({vscodeExecutablePath:code,extensionDevelopmentPath,
            extensionTestsPath:path.join(root,'test','integration.cjs'),
            launchArgs:[...launchArgs,workspace],extensionTestsEnv:env});
    } finally { await fs.rm(temp,{recursive:true,force:true}); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
