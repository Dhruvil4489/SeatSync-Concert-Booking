import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.join(rootDir, 'seat-sync', 'backend');
const frontendDir = path.join(rootDir, 'seat-sync', 'frontend');
const isWindows = process.platform === 'win32';

function ensureFrontendDeps() {
  if (existsSync(path.join(frontendDir, 'node_modules'))) {
    return;
  }
  console.log('[setup] Installing frontend dependencies...');
  const result = isWindows
    ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm install'], {
        cwd: frontendDir,
        stdio: 'inherit',
      })
    : spawnSync('npm', ['install'], {
        cwd: frontendDir,
        stdio: 'inherit',
      });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function prefixStream(stream, label, writeFn) {
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  rl.on('line', (line) => {
    writeFn(`[${label}] ${line}\n`);
  });
}

function killTree(child) {
  if (!child || child.pid == null || child.killed) {
    return;
  }
  if (isWindows) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
  } else {
    child.kill('SIGTERM');
  }
}

ensureFrontendDeps();

console.log('Starting SeatSync...');
console.log('  Backend : http://localhost:5000');
console.log('  Frontend: http://localhost:5173');
console.log('Press Ctrl+C to stop both servers.\n');

const backendArgs = ['run'];
if (existsSync(path.join(backendDir, 'obj', 'project.assets.json'))) {
  backendArgs.push('--no-restore');
}
backendArgs.push('--urls', 'http://localhost:5000');

const backend = spawn('dotnet', backendArgs, {
  cwd: backendDir,
  stdio: ['ignore', 'pipe', 'pipe'],
});

const frontend = isWindows
  ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm run dev'], {
      cwd: frontendDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  : spawn('npm', ['run', 'dev'], {
      cwd: frontendDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

prefixStream(backend.stdout, 'backend', (s) => process.stdout.write(s));
prefixStream(backend.stderr, 'backend', (s) => process.stderr.write(s));
prefixStream(frontend.stdout, 'frontend', (s) => process.stdout.write(s));
prefixStream(frontend.stderr, 'frontend', (s) => process.stderr.write(s));

let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  killTree(frontend);
  killTree(backend);
  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

backend.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`\n[backend] exited with code ${code ?? 0}`);
    shutdown(code ?? 1);
  }
});

frontend.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`\n[frontend] exited with code ${code ?? 0}`);
    shutdown(code ?? 1);
  }
});
