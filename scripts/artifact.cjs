const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const targets = ['win32-x64','linux-x64','darwin-x64','darwin-arm64'];

function detectTarget(bytes) {
    // Refuse unknown/fat binaries rather than guessing a platform from names.
    if (bytes.length >= 64 && bytes.subarray(0,4).equals(Buffer.from([0x7f,0x45,0x4c,0x46])) &&
        bytes[4] === 2 && bytes[5] === 1 && [2,3].includes(bytes.readUInt16LE(16)) &&
        bytes.readUInt16LE(18) === 62) return 'linux-x64';
    if (bytes.length >= 64 && bytes.toString('ascii',0,2) === 'MZ') {
        const offset = bytes.readUInt32LE(60);
        if (offset <= bytes.length-24 && bytes.readUInt32LE(offset) === 0x4550 &&
            bytes.readUInt16LE(offset+4) === 0x8664 && (bytes.readUInt16LE(offset+22)&0x2000) === 0)
            return 'win32-x64';
    }
    if (bytes.length >= 32 && bytes.readUInt32LE(0) === 0xfeedfacf && bytes.readUInt32LE(12) === 2) {
        const cpu = bytes.readUInt32LE(4);
        if (cpu === 0x1000007) return 'darwin-x64';
        if (cpu === 0x100000c) return 'darwin-arm64';
    }
    throw new Error('Artifact is not a recognized native executable for a proposed target.');
}

function stage(directory, target, binary, licenseDir, revision, expectedSha256) {
    if (!targets.includes(target)) throw new Error('Unsupported package target.');
    if (!/^[0-9a-f]{40,64}$/i.test(revision)) throw new Error('Supply the verified full tools revision.');
    if (!/^[0-9a-f]{64}$/i.test(expectedSha256)) throw new Error('Supply the independently verified SHA256.');
    const bytes = fs.readFileSync(binary);
    if (detectTarget(bytes) !== target) throw new Error('Artifact architecture/format does not match target.');
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha256 !== expectedSha256.toLowerCase()) throw new Error('Artifact SHA256 mismatch.');
    const required = ['LICENSE','lbx.txt','lsp-framework.txt','lsp-framework-third-party.md'];
    const licenses = required.map(name => {
        const contents = fs.readFileSync(path.join(licenseDir,name));
        if (!contents.length) throw new Error('Empty license notice: '+name);
        return [name,contents];
    });
    fs.mkdirSync(directory);
    const executable = path.join(directory,target.startsWith('win32-')?'lbx-lsp.exe':'lbx-lsp');
    fs.writeFileSync(executable, bytes, {mode:0o755});
    if (process.platform !== 'win32') fs.chmodSync(executable,0o755);
    fs.mkdirSync(path.join(directory,'licenses'));
    for (const [name,contents] of licenses) fs.writeFileSync(path.join(directory,'licenses',name),contents);
    fs.writeFileSync(path.join(directory,'artifact.json'),JSON.stringify({
        target, revision, sha256, source:'https://github.com/noon-in-jar/lbx-tools',
        licenses: required.map(name=>'licenses/'+name)
    },null,2)+'\n');
}
module.exports = {detectTarget, stage};
