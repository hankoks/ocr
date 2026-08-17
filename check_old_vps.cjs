const { Client } = require('ssh2');

const server = { host: '207.180.236.59', username: 'root', password: '0672389133' };

function executeCommand(command) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    conn.on('ready', () => {
      conn.exec(command, (err, stream) => {
        if (err) return reject(err);
        let output = '';
        stream.on('close', (code, signal) => {
          conn.end();
          resolve(output);
        }).on('data', (data) => {
          output += data;
        }).stderr.on('data', (data) => {
          output += data;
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
      readyTimeout: 99999
    });
  });
}

async function checkStatus() {
  try {
    console.log("=== Checking Nginx Status ===");
    const nginx = await executeCommand('systemctl status nginx --no-pager');
    console.log(nginx);
    
    console.log("\n=== Checking PM2 Status ===");
    const pm2 = await executeCommand('pm2 status');
    console.log(pm2);
    
    console.log("\n=== Checking PM2 Logs (lensocr) ===");
    const pm2Logs = await executeCommand('pm2 logs lensocr --lines 15 --nostream');
    console.log(pm2Logs);
    
    console.log("\n=== Checking Netstat for port 80/443 ===");
    const netstat = await executeCommand('netstat -tuln | grep -E "80|443"');
    console.log(netstat);
  } catch (e) {
    console.error(e);
  }
}

checkStatus();
