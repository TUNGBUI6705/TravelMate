import { spawn, spawnSync } from 'node:child_process';
import { requireDemo } from './demo-emulator.mjs';

requireDemo();
const api = spawn(process.execPath, ['server/index.mjs'], { stdio:'inherit' });
try {
  let ready = false;
  for (let i = 0; i < 35; i++) {
    if (api.exitCode !== null) throw new Error('Đã dừng Admin API.');
    const probe = await fetch('http://127.0.0.1:8790/api/session').catch(() => null);
    if (probe?.status === 401) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error('Admin API chưa sẵn sàng.');
  const scripts = ['server/seed-emulator.mjs','server/smoke-emulator.mjs'];
  if (process.argv.includes('--browser')) scripts.push('server/browser-check.mjs');
  for (const script of scripts) {
    const run = spawnSync(process.execPath, [script], { stdio:'inherit' });
    if (run.status !== 0) throw new Error('Lỗi kiểm thử: ' + script);
  }
} finally { api.kill(); }
