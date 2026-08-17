const { Client } = require('ssh2'); 
const fs = require('fs'); 
const path = require('path'); 
const conn = new Client(); 
const privateKey = fs.readFileSync(path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps')); 
conn.on('ready', () => { 
  conn.exec('ls -td /var/www/lensocr/backend/projects/*/ | head -n 2', (err, stream) => { 
    let projDirs = '';
    stream.on('data', d => projDirs += d);
    stream.on('close', () => { 
      const dirs = projDirs.trim().split('\n');
      const projPath = dirs[1]; // Get the 2nd most recent (to avoid my automated smoke test)
      conn.exec(`cat ${projPath}pages/page001/page.json`, (e, s) => { 
        let out = ''; 
        s.on('data', d => out+=d).on('close', () => { 
          console.log(out); 
          conn.end(); 
        }); 
      }); 
    }); 
  }); 
}).connect({host: '104.219.248.177', port: 22, username: 'root', privateKey});
