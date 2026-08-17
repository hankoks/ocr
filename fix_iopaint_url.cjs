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
      if ! grep -q "IOPAINT_URL" .env; then
        echo -e "\nIOPAINT_URL=http://207.180.236.59:8080" >> .env
      else
        sed -i 's|IOPAINT_URL=.*|IOPAINT_URL=http://207.180.236.59:8080|g' .env
      fi
      pm2 restart lensocr
    `;
    conn.exec(cmd, (err, stream) => {
      if (err) throw err;
      stream.on('close', () => {
        console.log(`Updated IOPAINT_URL and restarted on ${serverConfig.host}`);
        conn.end();
      }).on('data', d => process.stdout.write(d))
        .stderr.on('data', d => process.stderr.write(d));
    });
  }).connect(serverConfig);
});
