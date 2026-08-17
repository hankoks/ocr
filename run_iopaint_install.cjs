const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const conn = new Client();
const HOST = '207.180.236.59';
const USERNAME = 'root';
const PASSWORD = '0672389133';

conn.on('ready', () => {
  console.log('SSH Client ready. Uploading script...');
  conn.sftp((err, sftp) => {
    if (err) throw err;
    const localPath = path.join(__dirname, 'install_iopaint_vps.sh');
    const remotePath = '/root/install_iopaint_vps.sh';

    sftp.fastPut(localPath, remotePath, (err) => {
      if (err) throw err;
      console.log('Script uploaded. Executing...');
      conn.exec('bash /root/install_iopaint_vps.sh', (err, stream) => {
        if (err) throw err;
        stream.on('close', (code) => {
          console.log(`Execution finished with code ${code}`);
          conn.end();
        }).on('data', (data) => {
          process.stdout.write(data.toString());
        }).stderr.on('data', (data) => {
          process.stderr.write(data.toString());
        });
      });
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
