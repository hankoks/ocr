const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const privateKeyPath = path.join(process.env.USERPROFILE, '.ssh', 'id_ed25519_vps');
let privateKey = null;
try {
  privateKey = fs.readFileSync(privateKeyPath);
} catch(e) {}

const SERVERS = [
  { host: '104.219.248.177', username: 'root', name: 'New VPS', privateKey, password: fs.readFileSync(path.join(__dirname, 'vps_new_password.txt'), 'utf8').trim() },
  { host: '207.180.236.59', username: 'root', name: 'Old VPS', password: '0672389133' }
];

const LOCAL_FONTS_DIR = path.join(__dirname, 'public', 'fonts');
const REMOTE_FONTS_DIR = '/var/www/lensocr/backend/fonts';

async function syncFontsToServer(server, fonts) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    console.log(`[${server.name}] Connecting...`);

    conn.on('ready', () => {
      console.log(`[${server.name}] Connected! Making directory...`);
      conn.exec(`mkdir -p ${REMOTE_FONTS_DIR}`, (err, stream) => {
        if (err) return reject(err);
        stream.on('data', () => {}).on('close', () => {
          conn.sftp(async (err, sftp) => {
            if (err) return reject(err);
            console.log(`[${server.name}] Uploading ${fonts.length} fonts...`);
            
            for (const font of fonts) {
              const localPath = path.join(LOCAL_FONTS_DIR, font);
              const remotePath = `${REMOTE_FONTS_DIR}/${font}`;
              
              await new Promise((res, rej) => {
                sftp.fastPut(localPath, remotePath, (err) => {
                  if (err) {
                    console.error(`[${server.name}] Failed to upload ${font}: ${err.message}`);
                    res(); // Continue despite error
                  } else {
                    res();
                  }
                });
              });
            }
            
            console.log(`[${server.name}] Finished uploading fonts. Restarting lensocr...`);
            conn.exec('pm2 restart lensocr', (err, stream2) => {
              stream2.on('data', () => {}).on('close', () => {
                conn.end();
                resolve();
              });
            });
          });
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

async function runSync() {
  const allFiles = fs.readdirSync(LOCAL_FONTS_DIR);
  const fonts = allFiles.filter(f => /\.(ttf|otf|woff|woff2)$/i.test(f) && !f.startsWith('.'));
  console.log(`Found ${fonts.length} valid fonts locally.`);

  for (const server of SERVERS) {
    try {
      await syncFontsToServer(server, fonts);
      console.log(`✅ Successfully synced fonts to ${server.name}`);
    } catch (err) {
      console.error(`❌ Failed to sync fonts to ${server.name}:`, err.message);
    }
  }
}

runSync();
