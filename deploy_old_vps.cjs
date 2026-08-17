const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const server = { host: '207.180.236.59', username: 'root', name: 'Old VPS', password: '0672389133' };

const LOCAL_ARCHIVE = path.join(__dirname, 'dist.tar.gz');
const REMOTE_ARCHIVE = '/root/dist.tar.gz';

async function deployToServer() {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    console.log(`[${server.name}] Connecting to ${server.host}...`);

    conn.on('ready', () => {
      console.log(`[${server.name}] SSH Client ready. Starting SFTP upload...`);
      conn.sftp((err, sftp) => {
        if (err) return reject(err);

        sftp.fastPut(LOCAL_ARCHIVE, REMOTE_ARCHIVE, (err) => {
          if (err) return reject(err);
          console.log(`[${server.name}] Upload complete. Extracting and restarting...`);

          const setupCommands = `
            cd /var/www/lensocr
            rm -rf dist
            tar -xzf ${REMOTE_ARCHIVE} -C .
            pm2 restart lensocr
          `;

          conn.exec(setupCommands, (err, stream) => {
            if (err) return reject(err);
            stream.on('close', (code) => {
              console.log(`[${server.name}] Deployment finished with code ${code}.`);
              conn.end();
              resolve();
            }).on('data', (data) => {
              process.stdout.write(`[${server.name}] ${data.toString()}`);
            }).stderr.on('data', (data) => {
              process.stderr.write(`[${server.name}] ERROR: ${data.toString()}`);
            });
          });
        });
      });
    }).on('error', (err) => {
      reject(err);
    });

    conn.connect({
      host: server.host,
      port: 22,
      username: server.username,
      password: server.password,
      readyTimeout: 99999,
      keepaliveInterval: 10000
    });
  });
}

deployToServer().then(() => console.log('Done')).catch(console.error);
