const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const privateKeyPath = path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps');
let privateKey = null;
try { privateKey = fs.readFileSync(privateKeyPath); } catch(e) {}

const SERVERS = [
  { host: '207.180.236.59', username: 'root', password: '0672389133', name: 'Old VPS' },
  { host: '104.219.248.177', username: 'root', name: 'New VPS', privateKey, password: fs.readFileSync(path.join(__dirname, 'vps_new_password.txt'), 'utf8').trim() }
];

async function updateEnv(server) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    conn.on('ready', () => {
      const targetUrl = 'http://207.180.236.59:8080';
      const cmd = `
        cd /var/www/lensocr
        sed -i '/^IOPAINT_URL=/d' .env
        echo "IOPAINT_URL=${targetUrl}" >> .env
        pm2 restart lensocr
      `;
      conn.exec(cmd, (err, stream) => {
        if (err) return reject(err);
        let output = '';
        stream.on('close', () => {
          conn.end();
          resolve(output);
        }).on('data', (data) => output += data).stderr.on('data', (data) => output += data);
      });
    }).on('error', reject);

    const connConfig = {
      host: server.host,
      port: 22,
      username: server.username,
      readyTimeout: 10000
    };
    if (server.privateKey) connConfig.privateKey = server.privateKey;
    else connConfig.password = server.password;

    conn.connect(connConfig);
  });
}

async function run() {
  for (const server of SERVERS) {
    try {
      await updateEnv(server);
      console.log(`Successfully updated .env and restarted on ${server.name}`);
    } catch (e) {
      console.error(`Error on ${server.name}:`, e.message);
    }
  }
}
run();
