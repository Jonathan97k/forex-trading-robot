#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const command = process.argv[2] || 'help';

function run(bin, args, options = {}) {
  const result = spawnSync(bin, args, { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32', ...options });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

function ensureEnv() {
  const target = path.join(ROOT, '.env.local');
  const example = path.join(ROOT, '.env.example');
  if (!fs.existsSync(target) && fs.existsSync(example)) {
    fs.copyFileSync(example, target, fs.constants.COPYFILE_EXCL);
    try { fs.chmodSync(target, 0o600); } catch {}
    console.log('Created .env.local from .env.example. Add credentials locally; never commit this file.');
  } else {
    console.log(fs.existsSync(target) ? '.env.local already exists.' : 'No .env.example found; configure environment variables manually.');
  }
}

function help() {
  console.log(`Kelnix Arbitrage Terminal
Usage: kelnix-arb <command>

Commands:
  install   Install project dependencies and create local configuration
  start     Start the local Kelnix dashboard (read-only)
  build     Build the production application
  serve     Run the production application
  test      Run automated tests
  check     Run typecheck, tests, and production build
  doctor    Check Node.js, npm, dependencies, and local configuration
  help      Show this help

The scanner is read-only. It does not place trades.
`);
}

try {
  switch (command) {
    case 'install':
      ensureEnv();
      run('npm', ['install']);
      break;
    case 'start':
      if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
        console.error('Dependencies are missing. Run: kelnix-arb install');
        process.exit(1);
      }
      const host = process.env.COLAB_RELEASE_TAG || process.env.COLAB_GPU ? '0.0.0.0' : '127.0.0.1';
      console.log(`Starting Kelnix at http://127.0.0.1:3000 (bind: ${host}; Ctrl+C to stop)`);
      const child = spawn('npm', ['run', 'dev', '--', '--hostname', host], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
      child.on('exit', code => { process.exitCode = code ?? 1; });
      for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
      break;
    case 'build': run('npm', ['run', 'build']); break;
    case 'serve': run('npm', ['run', 'start', '--', '--hostname', '127.0.0.1']); break;
    case 'test': run('npm', ['test']); break;
    case 'check':
      run('npm', ['run', 'typecheck']);
      if (process.exitCode) break;
      run('npm', ['test']);
      if (process.exitCode) break;
      run('npm', ['run', 'build']);
      break;
    case 'doctor': {
      console.log('Kelnix terminal diagnostics');
      console.log('Node:', process.version, Number(process.versions.node.split('.')[0]) >= 20 ? '(OK)' : '(requires Node 20+)');
      const npm = spawnSync('npm', ['--version'], { cwd: ROOT, encoding: 'utf8' });
      console.log('npm:', npm.status === 0 ? npm.stdout.trim() : 'not found');
      console.log('Dependencies:', fs.existsSync(path.join(ROOT, 'node_modules')) ? 'installed' : 'missing — run kelnix-arb install');
      console.log('Local config:', fs.existsSync(path.join(ROOT, '.env.local')) ? 'present' : 'missing — run kelnix-arb install');
      console.log('Project:', ROOT);
      if (Number(process.versions.node.split('.')[0]) < 20 || npm.status !== 0) process.exitCode = 1;
      break;
    }
    default: help();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
