import { spawn } from 'node:child_process';

const isWindows = process.platform === 'win32';

const processes = [
  { name: 'api', cmd: isWindows ? 'cmd.exe' : 'npm', args: isWindows ? ['/d', '/s', '/c', 'npm run dev --workspace=@lms/api'] : ['run', 'dev', '--workspace=@lms/api'] },
  { name: 'web', cmd: isWindows ? 'cmd.exe' : 'npm', args: isWindows ? ['/d', '/s', '/c', 'npm run dev --workspace=@lms/web'] : ['run', 'dev', '--workspace=@lms/web'] },
];

const children = processes.map(({ name, cmd, args }) => {
  const child = spawn(cmd, args, {
    stdio: ['ignore', 'inherit', 'inherit'],
    shell: false,
  });

  child.on('exit', (code, signal) => {
    if (signal) return;
    if (code && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
      shutdown(code);
    }
  });

  return child;
});

let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (child.exitCode === null && child.pid) {
      if (isWindows) {
        spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
          stdio: 'ignore',
        });
      } else {
        child.kill('SIGTERM');
      }
    }
  }

  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
