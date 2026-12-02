const ts = require('typescript');
const { pathToFileURL } = require('url');

// @nestjs/* 12 publishes ESM. Node 20.19 can require() it; Jest's vm cannot.
// Downlevel just those packages so the existing ts-jest suite keeps running.
module.exports = {
  process(src, filename) {
    let code = src.replace(
      /const require = createRequire\(import\.meta\.url\);/,
      'const nodeRequire = createRequire(import.meta.url);',
    );
    if (code !== src) {
      code = code.replace(/\brequire\(/g, 'nodeRequire(');
    }
    code = code.replaceAll(
      'import.meta.url',
      JSON.stringify(pathToFileURL(filename).href),
    );

    const out = ts.transpileModule(code, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    return { code: out.outputText };
  },
};
