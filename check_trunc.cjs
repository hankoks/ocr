const { Client } = require('ssh2');
const conn = new Client();
conn.on('ready', () => {
  conn.exec('pm2 logs lensocr --lines 1000 --nostream | grep TRUNC', (err, stream) => {
    stream.on('close', () => conn.end()).on('data', d => process.stdout.write(d));
  });
}).connect({host: '104.219.248.177', port: 22, username: 'root', privateKey: require('fs').readFileSync('c:\\Users\\ELITE\\.ssh\\id_ed25519_vps')});
