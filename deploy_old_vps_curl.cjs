const { Client } = require('ssh2');

const server = { host: '207.180.236.59', username: 'root', name: 'Old VPS', password: '0672389133' };

async function deployToServer() {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    console.log(`[${server.name}] Connecting to ${server.host}...`);

    conn.on('ready', () => {
      console.log(`[${server.name}] SSH Client ready. Downloading and restarting...`);
      const setupCommands = `
        cd /var/www/lensocr
        wget -qO dist.tar.gz http://104.219.248.177:8081/dist.tar.gz
        rm -rf dist
        tar -xzf dist.tar.gz -C .
        rm dist.tar.gz
        pm2 restart lensocr
      `;

      conn.exec(setupCommands, (err, stream) => {
        if (err) return reject(err);
        stream.on('close', (code) => {
          console.log(`[${server.name}] Deployment finished with code ${code}.`);
          conn.end();
          resolve();
        }).on('data', (data) => {
          process.stdout.write(`[${server.name}] ${data.toString()}`);
        }).stderr.on('data', (data) => {
          process.stderr.write(`[${server.name}] ERROR: ${data.toString()}`);
        });
      });
    }).on('error', (err) => {
      reject(err);
    });

    conn.connect({
      host: server.host,
      port: 22,
      username: server.username,
      password: server.password,
      readyTimeout: 99999,
      keepaliveInterval: 10000
    });
  });
}

deployToServer().then(() => console.log('Done')).catch(console.error);
