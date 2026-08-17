const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const privateKeyPath = path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps');
let privateKey = null;
try { privateKey = fs.readFileSync(privateKeyPath); } catch(e) {}

const SERVERS = [
  { 
    host: '104.219.248.177', 
    username: 'root', 
    name: 'New VPS (AlmaLinux)', 
    privateKey, 
    password: fs.readFileSync(path.join('c:/Users/ELITE/Desktop/ocr', 'vps_new_password.txt'), 'utf8').trim(),
    cmds: `
      echo "=== Installing Puppeteer Dependencies on AlmaLinux ==="
      dnf install -y alsa-lib atk cups-libs gtk3 libXcomposite libXcursor libXdamage libXext libXi libXrandr libXScrnSaver libXtst pango at-spi2-atk libXt xorg-x11-server-Xvfb xorg-x11-xauth dbus-glib dbus-glib-devel nss nss-util nspr libdrm mesa-libgbm
      echo "=== Installing Chrome via Puppeteer ==="
      cd /var/www/lensocr
      npx puppeteer browsers install chrome
      echo "=== Testing Puppeteer Launch ==="
      node -e "const p=require('puppeteer');(async()=>{try {const b=await p.launch({headless:true, args:['--no-sandbox', '--disable-setuid-sandbox']});console.log('PUPPETEER_OK');await b.close();} catch(e) {console.error('LAUNCH_FAILED', e);}})();"
    `
  },
  { 
    host: '207.180.236.59', 
    username: 'root', 
    name: 'Old VPS (Ubuntu 24.04)', 
    password: '0672389133',
    cmds: `
      echo "=== Installing Puppeteer Dependencies on Ubuntu ==="
      apt-get update
      apt-get install -y ca-certificates fonts-liberation libasound2t64 libatk-bridge2.0-0 libatk1.0-0 libc6 libcairo2 libcups2 libdbus-1-3 libexpat1 libfontconfig1 libgbm1 libgcc1 libglib2.0-0 libgtk-3-0 libnspr4 libnss3 libpango-1.0-0 libpangocairo-1.0-0 libstdc++6 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxcursor1 libxdamage1 libxext6 libxfixes3 libxi6 libxrandr2 libxrender1 libxss1 libxtst6 lsb-release wget xdg-utils
      echo "=== Installing Chrome via Puppeteer ==="
      cd /var/www/lensocr
      npx puppeteer browsers install chrome
      echo "=== Testing Puppeteer Launch ==="
      node -e "const p=require('puppeteer');(async()=>{try {const b=await p.launch({headless:true, args:['--no-sandbox', '--disable-setuid-sandbox']});console.log('PUPPETEER_OK');await b.close();} catch(e) {console.error('LAUNCH_FAILED', e);}})();"
    `
  }
];

async function fixServer(server) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    console.log(`\n\n[${server.name}] Connecting to ${server.host}...`);

    conn.on('ready', () => {
      conn.exec(server.cmds, (err, stream) => {
        if (err) return reject(err);
        stream.on('close', () => { conn.end(); resolve(); }).on('data', (data) => process.stdout.write(data)).stderr.on('data', (data) => process.stderr.write(data));
      });
    }).on('error', reject);
    
    const connConfig = { host: server.host, port: 22, username: server.username, readyTimeout: 99999 };
    if (server.privateKey) connConfig.privateKey = server.privateKey; else connConfig.password = server.password;
    conn.connect(connConfig);
  });
}

async function run() {
  for (const server of SERVERS) await fixServer(server).catch(e => console.error(e.message));
}
run();
