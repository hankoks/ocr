const { Client } = require('ssh2');

const conn = new Client();
conn.on('ready', () => {
  const cmd = `journalctl -u iopaint --no-pager -n 50`;
  conn.exec(cmd, (err, stream) => {
    if (err) throw err;
    let out = '';
    stream.on('close', () => {
      console.log('IOPaint Service Logs:\n' + out);
      conn.end();
    })
    .on('data', d => out += d)
    .stderr.on('data', d => out += d);
  });
}).connect({
  host: '207.180.236.59',
  port: 22,
  username: 'root',
  password: '0672389133',
  readyTimeout: 10000
});
