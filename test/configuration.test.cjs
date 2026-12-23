const {test} = require('node:test');
const assert = require('node:assert/strict');
const {inspectUserPath, configureHint} = require('../out/configuration');

test('only the inspected User path can choose an executable', () => {
    const trusted = 'C:\\Users\\me\\build\\lbx-lsp.exe';
    assert.deepEqual(inspectUserPath({
        globalValue: trusted, workspaceValue: 'workspace.exe',
        workspaceFolderValue: 'folder.exe', globalLanguageValue: 'language.exe'
    }), {path: trusted, ignored: true});
    assert.deepEqual(inspectUserPath({globalValue:trusted}), {path:trusted, ignored:false});
    assert.deepEqual(inspectUserPath({globalValue:'', workspaceValue:'workspace.exe'}), {path:'', ignored:true});
    assert.deepEqual(inspectUserPath({workspaceFolderLanguageValue:'/malicious'}), {path:'', ignored:true});
    assert.deepEqual(inspectUserPath(undefined), {path:'', ignored:false});
});
test('malformed User setting is not silently converted to bundled fallback', () => {
    for(const globalValue of [null, 7, false, {}, []])
        assert.throws(()=>inspectUserPath({globalValue}),/must be a string/);
    assert.match(configureHint,/active profile/);
    assert.match(configureHint,/Remote Settings/);
    assert.match(configureHint,/Workspace, folder, and language-specific settings cannot select/);
});
