const { Client } = require('ssh2');

const servers = [
  { host: '207.180.236.59', port: 22, username: 'root', password: '0672389133', readyTimeout: 10000 },
  { host: '104.219.248.177', port: 22, username: 'root', privateKey: require('fs').readFileSync('c:\\Users\\ELITE\\.ssh\\id_ed25519_vps'), readyTimeout: 10000 }
];

servers.forEach(serverConfig => {
  const conn = new Client();
  conn.on('ready', () => {
    console.log(`Connected to ${serverConfig.host}`);
    const cmd = `
      cd /var/www/lensocr
      sed -i 's|FONTS_DIR=.*|FONTS_DIR=/var/www/lensocr/backend/fonts|g' .env
      pm2 restart lensocr
    `;
    conn.exec(cmd, (err, stream) => {
      if (err) throw err;
      stream.on('close', () => {
        console.log(`Updated FONTS_DIR and restarted on ${serverConfig.host}`);
        conn.end();
      }).on('data', d => process.stdout.write(d))
        .stderr.on('data', d => process.stderr.write(d));
    });
  }).connect(serverConfig);
});
