/* Run offline with node tools/test-english-catalog.cjs. This is a source
 * coverage check; screenshots also exercise runtime composition and wrapping. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const {outputText} = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true}
  });
  module._compile(outputText, filename);
};
const catalog = require('../src/i18n/english.ts').default;
const han = /\p{Script=Han}/u;
const slots = text => [...new Set(text.match(/\{(?:\d+|hero|lord|boss|city)\}/g) || [])].sort();
for (const [source, value] of Object.entries(catalog)) {
  assert.equal(typeof value, 'string', source);
  if (source !== '简体中文') assert.doesNotMatch(value, han, source);
  assert.deepEqual(slots(value), slots(source), source);
}
const literals = new Set();
function scan(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
    const filename = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!['dev','i18n'].includes(entry.name)) scan(filename);
      continue;
    }
    if (!filename.endsWith('.ts')) continue;
    const tree = ts.createSourceFile(filename, fs.readFileSync(filename,'utf8'), ts.ScriptTarget.Latest, true);
    function visit(node) {
      if (ts.isCallExpression(node) && /^console\./.test(node.expression.getText(tree))) return;
      let text;
      if (ts.isTemplateExpression(node)) {
        text = node.head.text + node.templateSpans.map((span,i) => '{'+i+'}'+span.literal.text).join('');
      } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
      if (text && han.test(text) && text.length < 1500 && !/[<>][\w/]|=>|\$\{|\.(png|webp|mp3)/.test(text)) literals.add(text);
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
}
scan(path.resolve(__dirname,'../src'));
assert.deepEqual([...literals].filter(s=>!Object.hasOwn(catalog,s)), [], 'Missing English catalog entries');
console.log(literals.size+' source literals and templates covered; '+Object.keys(catalog).length+' catalog values checked.');
