const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const b64 = Buffer.from(fs.readFileSync(path.join(__dirname, 'backend/services/inpaintService.js'))).toString('base64');
const cmd = `echo "${b64}" | base64 -d > /var/www/lensocr/backend/services/inpaintService.js && pm2 restart lensocr`;

const SERVERS = [
  { host: '104.219.248.177', username: 'root', name: 'New VPS', privateKey: fs.readFileSync(path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps')), password: fs.readFileSync(path.join(__dirname, 'vps_new_password.txt'), 'utf8').trim() },
  { host: '207.180.236.59', username: 'root', name: 'Old VPS', password: '0672389133' }
];

async function deployToServer(server) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    console.log(`[${server.name}] Connecting...`);
    conn.on('ready', () => {
      console.log(`[${server.name}] Connected! Executing deploy...`);
      conn.exec(cmd, (err, stream) => {
        if (err) return reject(err);
        stream.on('close', (code, signal) => {
          console.log(`[${server.name}] Finished with code ${code}`);
          conn.end();
          resolve();
        }).on('data', (data) => {
          console.log(`[${server.name}] STDOUT: ${data}`);
        }).stderr.on('data', (data) => {
          console.log(`[${server.name}] STDERR: ${data}`);
        });
      });
    }).on('error', reject);

    const config = { host: server.host, port: 22, username: server.username, readyTimeout: 20000 };
    if (server.privateKey) config.privateKey = server.privateKey;
    else config.password = server.password;
    conn.connect(config);
  });
}

(async () => {
  for (const s of SERVERS) {
    try { await deployToServer(s); } catch (e) { console.error(s.name, e); }
  }
})();
