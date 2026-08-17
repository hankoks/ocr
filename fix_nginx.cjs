const { Client } = require('ssh2');
const fs = require('fs');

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

async function fixNginx() {
  try {
    console.log("=== Fetching Nginx config ===");
    const conf = await executeCommand('cat /etc/nginx/conf.d/lensocr.conf');
    
    // Split into lines
    const lines = conf.split('\n');
    let fixedLines = [];
    let seenProxyReadTimeout = false;
    
    // Nginx error was: "proxy_read_timeout" directive is duplicate in /etc/nginx/conf.d/lensocr.conf:27
    // Let's just remove any duplicate proxy_read_timeout in the same block.
    // Actually, we know exactly what we are doing: we can just check if line 27 is proxy_read_timeout and remove it.
    for (let i = 0; i < lines.length; i++) {
        if (i === 26 && lines[i].includes('proxy_read_timeout')) {
            console.log("Found duplicate at line 27:", lines[i]);
            continue; // Skip line 27 (index 26)
        }
        fixedLines.push(lines[i]);
    }
    
    const fixedConf = fixedLines.join('\n');
    // Save locally
    fs.writeFileSync('lensocr.conf.tmp', fixedConf);
    
    console.log("\n=== Uploading fixed config ===");
    // Base64 it to safely upload via echo
    const base64Conf = Buffer.from(fixedConf).toString('base64');
    const uploadCmd = `echo "${base64Conf}" | base64 -d > /etc/nginx/conf.d/lensocr.conf && nginx -t`;
    
    const uploadResult = await executeCommand(uploadCmd);
    console.log(uploadResult);
    
    if (uploadResult.includes('syntax is ok')) {
        console.log("\n=== Restarting Nginx ===");
        const restart = await executeCommand('systemctl restart nginx && systemctl status nginx --no-pager');
        console.log(restart);
    } else {
        console.log("Nginx test failed. Did not restart.");
    }
  } catch (e) {
    console.error(e);
  }
}

fixNginx();
