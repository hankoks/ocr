const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const conn = new Client();
const HOST = '104.219.248.177';
const USERNAME = 'root';
const CURRENT_PASSWORD = 'FrT7u9Z0yfg1ClRJ95';
const NEW_PASSWORD = 'L3nsOCR_Root_' + Date.now();

// Get the public key
const pubKeyPath = path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps.pub');
const pubKey = fs.readFileSync(pubKeyPath, 'utf8').trim();

console.log('Connecting to VPS...');

conn.on('ready', () => {
  console.log('Client ready. Requesting shell...');
  
  conn.shell({ term: 'xterm' }, (err, stream) => {
    if (err) throw err;
    
    let buffer = '';
    let passwordChanged = false;
    let keyAdded = false;
    
    stream.on('close', () => {
      console.log('Stream closed.');
      conn.end();
      fs.writeFileSync('vps_new_password.txt', NEW_PASSWORD);
      console.log('New password saved to vps_new_password.txt');
    }).on('data', (data) => {
      const text = data.toString();
      buffer += text;
      process.stdout.write(text);
      
      // Handle forced password change
      if (text.includes('(current) UNIX password:')) {
        console.log('\n[Script] Sending current password...');
        stream.write(CURRENT_PASSWORD + '\n');
      } else if (text.includes('New password:')) {
        console.log('\n[Script] Sending new password...');
        stream.write(NEW_PASSWORD + '\n');
      } else if (text.includes('Retype new password:')) {
        console.log('\n[Script] Confirming new password...');
        stream.write(NEW_PASSWORD + '\n');
        passwordChanged = true;
      }
      
      // Once logged in (we see a prompt like root@...#), add the SSH key
      if ((text.includes('#') || text.includes('$')) && !keyAdded) {
        console.log('\n[Script] Shell is ready. Adding SSH key...');
        keyAdded = true;
        
        const commands = [
          `mkdir -p ~/.ssh`,
          `chmod 700 ~/.ssh`,
          `echo "${pubKey}" > ~/.ssh/authorized_keys`,
          `chmod 600 ~/.ssh/authorized_keys`,
          `echo "SSH Key successfully added."`,
          `exit`
        ];
        
        stream.write(commands.join('\n') + '\n');
      }
    });
  });
}).on('error', (err) => {
  console.error('Connection error:', err);
}).connect({
  host: HOST,
  port: 22,
  username: USERNAME,
  password: CURRENT_PASSWORD,
  readyTimeout: 20000
});
