const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const privateKeyPath = path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps');
let privateKey = null;
try {
  privateKey = fs.readFileSync(privateKeyPath);
} catch(e) {}

const server = { host: '104.219.248.177', username: 'root', name: 'New VPS', privateKey, password: fs.readFileSync(path.join(__dirname, 'vps_new_password.txt'), 'utf8').trim() };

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
    
    const connConfig = {
      host: server.host,
      port: 22,
      username: server.username,
      readyTimeout: 99999
    };
    if (server.privateKey) connConfig.privateKey = server.privateKey;
    else connConfig.password = server.password;
    
    conn.connect(connConfig);
  });
}

async function checkLogs() {
  try {
    console.log("=== Checking Nginx Error Logs (last 50 lines) ===");
    const nginx = await executeCommand('tail -n 50 /var/log/nginx/error.log');
    console.log(nginx);
    
    console.log("\n=== Checking PM2 Error Logs (lensocr) ===");
    const pm2Err = await executeCommand('tail -n 100 /root/.pm2/logs/lensocr-error.log');
    console.log(pm2Err);
    
    console.log("\n=== Checking PM2 Out Logs (lensocr) ===");
    const pm2Out = await executeCommand('tail -n 100 /root/.pm2/logs/lensocr-out.log');
    console.log(pm2Out);
    
  } catch (e) {
    console.error(e);
  }
}

checkLogs();
