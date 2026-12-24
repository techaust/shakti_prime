import { spawn } from 'node:child_process';
import { JOURNEY_SERVER_ENV } from './setup/server-env';
const p = spawn('node_modules/.bin/next', ['start', '-p', '3032'], { stdio: 'inherit', env: { ...process.env, ...JOURNEY_SERVER_ENV } });
process.on('SIGTERM', () => p.kill());
p.on('exit', () => process.exit());
