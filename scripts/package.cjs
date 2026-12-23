const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {stage} = require('./artifact.cjs');
const root = path.resolve(__dirname,'..');
const directory = path.join(root,'server');
const args = process.argv.slice(2);
const unbundled = args.length === 1 && args[0] === '--unbundled';
if (!unbundled && args.length !== 5) {
    console.error('Usage: npm run package:target -- TARGET EXECUTABLE LICENSE_DIR TOOLS_REVISION SHA256');
    process.exit(1);
}
if (fs.existsSync(directory)) {
    console.error('Remove or move the existing server/ staging directory first. Refusing to overwrite.');
    process.exit(1);
}
const [target,binary,licenses,revision,sha256] = args;
const output = path.join(root,'dist','vscode-lbx-'+(unbundled?'unbundled':target)+'.vsix');
try {
    if (!unbundled) stage(directory,target,binary,licenses,revision,sha256);
    fs.mkdirSync(path.dirname(output),{recursive:true});
    const cli = require.resolve('@vscode/vsce/vsce');
    execFileSync(process.execPath,[cli,'package',...(unbundled?[]:['--target',target]),'--out',output],{cwd:root,stdio:'inherit'});
    console.log('Created '+output);
} finally {
    if (!unbundled) fs.rmSync(directory,{recursive:true,force:true});
}
