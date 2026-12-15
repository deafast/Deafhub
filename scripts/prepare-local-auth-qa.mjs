import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const project = join(tmpdir(), 'deafhub-auth-qa');
const supabase = join(project, 'supabase');
const migrations = join(supabase, 'migrations');
const baseline = ['profiles', 'competition', 'tournament-engine', 'tournament-operations'];

try {
  await mkdir(project);
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.error(`QA directory already exists. Preserved: ${project}`);
  process.exit(1);
}
await mkdir(migrations, { recursive: true });
await copyFile(join(repo, 'maintenance', 'local-auth-qa.toml'), join(supabase, 'config.toml'));

for (const [index, name] of baseline.entries()) {
  const sql = await readFile(join(repo, 'db', name + '.sql'), 'utf8');
  await writeFile(join(migrations, `2026101800000${index}_${name.replaceAll('-', '_')}.sql`), sql.replaceAll('\r\n', '\n'));
}
const projectMigrations = await readdir(join(repo, 'supabase', 'migrations'));
for (const name of projectMigrations.filter(name => /^\d{14}_.+\.sql$/.test(name)).sort()) {
  const sql = await readFile(join(repo, 'supabase', 'migrations', name), 'utf8');
  await writeFile(join(migrations, name), sql.replaceAll('\r\n', '\n'), { flag: 'wx' });
}
console.log(project);
