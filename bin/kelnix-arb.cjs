#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const command = process.argv[2] || 'help';
const isWindows = process.platform === 'win32';
const python = isWindows ? 'py' : (process.env.PYTHON || 'python3');
const venvPython = isWindows
  ? path.join(ROOT, '.venv-ctrader', 'Scripts', 'python.exe')
  : path.join(ROOT, '.venv-ctrader', 'bin', 'python');

function run(bin, args, options = {}) {
  const result = spawnSync(bin, args, { cwd: ROOT, stdio: 'inherit', shell: isWindows, ...options });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
  return result.status ?? 1;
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

function loadProjectEnv() {
  const file = path.join(ROOT, '.env.local');
  const env = { ...process.env };
  if (!fs.existsSync(file)) return env;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\\r?\\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\\s*=\\s*(.*)$/);
    if (!match || env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    env[match[1]] = value;
  }
  return env;
}

function pythonVersion() {
  const result = spawnSync(python, isWindows ? ['-3', '--version'] : ['--version'], { cwd: ROOT, encoding: 'utf8', shell: isWindows });
  if (result.status !== 0) return null;
  const match = (result.stdout + result.stderr).match(/Python (\\d+)\\.(\\d+)/);
  return match ? { major: Number(match[1]), minor: Number(match[2]), text: (result.stdout + result.stderr).trim() } : null;
}

function installPython() {
  const version = pythonVersion();
  if (!version || version.major !== 3 || version.minor < 10) {
    console.error('Python 3.10 or newer is required for the cTrader adapter. Install Python and rerun kelnix-arb install.');
    process.exitCode = 1;
    return;
  }
  if (!fs.existsSync(venvPython)) {
    const created = run(python, isWindows
      ? ['-3', '-m', 'venv', path.join(ROOT, '.venv-ctrader')]
      : ['-m', 'venv', path.join(ROOT, '.venv-ctrader')]);
    if (created !== 0) return;
  }
  const pip = run(venvPython, ['-m', 'pip', 'install', '--upgrade', 'pip']);
  if (pip !== 0) return;
  run(venvPython, ['-m', 'pip', 'install', '-r', path.join(ROOT, 'ctrader', 'requirements.txt')]);
}

function help() {
  console.log(`Kelnix Arbitrage Terminal
Usage: kelnix-arb <command>

Commands:
  install   Install Node.js and Python adapter dependencies; create local config
  start     Start the local Kelnix dashboard (read-only)
  ctrader   Start the read-only cTrader quote adapter
  build     Build the production application
  serve     Run the production application
  test      Run automated tests
  check     Run typecheck, tests, and production build
  doctor    Check runtimes, dependencies, and local configuration
  help      Show this help

Broker credentials and approvals are not installed automatically. The scanner is read-only.
`);
}

try {
  switch (command) {
    case 'install':
      ensureEnv();
      if (run('npm', ['install']) !== 0) break;
      installPython();
      break;
    case 'start': {
      if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
        console.error('Dependencies are missing. Run: kelnix-arb install');
        process.exit(1);
      }
      const host = process.env.COLAB_RELEASE_TAG || process.env.COLAB_GPU ? '0.0.0.0' : '127.0.0.1';
      console.log(`Starting Kelnix at http://127.0.0.1:3000 (bind: ${host}; Ctrl+C to stop)`);
      const child = spawn('npm', ['run', 'dev', '--', '--hostname', host], { cwd: ROOT, stdio: 'inherit', shell: isWindows });
      child.on('exit', code => { process.exitCode = code ?? 1; });
      for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
      break;
    }
    case 'ctrader': {
      if (!fs.existsSync(venvPython)) {
        console.error('Python adapter is not installed. Run: kelnix-arb install');
        process.exit(1);
      }
      const child = spawn(venvPython, [path.join(ROOT, 'ctrader', 'kelnix_ctrader_quotes.py')], {
        cwd: ROOT, stdio: 'inherit', env: loadProjectEnv(),
      });
      child.on('exit', code => { process.exitCode = code ?? 1; });
      for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
      break;
    }
    case 'build': run('npm', ['run', 'build']); break;
    case 'serve': run('npm', ['run', 'start', '--', '--hostname', '127.0.0.1']); break;
    case 'test': run('npm', ['test']); break;
    case 'check':
      if (run('npm', ['run', 'typecheck']) !== 0) break;
      if (run('npm', ['test']) !== 0) break;
      run('npm', ['run', 'build']);
      break;
    case 'doctor': {
      console.log('Kelnix terminal diagnostics');
      const nodeOk = Number(process.versions.node.split('.')[0]) >= 20;
      console.log('Node:', process.version, nodeOk ? '(OK)' : '(requires Node 20+)');
      const npm = spawnSync('npm', ['--version'], { cwd: ROOT, encoding: 'utf8' });
      console.log('npm:', npm.status === 0 ? npm.stdout.trim() : 'not found');
      const py = pythonVersion();
      console.log('Python:', py ? py.text + (py.major === 3 && py.minor >= 10 ? ' (OK)' : ' (requires 3.10+)') : 'not found');
      console.log('Node dependencies:', fs.existsSync(path.join(ROOT, 'node_modules')) ? 'installed' : 'missing — run kelnix-arb install');
      console.log('cTrader Python environment:', fs.existsSync(venvPython) ? 'created' : 'missing — run kelnix-arb install');
      console.log('Local config:', fs.existsSync(path.join(ROOT, '.env.local')) ? 'present' : 'missing — run kelnix-arb install');
      console.log('Project:', ROOT);
      if (!nodeOk || npm.status !== 0 || !py || py.major !== 3 || py.minor < 10 || !fs.existsSync(venvPython)) process.exitCode = 1;
      break;
    }
    default: help();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
