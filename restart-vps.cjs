const { Client } = require('ssh2');

const conn = new Client();
const HOST = '207.180.236.59';
const USERNAME = 'root';
const PASSWORD = '0672389133';

conn.on('ready', () => {
  console.log('SSH Client ready. Restarting PM2...');
  conn.exec('pm2 restart lensocr', (err, stream) => {
    if (err) throw err;
    stream.on('close', (code, signal) => {
      console.log('Restarted PM2 with code', code);
      conn.end();
    }).on('data', (data) => {
      console.log(data.toString());
    }).stderr.on('data', (data) => {
      console.error(data.toString());
    });
  });
}).connect({
  host: HOST,
  port: 22,
  username: USERNAME,
  password: PASSWORD
});
