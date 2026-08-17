const { Client } = require('ssh2');

const conn = new Client();
conn.on('ready', () => {
  const cmd = `
    export DEBIAN_FRONTEND=noninteractive
    export DEBIAN_PRIORITY=critical
    killall -9 apt apt-get dpkg || true
    rm -f /var/lib/dpkg/lock-frontend /var/lib/dpkg/lock /var/cache/apt/archives/lock
    yes | apt-get -o Acquire::ForceIPv4=true install -y libgl1 libglib2.0-0
    systemctl restart iopaint
  `;
  conn.exec(cmd, (err, stream) => {
    if (err) throw err;
    stream.on('close', () => {
      console.log('\n--- Done ---');
      conn.end();
    })
    .on('data', d => process.stdout.write(d))
    .stderr.on('data', d => process.stderr.write(d));
  });
}).connect({
  host: '207.180.236.59',
  port: 22,
  username: 'root',
  password: '0672389133',
  readyTimeout: 10000
});
