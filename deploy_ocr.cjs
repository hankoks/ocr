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

const FILES = [
  { local: path.join(__dirname, 'package.json'), remote: '/var/www/lensocr/package.json' },
  { local: path.join(__dirname, 'backend', 'routes', 'ocrRoutes.js'), remote: '/var/www/lensocr/backend/routes/ocrRoutes.js' },
  { local: path.join(__dirname, 'backend', 'routes', 'translateRoutes.js'), remote: '/var/www/lensocr/backend/routes/translateRoutes.js' },
  { local: path.join(__dirname, 'backend', 'services', 'openRouterService.js'), remote: '/var/www/lensocr/backend/services/openRouterService.js' },
  { local: path.join(__dirname, 'backend', 'services', 'grokService.js'), remote: '/var/www/lensocr/backend/services/grokService.js' },
  { local: path.join(__dirname, 'backend', 'services', 'toriiService.js'), remote: '/var/www/lensocr/backend/services/toriiService.js' },
  { local: path.join(__dirname, 'backend', 'schemas', 'aiSchemas.js'), remote: '/var/www/lensocr/backend/schemas/aiSchemas.js' }
];

async function deployToServer(server) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    console.log(`[${server.name}] Connecting to ${server.host}...`);

    conn.on('ready', () => {
      console.log(`[${server.name}] SSH Client ready. Starting SFTP upload...`);
      conn.sftp(async (err, sftp) => {
        if (err) return reject(err);

        for (const file of FILES) {
          console.log(`[${server.name}] Uploading ${file.local} -> ${file.remote}`);
          await new Promise((res, rej) => {
            sftp.fastPut(file.local, file.remote, (err) => {
              if (err) return rej(err);
              res();
            });
          });
        }
        
        console.log(`[${server.name}] Upload complete. Running npm install and restarting backend...`);

        conn.exec(`cd /var/www/lensocr && npm install --omit=dev && pm2 restart lensocr`, (err, stream) => {
          if (err) return reject(err);
          stream.on('data', (data) => process.stdout.write(`[${server.name}] ${data}`))
                .on('close', (code) => {
            console.log(`[${server.name}] Backend restarted. Code ${code}`);
            conn.end();
            resolve();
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
