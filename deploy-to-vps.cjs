const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const conn = new Client();
const HOST = '104.219.248.177';
const USERNAME = 'root';
const PASSWORD = 'FrT7u9Z0yfg1ClRJ95';

const filesToUpload = [
  'lensocr.tar.gz',
  'vps_setup.sh',
  'vps_deploy.sh',
  '.env'
];

console.log('Connecting to new VPS...');

conn.on('ready', () => {
  console.log('SSH Client ready. Starting SFTP...');
  
  conn.sftp((err, sftp) => {
    if (err) throw err;
    
    let uploaded = 0;
    const uploadNext = () => {
      if (uploaded >= filesToUpload.length) {
        console.log('All files uploaded successfully.');
        runSetup();
        return;
      }
      
      const file = filesToUpload[uploaded];
      const localPath = path.join(__dirname, file);
      const remotePath = `/root/${file}`;
      
      console.log(`Uploading ${file}...`);
      sftp.fastPut(localPath, remotePath, (err) => {
        if (err) throw err;
        uploaded++;
        uploadNext();
      });
    };
    
    uploadNext();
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

function executeCommand(cmd, callback) {
  console.log(`\n--- Executing: ${cmd} ---`);
  conn.exec(cmd, { pty: true }, (err, stream) => {
    if (err) throw err;
    stream.on('close', (code, signal) => {
      console.log(`\n--- Command finished with code ${code} ---`);
      callback(code);
    }).on('data', (data) => {
      process.stdout.write(data.toString());
    }).stderr.on('data', (data) => {
      process.stderr.write(data.toString());
    });
  });
}

function runSetup() {
  executeCommand('chmod +x /root/vps_setup.sh /root/vps_deploy.sh', (code) => {
    if (code !== 0) return conn.end();
    
    executeCommand('/root/vps_setup.sh', (code) => {
      if (code !== 0) return conn.end();
      
      executeCommand('rm -rf /var/www/lensocr && mkdir -p /var/www/lensocr && cp /root/.env /var/www/lensocr/ && cp /root/lensocr.tar.gz /var/www/lensocr/ && /root/vps_deploy.sh', (code) => {
        console.log('Deployment complete!');
        conn.end();
      });
    });
  });
}
