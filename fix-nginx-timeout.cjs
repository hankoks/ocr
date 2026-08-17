const { Client } = require('ssh2');

const conn = new Client();
const HOST = '207.180.236.59';
const USERNAME = 'root';
const PASSWORD = '0672389133';

console.log('Connecting to VPS to fix Nginx timeouts...');

conn.on('ready', () => {
  console.log('SSH Client ready.');
  
  const cmd = `
    sed -i '/proxy_set_header X-Forwarded-Proto/a \\        proxy_read_timeout 300;\\n        proxy_connect_timeout 300;\\n        proxy_send_timeout 300;' /etc/nginx/conf.d/lensocr.conf
    systemctl restart nginx
    echo "Nginx restarted successfully."
  `;
  
  conn.exec(cmd, { pty: true }, (err, stream) => {
    if (err) throw err;
    stream.on('close', (code) => {
      console.log(`Command finished with code ${code}`);
      conn.end();
    }).on('data', (data) => {
      process.stdout.write(data.toString());
    }).stderr.on('data', (data) => {
      process.stderr.write(data.toString());
    });
  });
}).on('error', (err) => {
  console.error('Connection error:', err);
}).connect({
  host: HOST,
  port: 22,
  username: USERNAME,
  password: PASSWORD,
  readyTimeout: 99999
});
