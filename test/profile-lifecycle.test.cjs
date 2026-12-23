const {test} = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('effective profile changes restart only the single trusted native client', async t => {
    const entry = require.resolve('../out/extension');
    const originalLoad = Module._load;
    let profile = 'core';
    let configurationChanged;
    const calls = [];
    const errors = [];
    const workspace = {
        isTrusted: true,
        getConfiguration(...args) {
            assert.equal(args.length, 0, 'must use window configuration, not folder/document scope');
            return {
                inspect(key) {
                    assert.equal(key, 'lbx.server.path');
                    return {globalValue:'/trusted/lbx-lsp',workspaceValue:'/untrusted/lbx-lsp'};
                },
                get(key) {
                    assert.equal(key,'lbx.server.profile');
                    return profile;
                }
            };
        },
        onDidChangeConfiguration(callback) {
            configurationChanged = callback;
            return {dispose(){}};
        }
    };
    class FakeClient {
        constructor(_id,_name,options) { this.options=options; }
        async start() { calls.push(['start',this.options.command,this.options.args]); }
        async stop() { calls.push(['stop']); }
        async dispose() { calls.push(['dispose']); }
    }
    const vscode = {
        workspace, commands:{registerCommand(){return {dispose(){}};}},
        window:{
            createOutputChannel(){return {appendLine(){},show(){},dispose(){}};},
            async showErrorMessage(message){errors.push(message);}
        }
    };
    const load=t.mock.method(Module,'_load',function(request,parent,isMain) {
        if (parent?.filename===entry) {
            if(request==='vscode') return vscode;
            if(request==='vscode-languageclient/node') return {LanguageClient:FakeClient};
            if(request==='./executable') return {resolveExecutable:async(_root,override)=>override};
        }
        return originalLoad.call(this,request,parent,isMain);
    });
    let extension;
    try { extension=require(entry); }
    finally {load.mock.restore();}
    const context={extensionPath:'/extension',subscriptions:[]};
    const fire=async (affected=true)=>{
        configurationChanged({affectsConfiguration:key=>affected&&key==='lbx.server.profile'});
        await new Promise(resolve=>setImmediate(resolve));
    };
    await extension.activate(context);
    const start=profile=>['start','/trusted/lbx-lsp',['--profile',profile]];
    assert.deepEqual(calls,[start('core')]);
    await fire(); // same effective value must not restart
    assert.deepEqual(calls,[start('core')]);
    profile='ladybyte';
    await fire(false); // unrelated configuration event
    assert.deepEqual(calls,[start('core')]);
    await fire();
    assert.deepEqual(calls,[start('core'),['stop'],['dispose'],start('ladybyte')]);
    profile='--help';
    await fire(); // invalid input must neither stop the current client nor spawn
    assert.deepEqual(calls,[start('core'),['stop'],['dispose'],start('ladybyte')]);
    assert.match(errors[0],/lbx.server.profile must be/);
    profile='core';
    workspace.isTrusted=false;
    await fire(); // no execution in an untrusted window
    assert.equal(calls.length,4);
    workspace.isTrusted=true;
    await fire();
    assert.deepEqual(calls.slice(4),[['stop'],['dispose'],start('core')]);
    await extension.deactivate();
    assert.deepEqual(calls.slice(-2),[['stop'],['dispose']]);
});
