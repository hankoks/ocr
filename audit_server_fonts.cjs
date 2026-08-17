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

async function checkServer(server) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    conn.on('ready', () => {
      const cmds = [
        'echo "=== dist/fonts/ ==="; ls -la /var/www/lensocr/dist/fonts/ 2>/dev/null | head -80',
        'echo "=== backend/fonts/ ==="; ls -la /var/www/lensocr/backend/fonts/ 2>/dev/null | head -80',
        'echo "=== FONTS_DIR from .env ==="; grep FONTS_DIR /var/www/lensocr/.env 2>/dev/null; grep FONTS_DIR /var/www/lensocr/backend/.env 2>/dev/null',
        'echo "=== Font count in dist ==="; ls /var/www/lensocr/dist/fonts/*.ttf /var/www/lensocr/dist/fonts/*.otf /var/www/lensocr/dist/fonts/*.woff /var/www/lensocr/dist/fonts/*.woff2 2>/dev/null | wc -l',
        'echo "=== Font count in backend ==="; ls /var/www/lensocr/backend/fonts/*.ttf /var/www/lensocr/backend/fonts/*.otf /var/www/lensocr/backend/fonts/*.woff /var/www/lensocr/backend/fonts/*.woff2 2>/dev/null | wc -l',
      ];
      conn.exec(cmds.join('; '), (err, stream) => {
        if (err) return reject(err);
        let out = '';
        stream.on('data', d => out += d);
        stream.on('close', () => {
          console.log(`\n========== ${server.name} (${server.host}) ==========`);
          console.log(out);
          conn.end();
          resolve();
        });
      });
    }).on('error', reject);

    const connConfig = { host: server.host, port: 22, username: server.username, readyTimeout: 30000 };
    if (server.privateKey) connConfig.privateKey = server.privateKey;
    else connConfig.password = server.password;
    conn.connect(connConfig);
  });
}

(async () => {
  for (const s of SERVERS) {
    try { await checkServer(s); } catch(e) { console.error(`ERROR ${s.name}: ${e.message}`); }
  }
})();
