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

async function check() {
  for (const s of SERVERS) {
    try {
      await new Promise((resolve, reject) => {
        const c = new Client();
        c.on('ready', () => {
          c.exec('ls -la /var/www/lensocr/backend/fonts || echo "Directory does not exist"', (err, stream) => {
            console.log('--- ' + s.name + ' ---');
            stream.on('data', d => process.stdout.write(d)).on('close', () => {
              c.end();
              resolve();
            });
          });
        }).on('error', err => reject(err));
        
        const connConfig = {
          host: s.host,
          port: 22,
          username: s.username,
          readyTimeout: 99999
        };
        if (s.privateKey) connConfig.privateKey = s.privateKey;
        else connConfig.password = s.password;
        
        c.connect(connConfig);
      });
    } catch (e) {
      console.error('Failed on ' + s.name + ':', e.message);
    }
  }
}
check();
