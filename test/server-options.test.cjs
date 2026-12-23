const {test} = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const cp = require('node:child_process');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const {nativeServerOptions, parseServerProfile} = require('../out/server-options');

test('native startup uses the pinned language client stdio branch without injected flags', async t => {
    // The pinned client expects VS Code's extension host when imported.
    // Stub only its editor/base-client imports; run the real node executable
    // transport branch, including its argument construction.
    const entry = require.resolve('vscode-languageclient/lib/node/main.js');
    const originalLoad = Module._load;
    const clientLoad = t.mock.method(Module, '_load', function(request, parent, isMain) {
        if(parent?.filename === entry) {
            if(request==='vscode' || request==='../common/api') return {};
            if(request==='../common/client') return {BaseLanguageClient: class {}};
        }
        return originalLoad.call(this, request, parent, isMain);
    });
    let pinned;
    try { pinned = require(entry); }
    finally { clientLoad.mock.restore(); }

    const captures = [];
    t.mock.method(cp,'spawn',(command,args,options)=>{
        captures.push({command,args:[...args],options});
        const child = new EventEmitter();
        Object.assign(child,{pid:12345,stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});
        return child;
    });
    const command = 'C:\\Users\\me\\build folder\\lbx-lsp.exe';
    async function transport(options) {
        const client={
            _serverOptions:options,
            _getServerWorkingDir: async()=>undefined,
            outputChannel:{append(){}},
            error(){}
        };
        const {reader,writer}=await pinned.LanguageClient.prototype.createMessageTransports.call(client,'utf8');
        assert.ok(reader && writer); // Both paths are stdio; no IPC/socket.
        reader.dispose();
        writer.dispose();
        client._serverProcess.stdin.destroy();
        client._serverProcess.stdout.destroy();
        client._serverProcess.stderr.destroy();
    }
    await transport({command,args:[],options:{shell:false},transport:pinned.TransportKind.stdio});
    assert.deepEqual(captures[0].args,['--stdio']); // reproduce the 0.1.0/0.1.1 startup bug
    await transport(nativeServerOptions(command));
    assert.deepEqual(captures[1].args,['--profile','core']);
    await transport(nativeServerOptions(command,'ladybyte'));
    assert.deepEqual(captures[2].args,['--profile','ladybyte']);
    assert.equal(captures[1].command,command);
    assert.equal(captures[1].options.shell,false);
});

test('profile is a fixed validated enum, not arbitrary CLI input', () => {
    assert.equal(parseServerProfile(undefined),'core');
    assert.equal(parseServerProfile('core'),'core');
    assert.equal(parseServerProfile('ladybyte'),'ladybyte');
    for (const invalid of ['',null,false,1,{},['ladybyte'],'Ladybyte','--stdio','ladybyte --help'])
        assert.throws(()=>nativeServerOptions('lbx-lsp',invalid), /lbx.server.profile must be/);
});
