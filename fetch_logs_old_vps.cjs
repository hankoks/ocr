const { Client } = require('ssh2');

const conn = new Client();
conn.on('ready', () => {
  conn.exec('pm2 logs lensocr --lines 100 --nostream', (err, stream) => {
    if (err) throw err;
    stream.on('close', () => conn.end())
      .on('data', (data) => process.stdout.write(data))
      .stderr.on('data', (data) => process.stderr.write(data));
  });
}).connect({
  host: '207.180.236.59',
  port: 22,
  username: 'root',
  password: '0672389133',
  readyTimeout: 10000
});
