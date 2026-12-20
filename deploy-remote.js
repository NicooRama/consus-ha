#!/usr/bin/env node
/**
 * Deploy remoto de consus-ha (multiplataforma).
 *
 * Se conecta por SSH al server y ahí:
 *   1. cd ~/Projects/consus-ha
 *   2. git pull origin master
 *   3. npm run deploy:docker   (docker compose up -d --build --remove-orphans)
 * Muestra la salida remota en vivo y termina con SUCCESS o ERROR según el exit code remoto.
 *
 * Uso:
 *   npm run deploy:remote -- <password>
 *   npm run deploy:remote -- --password <password>
 *   SSH_PASSWORD=<password> npm run deploy:remote
 *
 * Host, usuario y carpeta se pueden pisar con DEPLOY_HOST, DEPLOY_PORT, DEPLOY_USER y DEPLOY_DIR.
 * En el server tiene que existir el clon del repo con su .env (HA_URL, …).
 */

import { Client } from 'ssh2';

const CONFIG = {
  host: process.env.DEPLOY_HOST || '192.168.1.38',
  port: Number(process.env.DEPLOY_PORT || 22),
  username: process.env.DEPLOY_USER || 'consus',
  projectDir: process.env.DEPLOY_DIR || '~/Projects/consus-ha',
  branch: 'master',
};

function parseArgs() {
  const argv = process.argv.slice(2);
  let password = process.env.SSH_PASSWORD;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--password' || arg === '-p') password = argv[++i];
    else if (arg.startsWith('--password=')) password = arg.slice('--password='.length);
    else if (arg.startsWith('-')) throw new Error(`Opción desconocida: ${arg}`);
    else password = arg;
  }
  return { password };
}

function main() {
  let password;
  try {
    ({ password } = parseArgs());
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
  if (!password) {
    console.error('ERROR: falta la contraseña SSH.');
    console.error('Uso: npm run deploy:remote -- <password>');
    console.error('  o: SSH_PASSWORD=<password> npm run deploy:remote');
    process.exit(1);
  }

  // Corta en el primer paso que falle: si el pull falla, no se despliega.
  const remoteCommand = ['set -e', `cd ${CONFIG.projectDir}`, `git pull origin ${CONFIG.branch}`, 'npm run deploy:docker'].join(' && ');
  const conn = new Client();

  conn
    .on('ready', () => {
      console.log(`Conectado a ${CONFIG.username}@${CONFIG.host}:${CONFIG.port}`);
      console.log(`Ejecutando: ${remoteCommand}`);
      console.log('-'.repeat(60));

      // PTY para que docker y npm muestren el progreso como en una terminal.
      conn.exec(remoteCommand, { pty: true }, (err, stream) => {
        if (err) {
          console.error('-'.repeat(60));
          console.error(`ERROR: no se pudo ejecutar el comando remoto: ${err.message}`);
          conn.end();
          process.exitCode = 1;
          return;
        }
        stream
          .on('close', (code, signal) => {
            conn.end();
            console.log('-'.repeat(60));
            if (code === 0) {
              console.log(`SUCCESS: deploy completo en ${CONFIG.host}. http://${CONFIG.host}:8125`);
              process.exitCode = 0;
            } else {
              console.error(`ERROR: falló el deploy en ${CONFIG.host} (${signal != null ? `señal ${signal}` : `exit code ${code}`}).`);
              process.exitCode = code || 1;
            }
          })
          .on('data', (data) => process.stdout.write(data))
          .stderr.on('data', (data) => process.stderr.write(data));
      });
    })
    .on('error', (err) => {
      console.error('-'.repeat(60));
      console.error(`ERROR: falló la conexión SSH: ${err.message}`);
      process.exitCode = 1;
    })
    .connect({
      host: CONFIG.host,
      port: CONFIG.port,
      username: CONFIG.username,
      password,
      readyTimeout: 30000,
    });
}

main();
