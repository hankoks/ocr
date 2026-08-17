const { Client } = require('ssh2');

const conn = new Client();
const HOST = '207.180.236.59';
const USERNAME = 'root';
const PASSWORD = '0672389133';

conn.on('ready', () => {
  conn.exec('pm2 logs --lines 100 --nostream', (err, stream) => {
    if (err) throw err;
    stream.on('close', (code) => {
      conn.end();
    }).on('data', (data) => {
      process.stdout.write(data.toString());
    }).stderr.on('data', (data) => {
      process.stderr.write(data.toString());
    });
  });
}).connect({
  host: HOST,
  port: 22,
  username: USERNAME,
  password: PASSWORD
});
