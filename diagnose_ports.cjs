const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const privateKeyPath = path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps');
let privateKey = null;
try { privateKey = fs.readFileSync(privateKeyPath); } catch(e) {}

const SERVERS = [
  { host: '104.219.248.177', username: 'root', name: 'New VPS', privateKey, password: fs.readFileSync(path.join(__dirname, 'vps_new_password.txt'), 'utf8').trim() },
  { host: '207.180.236.59', username: 'root', name: 'Old VPS', password: '0672389133' }
];

const cmds = \`necho "=== Nginx proxy_pass ==="
grep -rn "proxy_pass" /etc/nginx/ || echo "No proxy_pass found"

echo "=== PM2 Environment ==="
pm2 jlist | grep -i port || echo "No PORT in pm2 jlist"

echo "=== .env file PORT ==="
cat /var/www/lensocr/.env | grep PORT || echo "PORT not found in .env"

echo "=== ss -tulpn ==="
ss -tulpn | grep node || echo "Node not listening"
\;

async function diagnoseServer(server) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    console.log(\n\n[] Connecting to ...);

    conn.on('ready', () => {
      conn.exec(cmds, (err, stream) => {
        if (err) return reject(err);
        stream.on('close', () => { conn.end(); resolve(); }).on('data', (data) => process.stdout.write(data)).stderr.on('data', (data) => process.stderr.write(data));
      });
    }).on('error', reject);
    
    const connConfig = { host: server.host, port: 22, username: server.username, readyTimeout: 99999 };
    if (server.privateKey) connConfig.privateKey = server.privateKey; else connConfig.password = server.password;
    conn.connect(connConfig);
  });
}

async function run() {
  for (const server of SERVERS) await diagnoseServer(server).catch(e => console.error(e.message));
}
run();
