const { Client } = require('ssh2');

const conn = new Client();
conn.on('ready', () => {
  const cmd = `
    echo "--- .env file ---"
    cat /var/www/lensocr/.env | grep IOPAINT
    echo "--- pm2 env ---"
    pm2 env 0 | grep IOPAINT
  `;
  conn.exec(cmd, (err, stream) => {
    if (err) throw err;
    let out = '';
    stream.on('close', () => {
      console.log('Result:\n' + out);
      conn.end();
    }).on('data', d => out += d).stderr.on('data', d => out += d);
  });
}).connect({
  host: '104.219.248.177',
  port: 22,
  username: 'root',
  privateKey: require('fs').readFileSync('c:\\Users\\ELITE\\.ssh\\id_ed25519_vps'),
  readyTimeout: 10000
});
