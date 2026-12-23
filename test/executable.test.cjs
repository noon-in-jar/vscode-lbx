const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {hostTarget, executableName, resolveExecutable} = require('../out/executable');

test('only proposed platform pairs; native names', () => {
    for (const [platform, arch] of [['win32','x64'],['linux','x64'],['darwin','x64'],['darwin','arm64']])
        assert.equal(hostTarget(platform,arch), platform+'-'+arch);
    assert.equal(hostTarget('linux','riscv64'), undefined);
    assert.equal(hostTarget('win32','arm64'), undefined);
    assert.equal(executableName('win32-x64'), 'lbx-lsp.exe');
    assert.equal(executableName('darwin-arm64'), 'lbx-lsp');
});
test('override precedence, spaces, missing and relative path', async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lbx path '));
    t.after(() => fs.rm(root,{recursive:true,force:true}));
    const custom = path.join(root, process.platform === 'win32' ? 'custom server.exe' : 'custom server');
    await fs.writeFile(custom,'', {mode:0o755});
    assert.equal(await resolveExecutable(root,custom,process.platform,'riscv64'),custom);
    await assert.rejects(resolveExecutable(root,'relative'),/absolute/);
    await assert.rejects(resolveExecutable(root,custom+'-missing'),/missing|\.exe/);
    await assert.rejects(resolveExecutable(root, '', 'linux','riscv64'), /No bundled/);
    if(process.platform !== 'win32') {
        await fs.chmod(custom,0o644);
        await assert.rejects(resolveExecutable(root,custom),/not executable/);
    }
});
test('bundled metadata, correct host target and executable permission', async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(),'lbx-bundle-'));
    t.after(() => fs.rm(root,{recursive:true,force:true}));
    const dir = path.join(root,'server');
    await fs.mkdir(dir);
    await assert.rejects(resolveExecutable(root,'','linux','x64'),/metadata/);
    await fs.writeFile(path.join(dir,'artifact.json'),JSON.stringify({target:'darwin-x64'}));
    await assert.rejects(resolveExecutable(root,'','linux','x64'),/does not match/);
    await fs.writeFile(path.join(dir,'artifact.json'),JSON.stringify({target:'linux-x64'}));
    const binary = path.join(dir,'lbx-lsp');
    await assert.rejects(resolveExecutable(root,'','linux','x64'),/missing/);
    await fs.writeFile(binary,'',{mode:0o755});
    assert.equal(await resolveExecutable(root,'','linux','x64'),binary);
});
