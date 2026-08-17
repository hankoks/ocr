const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const SERVERS = [
  { host: '104.219.248.177', username: 'root', name: 'New VPS', privateKey: fs.readFileSync(path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps')), password: fs.readFileSync(path.join(__dirname, 'vps_new_password.txt'), 'utf8').trim() },
  { host: '207.180.236.59', username: 'root', name: 'Old VPS', password: '0672389133' }
];

const LOCAL_FILE = path.join(__dirname, 'backend', 'services', 'inpaintService.js');
const REMOTE_FILE = '/var/www/lensocr/backend/services/inpaintService.js';

async function deployToServer(server) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    console.log(`[${server.name}] Connecting to ${server.host}...`);

    conn.on('ready', () => {
      console.log(`[${server.name}] SSH Client ready. Starting SFTP upload...`);
      conn.sftp((err, sftp) => {
        if (err) return reject(err);

        sftp.fastPut(LOCAL_FILE, REMOTE_FILE, (err) => {
          if (err) return reject(err);
          console.log(`[${server.name}] Upload complete. Restarting backend...`);

          conn.exec(`pm2 restart lensocr`, (err, stream) => {
            if (err) return reject(err);
            stream.on('close', (code) => {
              console.log(`[${server.name}] Backend restarted.`);
              conn.end();
              resolve();
            });
          });
        });
      });
    }).on('error', (err) => {
      reject(err);
    });

    const connConfig = {
      host: server.host,
      port: 22,
      username: server.username,
      readyTimeout: 99999
    };
    if (server.privateKey) {
      connConfig.privateKey = server.privateKey;
    } else {
      connConfig.password = server.password;
    }
    
    conn.connect(connConfig);
  });
}

async function runDeployments() {
  for (const server of SERVERS) {
    try {
      await deployToServer(server);
      console.log(`✅ Successfully deployed backend to ${server.name}`);
    } catch (err) {
      console.error(`❌ Failed to deploy backend to ${server.name}:`, err);
    }
  }
}

runDeployments();
