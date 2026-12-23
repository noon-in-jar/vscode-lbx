const vscode = require('vscode');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

async function until(predicate, description) {
    const end=Date.now()+15000;
    while(Date.now()<end) {
        const value=await predicate();
        if(value) return value;
        await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw new Error('Timed out: '+description);
}
exports.run = async function () {
    const extension=vscode.extensions.getExtension('noon-in-jar.vscode-lbx');
    assert.ok(extension);
    const valid='return <Card title="hello">text</Card>;';
    const invalid=valid.replace('</Card>','</Other>');
    const file=path.join(process.env.LBX_TEST_WORKSPACE,'sample.lbx');
    await fs.writeFile(file,invalid);
    const doc=await vscode.workspace.openTextDocument(file);
    assert.equal(doc.languageId,'lbx');
    const editor=await vscode.window.showTextDocument(doc);
    await until(()=>extension.isActive,'language activation');
    await until(()=>vscode.languages.getDiagnostics(doc.uri).some(d=>d.code==='LBX1002'),'server diagnostics');
    await editor.edit(builder=>builder.replace(new vscode.Range(doc.positionAt(0),doc.positionAt(doc.getText().length)),valid));
    await until(()=>vscode.languages.getDiagnostics(doc.uri).length===0,'diagnostics cleared');
    const tokens=await until(async()=>{
        const t=await vscode.commands.executeCommand('vscode.provideDocumentSemanticTokens',doc.uri);
        return t?.data?.length?t:undefined;
    },'semantic tokens from server');
    assert.ok(tokens.data.length>0);
    const header=path.join(process.env.LBX_TEST_WORKSPACE,'sample.lbxh');
    await fs.writeFile(header,valid);
    assert.equal((await vscode.workspace.openTextDocument(header)).languageId,'lbx');
    await vscode.commands.executeCommand('lbx.restartServer');
    await until(async()=>{
        const t=await vscode.commands.executeCommand('vscode.provideDocumentSemanticTokens',doc.uri);
        return t?.data?.length>0;
    },'semantic tokens after explicit restart');
    // A Core diagnostic must disappear after the workspace switches its single
    // server process to Ladybyte, then reappear on switching back.
    const styled='@style "app://main.css";\nauto view(){ return <Label/>; }';
    await editor.edit(builder=>builder.replace(new vscode.Range(doc.positionAt(0),doc.positionAt(doc.getText().length)),styled));
    const profileError=()=>vscode.languages.getDiagnostics(doc.uri).some(d=>(typeof d.code==='object'?d.code.value:d.code)==='LBX1007');
    await until(profileError,'Core rejects Ladybyte @style');
    await vscode.workspace.getConfiguration().update('lbx.server.profile','ladybyte',vscode.ConfigurationTarget.Workspace);
    await until(async()=>{
        const t=await vscode.commands.executeCommand('vscode.provideDocumentSemanticTokens',doc.uri);
        return t?.data?.length>0 && vscode.languages.getDiagnostics(doc.uri).length===0;
    },'Ladybyte accepts @style after automatic restart');
    await vscode.workspace.getConfiguration().update('lbx.server.profile','core',vscode.ConfigurationTarget.Workspace);
    await until(profileError,'Core diagnostic returns after automatic restart');
    await require(path.join(extension.extensionPath,'out','extension.js')).deactivate();
    await until(async()=>!(await vscode.commands.executeCommand('vscode.provideDocumentSemanticTokens',doc.uri))?.data?.length,
        'semantic provider unregistered after deactivation');
    console.log('LBX integration: activation, diagnostics, edit, semantic tokens, file types, restart, profile switching, deactivation passed.');
};
