// Compiles the server like `npm run build`, but file by file without type-checking (ts.transpileModule).
// It needs a fraction of the memory and time of a full `tsc`, for building on a small self-hosted server
// (selfhost/, where the engine image is built on the droplet). The code is type-checked where it is
// written (CI and `npm run build`), so the output is the same JavaScript; see build-server.js for the
// checked build. The project has no `const enum`, which is the one construct a per-file transpile can't emit.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { generateCardsIfStale } = require('./generateCardsIfStale');

const cardDataHash = generateCardsIfStale();

const root = path.resolve(__dirname, '..');
const configPath = path.join(root, 'tsconfig.json');
const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
if (error) {
    throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
}
const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root, undefined, configPath);
const options = { ...parsed.options, incremental: false, noEmit: false };
const outDir = options.outDir;
const sourceRoot = path.join(root, 'server');

let count = 0;
for (const file of parsed.fileNames) {
    const relative = path.relative(sourceRoot, file);
    if (relative.startsWith('..')) {
        throw new Error(`${file} is outside server/, so its output path would differ from tsc's`);
    }
    const target = path.join(outDir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });

    if (file.endsWith('.json')) {
        fs.copyFileSync(file, target);
        continue;
    }
    if (file.endsWith('.d.ts')) {
        continue;
    }

    const jsTarget = target.replace(/\.ts$/, '.js');
    const { outputText, sourceMapText, diagnostics } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: options,
        fileName: file,
        reportDiagnostics: true,
    });
    const errors = (diagnostics || []).filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
    if (errors.length > 0) {
        throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`);
    }
    fs.writeFileSync(jsTarget, outputText);
    if (sourceMapText) {
        fs.writeFileSync(`${jsTarget}.map`, sourceMapText);
    }
    count++;
}

fs.writeFileSync(path.join(outDir, 'card-data-hash.txt'), cardDataHash);
console.log(`Transpiled ${count} files into ${path.relative(root, outDir)} (no type check)`);
