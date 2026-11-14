import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from '@babel/parser';

const preloadSource = await readFile('src/main/preload.ts', 'utf8');
const declarationSource = await readFile('src/renderer/api/windowApi.d.ts', 'utf8');
const preload = parse(preloadSource, { sourceType: 'module', plugins: ['typescript'] });
const declaration = parse(declarationSource, { sourceType: 'module', plugins: ['typescript'] });
const mainSources = [];

async function collectTypeScriptFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await collectTypeScriptFiles(path);
    else if (entry.isFile() && entry.name.endsWith('.ts')) mainSources.push([path, await readFile(path, 'utf8')]);
  }
}

await collectTypeScriptFiles('src/main');

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  visit(node);
  for (const [key, value] of Object.entries(node)) {
    if (key !== 'loc' && key !== 'start' && key !== 'end') walk(value, visit);
  }
}

function propertyName(property) {
  if (!property?.key) return undefined;
  if (property.key.type === 'Identifier') return property.key.name;
  if (property.key.type === 'StringLiteral') return property.key.value;
  return undefined;
}

function objectProperties(node, acceptedTypes) {
  return new Map((node?.properties || [])
    .filter(property => acceptedTypes.includes(property.type))
    .map(property => [propertyName(property), property])
    .filter(([name]) => name));
}

let runtimeApi;
walk(preload, node => {
  if (node.type === 'VariableDeclarator' && node.id?.name === 'api' && node.init?.type === 'ObjectExpression') {
    runtimeApi = node.init;
  }
});

let declaredApi;
walk(declaration, node => {
  if (node.type !== 'TSInterfaceDeclaration' || node.id?.name !== 'Window') return;
  const apiProperty = node.body.body.find(member => propertyName(member) === 'api');
  if (apiProperty?.typeAnnotation?.typeAnnotation?.type === 'TSTypeLiteral') {
    declaredApi = apiProperty.typeAnnotation.typeAnnotation;
  }
});

if (!runtimeApi || !declaredApi) throw new Error('Could not locate preload api object and Window.api declaration.');

const runtimeGroups = objectProperties(runtimeApi, ['ObjectProperty', 'ObjectMethod']);
const declaredGroups = new Map(declaredApi.members
  .filter(member => member.type === 'TSPropertySignature' || member.type === 'TSMethodSignature')
  .map(member => [propertyName(member), member])
  .filter(([name]) => name));
const errors = [];

function compare(label, runtime, declared) {
  for (const name of runtime.keys()) if (!declared.has(name)) errors.push(`${label}: runtime-only "${name}"`);
  for (const name of declared.keys()) if (!runtime.has(name)) errors.push(`${label}: declaration-only "${name}"`);
}

compare('Window.api', runtimeGroups, declaredGroups);
for (const [group, runtimeProperty] of runtimeGroups) {
  const declaredProperty = declaredGroups.get(group);
  const runtimeNode = runtimeProperty.value;
  const declaredNode = declaredProperty?.typeAnnotation?.typeAnnotation;
  if (runtimeNode?.type !== 'ObjectExpression' || declaredNode?.type !== 'TSTypeLiteral') continue;
  compare(
    `Window.api.${group}`,
    objectProperties(runtimeNode, ['ObjectProperty', 'ObjectMethod']),
    new Map(declaredNode.members
      .filter(member => member.type === 'TSPropertySignature' || member.type === 'TSMethodSignature')
      .map(member => [propertyName(member), member])
      .filter(([name]) => name)),
  );
}

function ipcChannel(node) {
  if (node?.type !== 'MemberExpression' || node.computed) return undefined;
  if (node.object?.type !== 'Identifier' || node.object.name !== 'IPC' || node.property?.type !== 'Identifier') return undefined;
  return node.property.name;
}

const invokeChannels = new Set();
walk(preload, node => {
  if (node.type !== 'CallExpression') return;
  const isInvoke = node.callee?.type === 'Identifier' && node.callee.name === 'invoke'
    || node.callee?.type === 'MemberExpression' && node.callee.property?.name === 'invoke';
  if (isInvoke) {
    const channel = ipcChannel(node.arguments?.[0]);
    if (channel) invokeChannels.add(channel);
  }
});

const handledChannels = new Set();
for (const [, source] of mainSources) {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript'] });
  walk(ast, node => {
    if (node.type !== 'CallExpression') return;
    const callee = node.callee;
    const isHandler = callee?.type === 'Identifier' && callee.name === 'registerHandler'
      || callee?.type === 'MemberExpression' && callee.object?.type === 'Identifier'
        && callee.object.name === 'ipcMain' && callee.property?.name === 'handle';
    if (!isHandler) return;
    const channel = ipcChannel(node.arguments?.[0]);
    if (channel) handledChannels.add(channel);
  });
}

for (const channel of invokeChannels) {
  if (!handledChannels.has(channel)) errors.push(`IPC.${channel}: exposed through preload invoke but no main-process handler was found`);
}

if (errors.length) {
  console.error('Preload API and Window.api declaration are out of sync:');
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Preload API parity passed (${runtimeGroups.size} API groups, ${invokeChannels.size} invoked channels with main handlers).`);
}
