import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(import.meta.url);
const key = createPrivateKey(await readFile(process.env.LUMA_CATALOG_KEY));
const publicKey = createPublicKey(key);
const trust = (await readFile('products/web/trust.txt', 'utf8')).trim();
if (
  publicKey.export({ type: 'spki', format: 'der' }).toString('base64') !== trust
)
  throw Error('Wrong Luma catalog key');

// All packages share the renderer and hooks of their host, including lucide components.
const shared = {
  name: 'luma-runtime',
  setup(b) {
    b.onResolve(
      { filter: /^(react|react-dom|react\/jsx-runtime)$/ },
      ({ path }) => ({ path, namespace: 'host' }),
    );
    b.onLoad({ filter: /.*/, namespace: 'host' }, ({ path }) => ({
      contents:
        'const lib = globalThis.__lumaRuntime[' +
        JSON.stringify(path) +
        ']; export default lib; export const {' +
        Object.keys(require(path))
          .filter((k) => k !== 'default')
          .join(',') +
        '} = lib;',
    }));
  },
};

const apps = JSON.parse(await readFile('products/addons.json', 'utf8'));
const targets = new Set(process.argv.slice(2));
for (const id of targets) {
  if (!apps.some((app) => app.id === id))
    throw Error('Unknown application: ' + id);
}
for (const { id, version, entry } of apps) {
  if (targets.size && !targets.has(id)) continue;
  const result = await build({
    stdin: {
      contents: 'export { ' + entry + ' as default } from "./' + entry + '";',
      resolveDir: 'src/components',
    },
    bundle: true,
    write: false,
    format: 'esm',
    minify: true,
    target: 'es2022',
    jsx: 'automatic',
    plugins: [shared],
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  if (result.outputFiles.length !== 1)
    throw Error('Expected one module per application');
  const body = Buffer.concat([
    Buffer.from(JSON.stringify({ format: 1, id, version }) + '\n'),
    result.outputFiles[0].contents,
  ]);
  const folder = 'builds/2.2.2/apps';
  const target = folder + '/' + id + '-' + version + '.luma';
  await mkdir(folder, { recursive: true });
  const opts = { key: publicKey, dsaEncoding: 'ieee-p1363' };
  const old = await readFile(target).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (
    old?.subarray(64).equals(body) &&
    verify('sha256', body, opts, old.subarray(0, 64))
  )
    continue;
  if (old)
    throw Error(
      'Bump ' +
        id +
        ' version in products/addons.json before publishing a change',
    );
  const data = Buffer.concat([sign('sha256', body, { ...opts, key }), body]);
  if (data.length > 2 * 1024 * 1024)
    throw Error('Package exceeds host limit: ' + id);
  await writeFile(target, data);
  console.log(target, data.length);
}
