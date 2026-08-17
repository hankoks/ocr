const { Client } = require('ssh2');

const conn = new Client();
conn.on('ready', () => {
  const cmd = `
    cd /var/www/lensocr
    sed -i 's/console.error(\`\\[OCRRoutes\\] JSON.parse() FAILED on slice \${i}:\`, jsonErr.message);/console.error(\`\\[OCRRoutes\\] JSON.parse() FAILED on slice \${i}:\`, jsonErr.message);\\n      console.error(\`\\[OCRRoutes\\] RAW STRING:\`, jsonStr);/g' backend/routes/ocrRoutes.js
    pm2 restart lensocr --update-env
  `;
  conn.exec(cmd, (err, stream) => {
    if (err) throw err;
    stream.on('close', () => {
      console.log('Updated ocrRoutes.js on New VPS');
      conn.end();
    }).on('data', d => process.stdout.write(d)).stderr.on('data', d => process.stderr.write(d));
  });
}).connect({
  host: '104.219.248.177',
  port: 22,
  username: 'root',
  privateKey: require('fs').readFileSync('c:\\Users\\ELITE\\.ssh\\id_ed25519_vps'),
  readyTimeout: 10000
});
