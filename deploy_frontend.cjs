const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const privateKeyPath = path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps');
let privateKey = null;
try {
  privateKey = fs.readFileSync(privateKeyPath);
} catch(e) {}

const SERVERS = [
  { host: '104.219.248.177', username: 'root', name: 'New VPS', privateKey, password: fs.readFileSync(path.join(__dirname, 'vps_new_password.txt'), 'utf8').trim() },
  { host: '207.180.236.59', username: 'root', name: 'Old VPS', password: '0672389133' }
];

const LOCAL_TAR = path.join(__dirname, 'dist.tar.gz');
const REMOTE_TAR = '/var/www/lensocr/dist.tar.gz';
const REMOTE_DEST = '/var/www/lensocr/';

async function deployFrontend(server) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    console.log(`[${server.name}] Connecting...`);

    conn.on('ready', () => {
      console.log(`[${server.name}] Connected! Uploading tarball...`);
      conn.sftp((err, sftp) => {
        if (err) return reject(err);
        
        sftp.fastPut(LOCAL_TAR, REMOTE_TAR, (err) => {
          if (err) return reject(err);
          
          console.log(`[${server.name}] Uploaded! Extracting tarball...`);
          conn.exec(`cd ${REMOTE_DEST} && rm -rf dist && tar -xzf dist.tar.gz && rm dist.tar.gz`, (err, stream) => {
            if (err) return reject(err);
            stream.on('data', d => console.log(`[${server.name}]`, d.toString()))
                  .on('close', () => {
              console.log(`[${server.name}] Extraction complete.`);
              conn.end();
              resolve();
            });
          });
        });
      });
    }).on('error', (err) => reject(err));

    const connConfig = {
      host: server.host,
      port: 22,
      username: server.username,
      readyTimeout: 99999
    };
    if (server.privateKey) connConfig.privateKey = server.privateKey;
    else connConfig.password = server.password;
    
    conn.connect(connConfig);
  });
}

async function runDeploy() {
  console.log('Creating tarball of dist...');
  execSync('tar -czf dist.tar.gz dist', { stdio: 'inherit' });
  console.log('Tarball created.');

  for (const server of SERVERS) {
    try {
      await deployFrontend(server);
      console.log(`✅ Successfully deployed frontend to ${server.name}`);
    } catch (err) {
      console.error(`❌ Failed to deploy frontend to ${server.name}:`, err.message);
    }
  }
}

runDeploy();
