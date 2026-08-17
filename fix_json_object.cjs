const { Client } = require('ssh2');

const servers = [
  { host: '207.180.236.59', port: 22, username: 'root', password: '0672389133', readyTimeout: 10000, name: 'Old VPS' },
  { host: '104.219.248.177', port: 22, username: 'root', privateKey: require('fs').readFileSync('c:\\Users\\ELITE\\.ssh\\id_ed25519_vps'), readyTimeout: 10000, name: 'New VPS' }
];

servers.forEach(serverConfig => {
  const conn = new Client();
  conn.on('ready', () => {
    const cmd = `
      cd /var/www/lensocr
      sed -i "s/, responseFormat: { type: 'json_object' } //g" backend/routes/ocrRoutes.js
      pm2 restart lensocr --update-env
    `;
    conn.exec(cmd, (err, stream) => {
      if (err) throw err;
      stream.on('close', () => {
        console.log(`Updated ocrRoutes.js (removed json_object) on ${serverConfig.name}`);
        conn.end();
      });
    });
  }).connect(serverConfig);
});
