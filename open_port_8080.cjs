const { Client } = require('ssh2');

const conn = new Client();
conn.on('ready', () => {
  const cmd = `
    if command -v ufw >/dev/null 2>&1; then
      ufw allow 8080/tcp
    fi
    iptables -A INPUT -p tcp --dport 8080 -j ACCEPT
    netfilter-persistent save || true
  `;
  conn.exec(cmd, (err, stream) => {
    if (err) throw err;
    let out = '';
    stream.on('close', () => {
      console.log('Firewall rules updated:\n' + out);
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
