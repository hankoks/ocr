const { Client } = require('ssh2');

const servers = [
  { host: '207.180.236.59', port: 22, username: 'root', password: '0672389133', readyTimeout: 10000, name: 'Old VPS' },
  { host: '104.219.248.177', port: 22, username: 'root', privateKey: require('fs').readFileSync('c:\\Users\\ELITE\\.ssh\\id_ed25519_vps'), readyTimeout: 10000, name: 'New VPS' }
];

servers.forEach(serverConfig => {
  const conn = new Client();
  conn.on('ready', () => {
    console.log(`Fetching logs from ${serverConfig.name}...`);
    const cmd = `pm2 logs lensocr --lines 1000 --nostream | grep -A 10 "RAW STRING"`;
    conn.exec(cmd, (err, stream) => {
      if (err) throw err;
      let out = '';
      stream.on('close', () => {
        console.log(`--- ${serverConfig.name} Logs ---\n${out}`);
        conn.end();
      }).on('data', d => out += d).stderr.on('data', d => out += d);
    });
  }).connect(serverConfig);
});
