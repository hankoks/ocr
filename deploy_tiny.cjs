const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const privateKeyPath = path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps');
let privateKey = null;
try {
  privateKey = fs.readFileSync(privateKeyPath);
} catch(e) {}

const SERVERS = [
  { host: '104.219.248.177', username: 'root', name: 'New VPS', privateKey, password: fs.readFileSync(path.join(__dirname, 'vps_new_password.txt'), 'utf8').trim() },
  { host: '207.180.236.59', username: 'root', name: 'Old VPS', password: '0672389133' }
];

const LOCAL_ARCHIVE = path.join(__dirname, 'payload.tar.gz');
const REMOTE_ARCHIVE = '/root/payload.tar.gz';

async function deployToServer(server) {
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
            rm -rf dist backend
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
      console.log(`✅ Successfully deployed dist to ${server.name}`);
    } catch (err) {
      console.error(`❌ Failed to deploy dist to ${server.name}:`, err);
    }
  }
}

runDeployments();
