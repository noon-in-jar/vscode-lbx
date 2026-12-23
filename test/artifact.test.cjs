const {test} = require('node:test');
const assert = require('node:assert/strict');
const {detectTarget,stage} = require('../scripts/artifact.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

function elf() {
    const b=Buffer.alloc(64);
    Buffer.from([0x7f,69,76,70,2,1]).copy(b);
    b.writeUInt16LE(3,16); b.writeUInt16LE(62,18); return b;
}
test('executable header architecture verification',()=>{
    assert.equal(detectTarget(elf()),'linux-x64');
    const pe=Buffer.alloc(128); pe.write('MZ'); pe.writeUInt32LE(64,60);
    pe.writeUInt32LE(0x4550,64); pe.writeUInt16LE(0x8664,68);
    assert.equal(detectTarget(pe),'win32-x64');
    for (const [cpu,target] of [[0x1000007,'darwin-x64'],[0x100000c,'darwin-arm64']]) {
        const macho=Buffer.alloc(32); macho.writeUInt32LE(0xfeedfacf); macho.writeUInt32LE(cpu,4); macho.writeUInt32LE(2,12);
        assert.equal(detectTarget(macho),target);
    }
    assert.throws(()=>detectTarget(Buffer.from('not executable')),/recognized/);
});
test('staging rejects target/checksum mismatch and records notices',t=>{
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),'lbx-stage-'));
    t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
    const bin=path.join(temp,'binary'), dir=path.join(temp,'server');
    fs.writeFileSync(bin,elf());
    const sha=crypto.createHash('sha256').update(elf()).digest('hex');
    const rev='a'.repeat(40);
    assert.throws(()=>stage(dir,'darwin-x64',bin,temp,rev,sha),/does not match/);
    assert.throws(()=>stage(dir,'linux-x64',bin,temp,rev,'0'.repeat(64)),/SHA256 mismatch/);
    assert.throws(()=>stage(dir,'linux-x64',bin,temp,rev,sha),/ENOENT/);
    for(const n of ['LICENSE','lbx.txt','lsp-framework.txt','lsp-framework-third-party.md']) fs.writeFileSync(path.join(temp,n),'notice');
    stage(dir,'linux-x64',bin,temp,rev,sha);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'artifact.json'))).sha256,sha);
    assert.deepEqual(fs.readFileSync(path.join(dir,'lbx-lsp')),elf());
    if(process.platform!=='win32') assert.equal(fs.statSync(path.join(dir,'lbx-lsp')).mode&0o111,0o111);
});
